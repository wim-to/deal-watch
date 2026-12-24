// Reads one product page: first as a plain download, and in a background tab when that gives no
// price.

const FETCH_TIMEOUT_MS = 10000;
/** For the whole visit, however long the page itself keeps loading. */
const TAB_TIMEOUT_MS = 20000;
const OPEN_TIMEOUT_MS = 10000;
/** Once a page is complete, a price written by a script gets this many more readings. */
const TAB_TRIES = 4;
const TAB_WAIT_MS = 1500;
const PARSE_TIMEOUT_MS = 10000;
const MAX_BYTES = 10 * 1024 * 1024;

const GROUP = 'Deal Watch';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * True for an https page on the public web, by name. Links come from Notion, where an agent puts
 * them, and shouldn't point this browser at a router or an intranet. It can't see where a public
 * name leads, so it is a first barrier only.
 */
export function allowed(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|home\.arpa)$/.test(host)) return false;
  return host.includes('.') && !/^[\d.]+$/.test(host) && !host.startsWith('[');
}

/** A deleted product often redirects to the front page. */
const sentHome = (from, to) => new URL(from).pathname.length > 1 && new URL(from).pathname !== new URL(to).pathname && /^\/([a-z]{2}([-_][a-z]{2})?\/?)?$/i.test(new URL(to).pathname);

/** The registered part of a name, roughly: "www.shop.co.uk" and "shop.co.uk" are one site. */
export function siteOf(url) {
  const labels = new URL(url).hostname.replace(/\.$/, '').split('.');
  const size = labels.at(-1).length === 2 && /^(co|com|org|net|ac|or|ne)$/.test(labels.at(-2)) ? 3 : 2;
  return labels.slice(-size).join('.');
}

/** A page that ends up elsewhere isn't this offer, and a shop shouldn't pick what gets visited. */
const elsewhere = (from, to) => siteOf(from) !== siteOf(to);

/** The body, or null when it is too large. */
async function readBody(response) {
  const chunks = [];
  let size = 0;
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value: chunk } = await reader.read();
    if (done) break;
    size += chunk.length;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).arrayBuffer();
}

/** What an HTTP status says about the offer; null when the page itself must tell. */
function ofCode(code) {
  if (code === 404 || code === 410) return { status: 'gone' };
  if (code === 403 || code === 429 || code === 503) return { status: 'blocked' };
  if (code >= 400) return { status: 'unreachable' };
  return null;
}

const settled = (result) => result.status === 'ok' || result.status === 'soldout' || result.status === 'gone';

async function createParser() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['DOM_PARSER'],
    justification: 'Read the price in a downloaded product page',
  });
}

// Pages are read side by side, and Chrome refuses a second offscreen page.
let creating = null;

async function parse(html, options) {
  const answer = (async () => {
    creating ??= createParser().finally(() => (creating = null));
    await creating;
    return chrome.runtime.sendMessage({ target: 'offscreen', html, options });
  })().catch(() => null);
  // Gives up on a page that takes too long. Closing can't interrupt a script that is still busy, so
  // extract.js itself keeps an eye on the time.
  // Another page read at that moment gets no answer either, and is opened in a tab instead.
  const found = await Promise.race([answer, wait(PARSE_TIMEOUT_MS).then(() => 'slow')]);
  if (found === 'slow') chrome.offscreen.closeDocument().catch(() => {});
  return found && found !== 'slow' ? found : { status: 'none' };
}

function decode(buffer, response) {
  const head = new TextDecoder('latin1').decode(buffer.slice(0, 2048));
  const charset = response.headers.get('content-type')?.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(charset || 'utf-8').decode(buffer);
  } catch {
    return new TextDecoder().decode(buffer);
  }
}

async function download(url, options) {
  let response;
  let buffer;
  const stop = new AbortController();
  try {
    response = await fetch(url, { credentials: 'omit', signal: AbortSignal.any([stop.signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]) });
    if (!allowed(response.url)) return { status: 'refused' };
    if (elsewhere(url, response.url)) return { status: 'refused', reason: 'elsewhere' };
    buffer = await readBody(response);
  } catch {
    return { status: 'unreachable' };
  } finally {
    stop.abort();
  }
  const byCode = ofCode(response.status);
  if (byCode) return byCode;
  // In a tab, a link to a file would start a download.
  if (!/^$|html|xml|text\/plain/i.test(response.headers.get('content-type') ?? '')) return { status: 'refused' };
  if (sentHome(url, response.url)) return { status: 'gone', reason: 'home' };
  if (!buffer) return { status: 'none' };
  return parse(decode(buffer, response), { ...options, url: response.url });
}

// Remembered so that tabs left behind by a stopped worker are closed at the next run.
const openTabs = new Set();
const rememberTabs = () => chrome.storage.session.set({ openTabs: [...openTabs] });

