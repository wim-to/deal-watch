// Popup and options page: connect to Notion, pause or start checking, and see the last checks.
// The worker does the work; this page sends it orders and shows what it stored.

const $ = (id) => document.getElementById(id);

function t(key, substitutions) {
  return chrome.i18n.getMessage(key, substitutions) || '';
}

const locale = chrome.i18n.getUILanguage();
const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });

function localize() {
  document.documentElement.lang = locale;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
}

const send = (action, extra) => chrome.runtime.sendMessage({ target: 'worker', action, ...extra });

// The worker stores Notion's own status names; the popup shows them in the browser's language.
const STATUS_TEXT = {
  Uitverkocht: () => t('statusSoldOut'),
  'Selector nodig': () => t('statusSelector'),
  'Te controleren': () => t('statusReview'),
  Geblokkeerd: () => t('statusBlocked'),
  'Pagina weg': () => t('statusGone'),
};

function problemText(problem) {
  switch (problem.code) {
    case 'token': return t('problemToken');
    case 'offline': return t('problemOffline');
    case 'busy': return t('problemBusy');
    case 'missing': return t('problemMissing', problem.tables.join(', '));
    default: return t('problemOther', problem.message);
  }
}

function showProblem(problem) {
  $('error').hidden = !problem;
  $('error').textContent = problem ? problemText(problem) : '';
}

/** "5 minutes ago", in the browser's language. */
function ago(time) {
  const minutes = Math.round((time - Date.now()) / 60000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (minutes >= 0) return format.format(0, 'second');
  if (minutes > -60) return format.format(minutes, 'minute');
  if (minutes > -1440) return format.format(Math.round(minutes / 60), 'hour');
  return format.format(Math.round(minutes / 1440), 'day');
}

function historyRow(entry) {
  const link = document.createElement('a');
  link.className = 'check';
  // The address comes from Notion.
  if (/^https:\/\//i.test(entry.url)) link.href = entry.url;
  link.target = '_blank';
  link.rel = 'noreferrer';

  const text = document.createElement('span');
  text.className = 'row-text';
  const title = document.createElement('span');
  title.className = 'row-label';
  title.textContent = entry.title;
  const shop = document.createElement('span');
  shop.className = 'row-sub';
  shop.textContent = `${entry.shop} · ${ago(entry.at)}`;
  text.append(title, shop);

  const result = document.createElement('span');
  result.className = 'check-result';
  if (entry.price == null) {
    result.classList.add('row-sub');
    result.textContent = STATUS_TEXT[entry.status]?.() ?? entry.status;
  } else {
    if (entry.from != null) {
      const old = document.createElement('s');
      old.textContent = euro.format(entry.from);
      result.append(old, ' ');
    }
    result.append(euro.format(entry.price));
  }
  link.append(text, result);
  const item = document.createElement('li');
  item.dataset.key = `${entry.at} ${entry.url}`;
  item.append(link);
  return item;
}

async function render() {
  const state = await chrome.storage.local.get({ token: '', tables: null, enabled: true, every: 24, history: [], problem: null, lastCheck: null, left: null });
  $('setup').hidden = Boolean(state.token);
  $('main').hidden = !state.token;
  showProblem(state.problem);
  if (!state.token) return;
  $('enabled').checked = state.enabled;
  $('every').value = String(state.every);
  const { left, lastCheck } = state;
  if (!lastCheck) $('last').textContent = t('neverChecked');
  else if (!left) $('last').textContent = t('lastCheck', ago(lastCheck));
  else $('last').textContent = `${left.count ? t('left', String(left.count)) : t('upToDate')} · ${ago(lastCheck)}`;
  $('open').hidden = !state.tables.offers.url;
  if (state.tables.offers.url) $('open').href = state.tables.offers.url;
  // A new check comes in every few seconds; keep the place of someone going through the list.
  const focused = document.activeElement?.closest?.('#history li')?.dataset.key;
  const scrolled = $('history').scrollTop;
  $('history').replaceChildren(...state.history.map(historyRow));
  $('history').scrollTop = scrolled;
  if (focused) [...$('history').children].find((item) => item.dataset.key === focused)?.firstChild.focus({ preventScroll: true });
  $('history').hidden = !state.history.length;
  $('empty').hidden = state.history.length > 0;
}

$('setup').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('connect').disabled = true;
  showProblem(null);
  const answer = await send('connect', { token: $('token').value.trim() });
  $('connect').disabled = false;
  if (!answer.ok) return showProblem(answer.problem);
  $('token').value = '';
  await render();
  $('check').focus();
});

$('enabled').addEventListener('change', () => {
  send('enable', { enabled: $('enabled').checked });
});

$('every').addEventListener('change', () => send('setEvery', { every: Number($('every').value) }));

$('sign-out').addEventListener('click', async () => {
  await send('signOut');
  await render();
  $('token').focus();
});

/** The worker checks the list; closing the popup changes nothing. */
function showWork(work) {
  $('check').disabled = work === 'busy';
  $('status').textContent = work === 'busy' ? t('checking') : '';
}

$('check').addEventListener('click', () => {
  showWork('busy');
  send('checkNow');
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') render();
  if (area === 'session' && changes.work) showWork(changes.work.newValue);
});

localize();
render();
chrome.storage.session.get('work').then(({ work }) => showWork(work));
