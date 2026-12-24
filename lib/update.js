// What a check means for the offer in Notion. No network and no chrome.*, so it can be tested.
import { FIELDS, SIZE_UNKNOWN, STATUS } from './notion.js';

/** A price under half or over double the known one is more often a misread page than a deal. */
const SUSPICIOUS = 2;

const euro = (n) => `€${n.toFixed(2).replace('.', ',')}`;

const SELECTOR_REASON = {
  invalid: 'De selector in Shops is ongeldig.',
  missing: 'De selector in Shops vindt niets op deze pagina.',
  noprice: 'De selector in Shops vindt een element zonder prijs.',
  several: 'De selector in Shops vindt meerdere verschillende prijzen.',
};

/** Text from a shop, for a field that people and the agent read: a colour and nothing else. */
const plainColor = (color) => color.replace(/[^\p{L}\p{N}/-]+/gu, ' ').trim().slice(0, 30).trim();

const BACK = 'Weer op voorraad sinds';
const BACK_DAYS = 7;

/** Since when it is back in stock. Stays a week, so the agent sees it however often prices are read. */
function restocked(offer, now) {
  const today = now.toISOString().slice(0, 10);
  if (offer.status === STATUS.soldOut) return today;
  const since = offer.detail?.match(/Weer op voorraad sinds (\d{4}-\d{2}-\d{2})/)?.[1];
  return since && now - new Date(since) < BACK_DAYS * 86400000 ? since : null;
}

/** Whether an offer's size matters. "12 l" says which backpack it is; there is nothing to choose. */
export const isChoice = (sizes) => sizes.split(',').some((size) => size.trim() && !/^\s*\d+(?:[.,]\d+)?\s*(?:l|liter|litre|cl|ml)\s*$/i.test(size));

/** @returns {{status: string, detail: string, price?: number, change?: {from: number, to: number}}} */
export function decide(offer, result, wantsSize, now = new Date()) {
  switch (result.status) {
    case 'gone':
      return { status: STATUS.gone, detail: result.reason === 'home' ? 'De link leidt naar de startpagina.' : 'De pagina bestaat niet meer.' };
    case 'blocked':
      return { status: STATUS.blocked, detail: 'De shop toont een robotcontrole of weigert de toegang.' };
    case 'unreachable':
      return { status: STATUS.review, detail: 'De shop was niet bereikbaar.' };
    case 'failed':
      return { status: STATUS.review, detail: 'Het lezen van deze pagina mislukte.' };
    case 'refused':
      if (result.reason === 'elsewhere') return { status: STATUS.review, detail: 'De link leidt naar een andere site.' };
      return { status: STATUS.review, detail: 'Dit is geen gewone https-link naar een webshop.' };
    case 'soldout':
      return { status: STATUS.soldOut, detail: result.reason === 'size' ? 'De gewenste maat is uitverkocht of staat er niet bij.' : '' };
    case 'selector':
      return { status: STATUS.selector, detail: SELECTOR_REASON[result.reason] };
    case 'ambiguous':
      return { status: STATUS.selector, detail: 'De pagina noemt meerdere prijzen; niet duidelijk welke geldt.' };
    case 'none':
      return { status: STATUS.selector, detail: 'Geen prijs gevonden in de gegevens van de pagina.' };
  }

  if (!(result.price > 0)) return decide(offer, { status: 'none' }, wantsSize, now);
  if (result.currency && result.currency !== 'EUR') {
    return { status: STATUS.review, detail: `Prijs in ${result.currency}: ${result.price}.` };
  }
  // The first reading is held against the price found at discovery, even though that may include
  // shipping: it is there to catch a wrong element, not a few euros.
  const known = offer.price ?? offer.total;
  if (known && (result.price * SUSPICIOUS < known || result.price > known * SUSPICIOUS)) {
    return { status: STATUS.review, detail: `Las ${euro(result.price)}, terwijl ${euro(known)} bekend was. Niet overgenomen.` };
  }
  const notes = [];
  const back = restocked(offer, now);
  if (back) notes.push(`${BACK} ${back}.`);
  if (plainColor(result.color ?? '')) notes.push(`Goedkoopste kleur: ${plainColor(result.color)}.`);
  if (wantsSize && !result.sizeSeen) notes.push(result.sizeListed ? 'Maat staat in de lijst, voorraad per maat niet vermeld.' : `${SIZE_UNKNOWN}.`);
  const decision = { status: STATUS.ok, detail: notes.join(' '), price: result.price };
  if (offer.price != null && offer.price !== result.price) decision.change = { from: offer.price, to: result.price };
  return decision;
}

/** The decision as Notion properties. The agent's own fields, such as Prijs, are never touched. */
export function toProperties(decision, now) {
  const date = { date: { start: now.toISOString() } };
  const properties = {
    [FIELDS.checked]: date,
    [FIELDS.status]: { select: { name: decision.status } },
    [FIELDS.detail]: { rich_text: decision.detail ? [{ text: { content: decision.detail } }] : [] },
  };
  if (decision.price != null) properties[FIELDS.price] = { number: decision.price };
  if (decision.change) {
    properties[FIELDS.previous] = { number: decision.change.from };
    properties[FIELDS.changed] = date;
  }
  return properties;
}

/** At most `limit` offers, each from another shop and none from the shops that must rest. */
export function pickBatch(offers, limit, keyOf, resting = []) {
  const shops = new Set(resting);
  const batch = [];
  for (const offer of offers) {
    const key = keyOf(offer.url);
    if (shops.has(key)) continue;
    shops.add(key);
    batch.push(offer);
    if (batch.length === limit) break;
  }
  return batch;
}