/** Opens the page in a collapsed tab group, so it doesn't push the user's own tabs around. */
async function newTab(url) {
  // Chrome can keep running without a window, and then has no place for a tab.
  if (!(await chrome.windows.getAll({ windowTypes: ['normal'] })).length) return null;
  // Starts empty and loads only once it is tucked away in the group.
  const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
  // The group disappears with its last tab, which can be closed just before this one joins.
  for (let i = 0; i < 2; i++) {
    try {
      const [group] = await chrome.tabGroups.query({ title: GROUP, windowId: tab.windowId });
      const groupId = await chrome.tabs.group({ tabIds: tab.id, ...(group ? { groupId: group.id } : { createProperties: { windowId: tab.windowId } }) });
      if (!group) await chrome.tabGroups.update(groupId, { title: GROUP, color: 'blue', collapsed: true });
      break;
    } catch {
      // Without a group, for example while the user drags a tab, the page can still be read.
    }
  }
  // Chrome refuses changes to tabs while the user drags one.
  for (let i = 0; i < 5; i++) {
    try {
      return await chrome.tabs.update(tab.id, { url, muted: true });
    } catch {
      await wait(500);
    }
  }
  await chrome.tabs.remove(tab.id).catch(() => {});
  return null;
}

// One at a time, or two pages would each start a group.
let opening = Promise.resolve();

/** Reads the page as it is now, without waiting for it to finish loading. */
async function readNow(tabId, options) {
  const target = { tabId };
  await chrome.scripting.executeScript({ target, files: ['extract.js'], injectImmediately: true });
  const [{ result }] = await chrome.scripting.executeScript({
    target,
    injectImmediately: true,
    args: [options],
    func: (given) => ({
      url: location.href,
      state: document.readyState,
      code: performance.getEntriesByType('navigation')[0]?.responseStatus,
      found: DealWatchExtract.extract(document, { ...given, url: location.href }),
    }),
  });
  return result;
}

async function readUntilSettled(tabId, url, options, end) {
  let result = { status: 'unreachable' };
  let previous = '';
  let tries = 0;
  while (tries < TAB_TRIES && Date.now() < end) {
    await wait(TAB_WAIT_MS);
    let read;
    try {
      // A page stuck on a dialog or a busy script never answers.
      read = await Promise.race([readNow(tabId, options), wait(Math.max(0, end - Date.now()))]);
    } catch {
      // Chrome's own error page, or a page that is just being replaced: try again.
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      // The user closed it.
      if (!tab) return { status: 'later' };
      if (tab.status === 'complete') tries++;
      continue;
    }
    // Half a page can show a price without the "sold out" below it.
    if (!read || read.url === 'about:blank' || read.state === 'loading') continue;
    if (!allowed(read.url)) return { status: 'refused' };
    if (elsewhere(url, read.url)) {
      // Can be a waiting room or a check that sends the visitor back.
      result = { status: 'refused', reason: 'elsewhere' };
      if (read.state === 'complete') tries++;
      continue;
    }
    const byCode = ofCode(read.code);
    if (byCode?.status === 'gone') return byCode;
    if (sentHome(url, read.url)) return { status: 'gone', reason: 'home' };
    result = read.found;
    if (result.status === 'none' && byCode) result = byCode;
    // While images and ads still load, scripts may too: the same answer twice is enough.
    const complete = read.state === 'complete';
    const now = JSON.stringify(result);
    // The list of sizes can come after the price, and what is sold out after the list.
    if (settled(result) && !result.sizeUnknown && (now === previous || (complete && !result.sizeListed))) return result;
    previous = now;
    if (complete) tries++;
  }
  return result;
}

async function readTab(url, options) {
  const opened = opening.then(() => newTab(url));
  opening = Promise.race([opened.catch(() => {}), wait(OPEN_TIMEOUT_MS)]);
  const tab = await opened;
  if (!tab) return { status: 'later' };
  openTabs.add(tab.id);
  await rememberTabs();
  try {
    return await readUntilSettled(tab.id, url, options, Date.now() + TAB_TIMEOUT_MS);
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
    openTabs.delete(tab.id);
    await rememberTabs();
  }
}

/** Two tabs at a time, to stay light. */
const inTab = [Promise.resolve(), Promise.resolve()];
let turn = 0;
function queueTab(url, options) {
  const lane = turn++ % inTab.length;
  // Whatever Chrome doesn't answer to, the other offers go on. The tab is closed before the next round.
  const result = inTab[lane].then(() => Promise.race([readTab(url, options), wait(TAB_TIMEOUT_MS + OPEN_TIMEOUT_MS).then(() => ({ status: 'later' }))]));
  inTab[lane] = result.catch(() => {});
  return result;
}

export async function closeLeftoverTabs() {
  const { openTabs: left = [] } = await chrome.storage.session.get('openTabs');
  await Promise.race([Promise.all(left.map((id) => chrome.tabs.remove(id).catch(() => {}))), wait(5000)]);
  await chrome.storage.session.remove('openTabs');
}

/** Result 'later' says nothing about the offer: the page couldn't be opened now. */
export async function checkPage(url, sizes, rule = {}) {
  if (!allowed(url)) return { status: 'refused' };
  const options = { sizes, rule: { price: rule.price, soldOut: rule.soldOut } };
  const result = await download(url, options);
  // Several prices in the download are several prices in a tab too. A page that seems gone is looked
  // at once more, as some shops answer a download differently.
  if ((settled(result) && result.status !== 'gone' && !result.sizeUnknown && !result.sizeListed) || result.status === 'refused' || result.status === 'ambiguous') return result;
  const seen = await queueTab(url, options);
  // The price was already known; the tab was only for the size.
  if (result.status === 'ok' && seen.status !== 'ok' && seen.status !== 'soldout') return result;
  // Chrome shows a missing page without any text as its own error page, which can't be read.
  return result.status === 'gone' && seen.status === 'unreachable' ? result : seen;
}
