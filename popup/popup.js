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
  link.href = entry.url;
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
  item.append(link);
  return item;
}

async function render() {
  const state = await chrome.storage.local.get({ token: '', tables: null, enabled: true, history: [], problem: null, lastCheck: null });
  $('setup').hidden = Boolean(state.token);
  $('main').hidden = !state.token;
  showProblem(state.problem);
  if (!state.token) return;
  $('enabled').checked = state.enabled;
  $('last').textContent = state.lastCheck ? t('lastCheck', ago(state.lastCheck)) : t('neverChecked');
  $('open').hidden = !state.tables.offers.url;
  if (state.tables.offers.url) $('open').href = state.tables.offers.url;
  $('history').replaceChildren(...state.history.map(historyRow));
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

$('enabled').addEventListener('change', () => send('enable', { enabled: $('enabled').checked }));

$('sign-out').addEventListener('click', async () => {
  await send('signOut');
  await render();
  $('token').focus();
});

$('check').addEventListener('click', async () => {
  $('check').disabled = true;
  $('status').textContent = t('checking');
  const answer = await send('checkNow');
  $('check').disabled = false;
  if (answer.failed) $('status').textContent = '';
  else if (answer.busy) $('status').textContent = t('alreadyChecking');
  else $('status').textContent = answer.checked ? t('checkedCount', String(answer.checked)) : t('nothingDue');
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') render();
});

localize();
render();
