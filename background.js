// Every two minutes: ask Notion which offers are due, read a few of those pages, write back what
// was found. Notion holds all the state, so a closed browser only means a pause.
import { checkPage, closeLeftoverTab } from './lib/check.js';
import { dueOffers, findTables, hostKey, NotionError, readRules, saveOffer } from './lib/notion.js';
import { decide, pickBatch, toProperties } from './lib/update.js';

const ALARM = 'check';
const EVERY_MINUTES = 2;
const BATCH = 3;
/** Under 24 hours, so an offer doesn't slip to a later time every day. */
const RECHECK_HOURS = 20;
const RULES_MINUTES = 10;
const HISTORY = 30;

const settings = () => chrome.storage.local.get({ token: '', tables: null, enabled: true, history: [], problem: null, lastCheck: null });

async function schedule() {
  const { token, enabled } = await settings();
  if (!token || !enabled) return chrome.alarms.clear(ALARM);
  if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { delayInMinutes: 0.5, periodInMinutes: EVERY_MINUTES });
}

/** Product sizes and shop selectors, kept for a few minutes to spare Notion. */
async function rulesFor(token, tables, fresh) {
  const { rules } = await chrome.storage.session.get('rules');
  if (!fresh && rules && Date.now() - rules.at < RULES_MINUTES * 60000) return rules;
  const read = { ...(await readRules(token, tables)), at: Date.now() };
  await chrome.storage.session.set({ rules: read });
  return read;
}

async function showProblem(problem) {
  await chrome.storage.local.set({ problem });
  await chrome.action.setBadgeText({ text: problem ? '!' : '' });
  if (problem) await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
}

/** One batch. Never two at once: a second call returns while the first is busy. */
function run(byHand) {
  return navigator.locks.request('run', { ifAvailable: true }, async (lock) => {
    if (!lock) return { checked: 0, busy: true };
    const { token, tables, enabled } = await settings();
    if (!token || (!enabled && !byHand)) return { checked: 0 };
    let checked = 0;
    try {
      await closeLeftoverTab();
      const due = await dueOffers(token, tables.offers.id, new Date(Date.now() - RECHECK_HOURS * 3600000));
      const batch = pickBatch(due, BATCH, hostKey);
      if (batch.length) {
        const rules = await rulesFor(token, tables, byHand);
        for (const offer of batch) {
          // Signed out or paused halfway: stop, and don't write with the old token.
          const current = await settings();
          if (current.token !== token || (!current.enabled && !byHand)) return { checked };
          const sizes = offer.products.map((id) => rules.sizes[id]).filter(Boolean).join(', ');
          const result = await checkPage(offer.url, sizes, rules.shops[hostKey(offer.url)]);
          // Without a connection every shop is "unreachable", which says nothing about the offer.
          if (result.status === 'unreachable' && !navigator.onLine) throw new NotionError('offline', 'No connection');
          const decision = decide(offer, result, Boolean(sizes));
          await saveOffer(token, offer.id, toProperties(decision, new Date()));
          await remember(offer, decision);
          checked++;
        }
      }
      await chrome.storage.local.set({ lastCheck: Date.now() });
      await showProblem(null);
      return { checked };
    } catch (error) {
      console.error(error);
      await showProblem({ code: error.code || 'unknown', message: error.message, tables: error.tables || [] });
      return { checked, failed: true };
    }
  });
}

async function remember(offer, decision) {
  const { history } = await settings();
  const entry = { at: Date.now(), title: offer.title, url: offer.url, shop: hostKey(offer.url), status: decision.status, price: decision.price ?? null, from: decision.change?.from ?? null };
  await chrome.storage.local.set({ history: [entry, ...history].slice(0, HISTORY) });
}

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
  checkNow: () => run(true),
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
chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
// The Notion key is for the extension's own pages, never for scripts in a shop's page.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
