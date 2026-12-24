// Every minute: ask Notion which offers are due, read a few of those pages, write back what
// was found. Notion holds all the state, so a closed browser only means a pause.
import { checkPage, closeLeftoverTabs } from './lib/check.js';
import { countOffers, dueOffers, findTables, hostKey, NotionError, readRules, saveOffer } from './lib/notion.js';
import { decide, pickBatch, toProperties } from './lib/update.js';

const ALARM = 'check';
const EVERY_MINUTES = 1;
/** Each from another shop, so a shop sees one visit per round at most. */
const BATCH = 10;
const PARALLEL = 4;
/** Rounds by hand follow each other at once; a shop still gets this much rest in between. */
const REST_SECONDS = 30;
/** Under 24 hours, so an offer doesn't slip to a later time every day. */
const RECHECK_HOURS = 20;
const RULES_MINUTES = 10;
const COUNT_MINUTES = 10;
const HISTORY = 30;

const settings = () => chrome.storage.local.get({ token: '', tables: null, enabled: true, history: [], problem: null, lastCheck: null, updatedAt: 0 });

async function schedule() {
  const { token, enabled } = await settings();
  if (!token || !enabled) return chrome.alarms.clear(ALARM);
  // An update may have changed the pace.
  if ((await chrome.alarms.get(ALARM))?.periodInMinutes !== EVERY_MINUTES) await chrome.alarms.create(ALARM, { delayInMinutes: 0.5, periodInMinutes: EVERY_MINUTES });
}

/** Product sizes and shop selectors, kept for a few minutes to spare Notion. */
async function rulesFor(token, tables, fresh) {
  const { rules } = await chrome.storage.session.get('rules');
  if (!fresh && rules && Date.now() - rules.at < RULES_MINUTES * 60000) return rules;
  const read = { ...(await readRules(token, tables)), at: Date.now() };
  await chrome.storage.session.set({ rules: read });
  return read;
}

/** For the popup. Counted in Notion now and then, and by adding up in between. */
async function countProgress(token, tables, checked, fresh) {
  const { progress } = await chrome.storage.local.get('progress');
  if (!fresh && progress && Date.now() - progress.at < COUNT_MINUTES * 60000) {
    return { ...progress, done: Math.min(progress.total, progress.done + checked) };
  }
  return { ...(await countOffers(token, tables.offers.id, new Date(Date.now() - RECHECK_HOURS * 3600000))), at: Date.now() };
}

async function showProblem(problem) {
  await chrome.storage.local.set({ problem });
  await chrome.action.setBadgeText({ text: problem ? '!' : '' });
  if (problem) await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
}

/** The shops visited just now, with the time. */
async function restingShops() {
  const { visits = {} } = await chrome.storage.session.get('visits');
  return Object.fromEntries(Object.entries(visits).filter(([, at]) => Date.now() - at < REST_SECONDS * 1000));
}

/** One batch. Never two at once: a second call returns while the first is busy. */
function run(byHand, first = false) {
  return navigator.locks.request('run', { ifAvailable: true }, async (lock) => {
    if (!lock) return { checked: 0, busy: true };
    const { token, tables, enabled, updatedAt } = await settings();
    if (!token || (!enabled && !byHand)) return { checked: 0 };
    let checked = 0;
    try {
      await closeLeftoverTabs();
      const due = await dueOffers(token, tables.offers.id, new Date(Date.now() - RECHECK_HOURS * 3600000), new Date(updatedAt));
      const visits = await restingShops();
      const batch = pickBatch(due, BATCH, hostKey, Object.keys(visits));
      if (due.length && !batch.length) return { checked: 0, more: true };
      await chrome.storage.session.set({ visits: { ...visits, ...Object.fromEntries(batch.map(({ url }) => [hostKey(url), Date.now()])) } });
      if (batch.length) {
        const rules = await rulesFor(token, tables, first);
        let stopped = false;
        const work = async () => {
          while (batch.length && !stopped) {
            const offer = batch.shift();
            const sizes = offer.products.map((id) => rules.sizes[id]).filter(Boolean).join(', ');
            const result = await checkPage(offer.url, sizes, rules.shops[hostKey(offer.url)]);
            // Without a connection every shop is "unreachable", which says nothing about the offer.
            if (result.status === 'unreachable' && !navigator.onLine) throw new NotionError('offline', 'No connection');
            // Signed out or paused meanwhile: stop, and don't write with the old token.
            const current = await settings();
            if (current.token !== token || (!current.enabled && !byHand)) stopped = true;
            if (stopped) return;
            const decision = decide(offer, result, Boolean(sizes));
            await saveOffer(token, offer.id, toProperties(decision, new Date()));
            await remember(offer, decision);
            checked++;
          }
        };
        const done = await Promise.allSettled(Array.from({ length: PARALLEL }, () => work().catch((error) => {
          stopped = true;
          throw error;
        })));
        const failed = done.find((one) => one.status === 'rejected');
        if (failed) throw failed.reason;
        if (stopped) return { checked };
      }
      const progress = await countProgress(token, tables, checked, first);
      // Signed out meanwhile: leave nothing behind.
      if ((await settings()).token !== token) return { checked };
      await chrome.storage.local.set({ lastCheck: Date.now(), progress });
      await showProblem(null);
      return { checked, more: due.length > 0 };
    } catch (error) {
      console.error(error);
      await showProblem({ code: error.code || 'unknown', message: error.message, tables: error.tables || [] });
      return { checked, failed: true };
    }
  });
}

// One at a time, or two offers finishing together would overwrite each other.
const remember = (offer, decision) => navigator.locks.request('history', async () => {
  const { history } = await settings();
  const entry = { at: Date.now(), title: offer.title, url: offer.url, shop: hostKey(offer.url), status: decision.status, price: decision.price ?? null, from: decision.change?.from ?? null };
  await chrome.storage.local.set({ history: [entry, ...history].slice(0, HISTORY) });
});

async function connect(token) {
  try {
    const tables = await findTables(token);
    await chrome.storage.local.set({ token, tables });
    await showProblem(null);
    await schedule();
    return { ok: true };
  } catch (error) {
    return { ok: false, problem: { code: error.code || 'unknown', message: error.message, tables: error.tables || [] } };
  }
}

async function signOut() {
  await chrome.storage.local.clear();
  await chrome.storage.session.clear();
  await showProblem(null);
  await schedule();
  return { ok: true };
}

const ACTIONS = {
  connect: ({ token }) => connect(token),
  signOut,
  checkNow: ({ first }) => run(true, Boolean(first)),
  enable: async ({ enabled }) => {
    await chrome.storage.local.set({ enabled });
    await schedule();
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only the popup may give orders, not a script inside a website.
  if (message?.target !== 'worker' || sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  const action = Object.hasOwn(ACTIONS, message.action) && ACTIONS[message.action];
  if (!action) return;
  Promise.resolve(action(message)).then(sendResponse);
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) return run(false);
});
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  // A new version may read shops the old one couldn't.
  if (reason === 'update' && (await settings()).token) await chrome.storage.local.set({ updatedAt: Date.now() });
  await schedule();
});
chrome.runtime.onStartup.addListener(schedule);
// The Notion key is for the extension's own pages, never for scripts in a shop's page.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
