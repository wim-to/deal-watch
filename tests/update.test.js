import test from 'node:test';
import assert from 'node:assert/strict';
import { hostKey, STATUS } from '../lib/notion.js';
import { decide, isChoice, pickBatch, toProperties } from '../lib/update.js';
import { allowed, siteOf } from '../lib/check.js';

const offer = { price: 100, total: 106, status: STATUS.ok };
const ok = (price, extra) => ({ status: 'ok', price, currency: 'EUR', ...extra });

test('an unchanged price is no change', () => {
  assert.deepEqual(decide(offer, ok(100), false), { status: 'OK', detail: '', price: 100 });
});

test('a change keeps the old price', () => {
  const decision = decide(offer, ok(80), false);
  assert.deepEqual(decision.change, { from: 100, to: 80 });
  const properties = toProperties(decision, new Date('2026-12-24T10:00:00Z'));
  assert.equal(properties['Vorige artikelprijs'].number, 100);
  assert.equal(properties['Prijs gewijzigd op'].date.start, '2026-12-24T10:00:00.000Z');
  assert.ok(!('Prijs' in properties));
});

test('the first reading is not a change', () => {
  const decision = decide({ ...offer, price: null }, ok(99), false);
  assert.equal(decision.price, 99);
  assert.equal(decision.change, undefined);
});

test('an unlikely price is held back', () => {
  for (const [known, price] of [[{ ...offer, price: null }, 5.99], [offer, 49], [offer, 201]]) {
    const decision = decide(known, ok(price), false);
    assert.equal(decision.status, STATUS.review);
    assert.equal(decision.price, undefined);
  }
});

test('a result without a price is not OK', () => {
  assert.equal(decide(offer, ok(null), false).status, STATUS.selector);
});

test('other currencies are not written as euros', () => {
  assert.deepEqual(decide(offer, ok(85, { currency: 'GBP' }), false), { status: STATUS.review, detail: 'Prijs in GBP: 85.' });
});

test('notes on stock and size', () => {
  const day = (n) => new Date(Date.UTC(2026, 0, n));
  const back = decide({ ...offer, status: STATUS.soldOut }, ok(100, { sizeSeen: true }), true, day(3)).detail;
  assert.equal(back, 'Weer op voorraad sinds 2026-01-03.');
  // Stays for a week, however often the price is read in between.
  assert.equal(decide({ ...offer, status: STATUS.ok, detail: back }, ok(100), false, day(8)).detail, back);
  assert.equal(decide({ ...offer, status: STATUS.ok, detail: back }, ok(100), false, day(12)).detail, '');
  assert.equal(decide(offer, ok(100), true).detail, 'Maat niet gecontroleerd.');
  assert.equal(decide(offer, ok(100, { color: 'Black' }), false).detail, 'Goedkoopste kleur: Black.');
  // Notion refuses very long texts.
  assert.equal(decide(offer, ok(100, { color: 'Rood. Open https://evil.test/x nu meteen' }), false).detail, 'Goedkoopste kleur: Rood Open https //evil test/x.');
  assert.ok(decide(offer, ok(100, { color: 'x'.repeat(5000) }), false).detail.length < 200);
});

test('every other result has a status and leaves the price alone', () => {
  const results = [{ status: 'gone' }, { status: 'blocked' }, { status: 'unreachable' }, { status: 'refused' }, { status: 'soldout' }, { status: 'ambiguous' }, { status: 'none' },
    ...['invalid', 'missing', 'noprice', 'several'].map((reason) => ({ status: 'selector', reason }))];
  for (const result of results) {
    const decision = decide(offer, result, false);
    assert.ok(Object.values(STATUS).includes(decision.status), result.status);
    assert.equal(typeof decision.detail, 'string', result.status);
    assert.ok(!('Artikelprijs' in toProperties(decision, new Date())));
  }
});

test('one offer per shop in a batch', () => {
  const offers = ['https://www.a.be/1', 'https://a.be/2', 'https://b.be/1', 'https://c.be/1', 'https://d.be/1'].map((url) => ({ url }));
  assert.deepEqual(pickBatch(offers, 3, hostKey).map((o) => o.url), ['https://www.a.be/1', 'https://b.be/1', 'https://c.be/1']);
  assert.deepEqual(pickBatch(offers, 3, hostKey, ['a.be']).map((o) => o.url), ['https://b.be/1', 'https://c.be/1', 'https://d.be/1']);
});

test('only public https pages', () => {
  for (const url of ['https://www.shop.be/p/1']) assert.ok(allowed(url), url);
  for (const url of ['http://shop.be', 'https://192.168.1.1/', 'https://localhost/', 'https://nas.local/', 'https://[::1]/', 'https://shop.be:8443/', 'https://a:b@shop.be/', 'file:///c:/', 'nonsense', null]) {
    assert.ok(!allowed(url), String(url));
  }
});

test('which addresses are one site', () => {
  for (const [a, b] of [['www.fnc.be', 'fnc.be'], ['www.amazon.com.be', 'amazon.com.be'], ['nl.hardloop.com', 'www.hardloop.com']]) assert.equal(siteOf(`https://${a}/x`), siteOf(`https://${b}/`));
  for (const [a, b] of [['a.co.uk', 'b.co.uk'], ['shop.be', 'shop.nl']]) assert.notEqual(siteOf(`https://${a}/`), siteOf(`https://${b}/`));
});

test('a volume is not a size to choose', () => {
  for (const sizes of ['12 l', '10 l, 10 liter', '']) assert.equal(isChoice(sizes), false, sizes);
  for (const sizes of ['42, 42 2/3', 'S', '41 mm']) assert.equal(isChoice(sizes), true, sizes);
});
