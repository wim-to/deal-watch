// Reads one product page: first as a plain download, and in a background tab when that gives no
// price or the shop is marked "Tabblad nodig".

const FETCH_TIMEOUT_MS = 20000;
const TAB_TIMEOUT_MS = 25000;
const TAB_TRIES = 4;
const TAB_WAIT_MS = 1500;
const MAX_BYTES = 10 * 1024 * 1024;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * True for an https page on the public web, by name. Links come from Notion, where an agent puts
 * them, and must not be able to point this browser, with its cookies, at a router or an intranet.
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
  if (/(^|\.)(localhost|local|internal)$/.test(host)) return false;
  return host.includes('.') && !/^[\d.]+$/.test(host) && !host.startsWith('[');
}

/** A deleted product often redirects to the front page. */
const sentHome = (from, to) => new URL(from).pathname.length > 1 && /^\/([a-z]{2}([-_][a-z]{2})?\/?)?$/i.test(new URL(to).pathname);

const settled = (result) => result.status === 'ok' || result.status === 'soldout' || result.status === 'gone';

async function parse(html, options) {
  // Two offers never overlap, so only an earlier run can have made the page already.
  if (!(await chrome.offscreen.hasDocument())) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['DOM_PARSER'],
      justification: 'Read the price in a downloaded product page',
    });
  }
  return chrome.runtime.sendMessage({ target: 'offscreen', html, options });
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
  try {
    response = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!allowed(response.url)) return { status: 'refused' };
    buffer = await response.arrayBuffer();
  } catch {
    return { status: 'unreachable' };
  }
  if (response.status === 404 || response.status === 410) return { status: 'gone' };
  if (response.status === 403 || response.status === 429 || response.status === 503) return { status: 'blocked' };
  if (!response.ok) return { status: 'unreachable' };
  if (sentHome(url, response.url)) return { status: 'gone', reason: 'home' };
  if (buffer.byteLength > MAX_BYTES) return { status: 'none' };
  return parse(decode(buffer, response), { ...options, url: response.url });
}

async function loaded(tabId) {
  const end = Date.now() + TAB_TIMEOUT_MS;
  while (Date.now() < end) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') return;
    await wait(500);
  }
}

async function readTab(url, options) {
  const tab = await chrome.tabs.create({ url, active: false });
  // Remembered so that a tab left behind by a stopped worker is closed at the next run.
  await chrome.storage.session.set({ openTab: tab.id });
  try {
    await chrome.tabs.update(tab.id, { muted: true });
    await loaded(tab.id);
    let result = { status: 'unreachable' };
    for (let i = 0; i < TAB_TRIES && !settled(result); i++) {
      await wait(TAB_WAIT_MS);
      try {
        const target = { tabId: tab.id };
        await chrome.scripting.executeScript({ target, files: ['extract.js'] });
        const [{ result: read }] = await chrome.scripting.executeScript({
          target,
          args: [options],
          func: (given) => ({
            url: location.href,
            code: performance.getEntriesByType('navigation')[0]?.responseStatus,
            found: DealWatchExtract.extract(document, { ...given, url: location.href }),
          }),
        });
        if (!allowed(read.url)) return { status: 'refused' };
        if (read.code === 404 || read.code === 410) return { status: 'gone' };
        if (sentHome(url, read.url)) return { status: 'gone', reason: 'home' };
        result = read.found;
        if (result.status === 'none' && [403, 429, 503].includes(read.code)) result = { status: 'blocked' };
      } catch {
        // Chrome's own error page, or a page that is just being replaced: try again.
      }
    }
    return result;
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => {});
    await chrome.storage.session.remove('openTab');
  }
}

export async function closeLeftoverTab() {
  const { openTab } = await chrome.storage.session.get('openTab');
  if (openTab === undefined) return;
  await chrome.tabs.remove(openTab).catch(() => {});
  await chrome.storage.session.remove('openTab');
}

export async function checkPage(url, sizes, rule = {}) {
  if (!allowed(url)) return { status: 'refused' };
  const options = { sizes, rule: { price: rule.price, soldOut: rule.soldOut } };
  if (!rule.tab) {
    const result = await download(url, options);
    if (settled(result) || result.status === 'refused') return result;
  }
  return readTab(url, options);
}
