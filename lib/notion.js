// The only file that talks to Notion. Field names are Notion's own, in Dutch, and live here.

const API = 'https://api.notion.com/v1';
const VERSION = '2025-09-03';
const TIMEOUT_MS = 20000;

export const FIELDS = {
  title: 'Aanbieding',
  product: 'Product',
  link: 'Link',
  total: 'Prijs',
  price: 'Artikelprijs',
  previous: 'Vorige artikelprijs',
  changed: 'Prijs gewijzigd op',
  checked: 'Laatst gecontroleerd',
  status: 'Controle',
  detail: 'Controledetail',
};

export const STATUS = {
  ok: 'OK',
  soldOut: 'Uitverkocht',
  selector: 'Selector nodig',
  review: 'Te controleren',
  blocked: 'Geblokkeerd',
  gone: 'Pagina weg',
};

/** The tables the extension needs: found by name, recognised by their fields. */
const TABLES = {
  offers: { name: 'Aanbiedingen', fields: Object.values(FIELDS) },
  products: { name: 'Producten', fields: ['Maten'] },
  shops: { name: 'Shops', fields: ['Domein', 'Prijsselector', 'Uitverkocht-selector'] },
};

/** `code` is what the popup explains: token, offline, busy, notion, or missing (with `tables`). */
export class NotionError extends Error {
  constructor(code, message, tables = []) {
    super(message);
    this.code = code;
    this.tables = tables;
  }
}

async function request(token, method, path, body) {
  let response;
  try {
    response = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new NotionError('offline', error.message);
  }
  if (response.ok) return response.json();
  const problem = await response.json().catch(() => ({}));
  const code = response.status === 401 ? 'token' : response.status === 429 || response.status >= 500 ? 'busy' : 'notion';
  throw new NotionError(code, problem.message || `HTTP ${response.status}`);
}

const plain = (parts) => (parts || []).map((part) => part.plain_text).join('');

/** Finds the three tables among what the connection may see. */
export async function findTables(token) {
  const sources = [];
  let cursor;
  do {
    const page = await request(token, 'POST', '/search', {
      filter: { property: 'object', value: 'data_source' },
      page_size: 100,
      start_cursor: cursor,
    });
    sources.push(...page.results);
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);

  const tables = {};
  const missing = [];
  for (const [key, { name, fields }] of Object.entries(TABLES)) {
    const found = sources.find(
      (source) => plain(source.title) === name && !source.in_trash && fields.every((field) => source.properties?.[field]),
    );
    if (found) tables[key] = { id: found.id, url: found.url || null };
    else missing.push(name);
  }
  if (missing.length) throw new NotionError('missing', `Not found: ${missing.join(', ')}`, missing);
  return tables;
}

export function readOffer(page) {
  const p = page.properties;
  return {
    id: page.id,
    title: plain(p[FIELDS.title].title),
    url: p[FIELDS.link].url,
    products: p[FIELDS.product].relation.map((item) => item.id),
    total: p[FIELDS.total].number,
    price: p[FIELDS.price].number,
    status: p[FIELDS.status].select?.name ?? null,
  };
}

const TRACKED = [
  { property: FIELDS.link, url: { is_not_empty: true } },
  { property: FIELDS.status, select: { does_not_equal: STATUS.gone } },
];

/**
 * Offers to check: never checked first, then those without a selector that were last read by an
 * older version of the extension, then the longest ago.
 */
export async function dueOffers(token, table, before, updated) {
  const never = await request(token, 'POST', `/data_sources/${table}/query`, {
    filter: { and: [...TRACKED, { property: FIELDS.checked, date: { is_empty: true } }] },
    page_size: 100,
  });
  if (never.results.length) return never.results.map(readOffer);
  if (updated > before) {
    const retry = await request(token, 'POST', `/data_sources/${table}/query`, {
      filter: { and: [...TRACKED, { property: FIELDS.status, select: { equals: STATUS.selector } }, { property: FIELDS.checked, date: { before: updated.toISOString() } }] },
      page_size: 100,
    });
    if (retry.results.length) return retry.results.map(readOffer);
  }
  const old = await request(token, 'POST', `/data_sources/${table}/query`, {
    filter: { and: [...TRACKED, { property: FIELDS.checked, date: { before: before.toISOString() } }] },
    sorts: [{ property: FIELDS.checked, direction: 'ascending' }],
    page_size: 100,
  });
  return old.results.map(readOffer);
}

async function all(token, table, filter) {
  const pages = [];
  let cursor;
  do {
    const page = await request(token, 'POST', `/data_sources/${table}/query`, { filter, page_size: 100, start_cursor: cursor });
    pages.push(...page.results);
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);
  return pages;
}

/** How many offers `dueOffers` still has to give, one round after another. */
export async function countDue(token, table, before, updated) {
  const pages = await all(token, table, { and: TRACKED });
  return pages.filter(({ properties: p }) => {
    const checked = p[FIELDS.checked].date?.start;
    return !checked || new Date(checked) < before || (p[FIELDS.status].select?.name === STATUS.selector && new Date(checked) < updated);
  }).length;
}

/** Wanted sizes per product, and how to read each shop that needs help. */
export async function readRules(token, tables) {
  const [products, shops] = await Promise.all([all(token, tables.products.id), all(token, tables.shops.id)]);
  return {
    sizes: Object.fromEntries(products.map((page) => [page.id, plain(page.properties.Maten.rich_text)])),
    shops: Object.fromEntries(
      shops.map(({ properties: p }) => [
        hostKey(plain(p.Domein.title)),
        {
          price: plain(p.Prijsselector.rich_text).trim(),
          soldOut: plain(p['Uitverkocht-selector'].rich_text).trim(),
        },
      ]),
    ),
  };
}

/** "https://www.amazon.de/dp/1" and "amazon.de" are the same shop. */
export function hostKey(value) {
  return String(value).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/:?#].*$/, '');
}

export const saveOffer = (token, id, properties) => request(token, 'PATCH', `/pages/${id}`, { properties });
