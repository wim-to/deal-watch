import test from 'node:test';
import assert from 'node:assert/strict';
import '../extract.js';

const { parsePrice, parseCurrency, normalizeSize, parseSizes, sizeFromName, jsonLdOffers, choose } = globalThis.DealWatchExtract;
const URL_ = 'https://shop.be/x-ultra?color=1';
const read = (data, sizes = '') => choose(jsonLdOffers([JSON.stringify(data)], URL_), parseSizes(sizes), URL_);
const offer = (price, extra) => ({ '@type': 'Offer', price, priceCurrency: 'EUR', ...extra });

test('prices as shops write them', () => {
  const cases = {
    '€ 49,99': 49.99, '49.99 €': 49.99, '€ 1.299,95': 1299.95, '1 299,95 €': 1299.95, '1\u202f299,95 €': 1299.95,
    '€1,299.95': 1299.95, '49,-': 49, 'EUR 50': 50, '49\n   99': 49.99, '€ 40,00 -20%': 40, '€49,99 €49,99': 49.99, '1 299 €': 1299,
  };
  for (const [text, price] of Object.entries(cases)) assert.equal(parsePrice(text), price, text);
});

test('two prices or none is no price', () => {
  for (const text of ['€ 89,95 € 120,00', '', 'Gratis verzending', null, '-20%', '€ 0,00']) assert.equal(parsePrice(text), null, String(text));
});

test('currencies', () => {
  assert.equal(parseCurrency('€ 5'), 'EUR');
  assert.equal(parseCurrency('£5'), 'GBP');
  assert.equal(parseCurrency('5'), null);
});

test('sizes in every notation', () => {
  assert.deepEqual(parseSizes('42 / 42 2/3'), ['42', '42 2/3']);
  assert.deepEqual(parseSizes('Maat 42 en 43'), ['42', '43']);
  assert.equal(normalizeSize('42 2/3 EU'), '42 2/3');
  const cases = { 42: '42', '42 2/3': '42 2/3', '42⅔': '42 2/3', '42.7': '42 2/3', '42,5': '42.5', 'EU 42 2/3 / UK 8.5': '42 2/3', 'UK 8': null, 'US 42': null, '10': null, 'One size': null };
  for (const [text, size] of Object.entries(cases)) assert.equal(normalizeSize(text), size, text);
  assert.deepEqual(parseSizes('42, 42 2/3'), ['42', '42 2/3']);
  assert.equal(sizeFromName('X Ultra 360 GTX - 42 2/3'), '42 2/3');
  assert.equal(sizeFromName('Salomon Cross 12'), null);
});

test('a simple product', () => {
  assert.partialDeepStrictEqual(read({ '@type': 'Product', offers: offer('104.80', { availability: 'https://schema.org/InStock' }) }), { status: 'ok', price: 104.8, currency: 'EUR' });
});

test('sold out', () => {
  assert.equal(read({ '@type': 'Product', offers: offer(50, { availability: 'OutOfStock' }) }).status, 'soldout');
});

const variants = (sizes) => ({ '@graph': [{ '@type': 'ProductGroup', hasVariant: sizes.map(([size, price, stock]) => ({ '@type': 'Product', size, offers: offer(price, { availability: stock ? 'InStock' : 'OutOfStock' }) })) }] });

test('the wanted size decides price and stock', () => {
  const page = variants([['41', 90, true], ['42', 110, true], ['42 2/3', 105, true]]);
  assert.partialDeepStrictEqual(read(page, '42'), { status: 'ok', price: 110, sizeSeen: true });
  assert.partialDeepStrictEqual(read(page, '42, 42 2/3'), { status: 'ok', price: 105 });
  assert.equal(read(variants([['41', 90, true], ['42', 110, false]]), '42').status, 'soldout');
  assert.partialDeepStrictEqual(read(variants([['41', 90, true]]), '42'), { status: 'soldout', reason: 'size' });
});

test('different prices for one size are not guessed', () => {
  assert.equal(read(variants([['42', 110, true], ['42', 95, true]]), '42').status, 'ambiguous');
  assert.equal(read({ '@type': 'Product', offers: [offer(50), offer(60)] }).status, 'ambiguous');
});

test('the cheapest colour counts, when the page names the colours', () => {
  const page = (first, second) => ({ '@type': 'ProductGroup', hasVariant: [{ '@type': 'Product', ...first }, { '@type': 'Product', ...second }] });
  const red = { color: 'Red', offers: offer(70, { url: '/x-ultra?aid=1&amp;' }) };
  assert.partialDeepStrictEqual(read(page(red, { color: 'Blue', offers: offer(65) })), { status: 'ok', price: 65, color: 'Blue' });
  assert.partialDeepStrictEqual(read(page(red, { color: 'Blue', offers: offer(65, { availability: 'OutOfStock' }) })), { status: 'ok', price: 70 });
  assert.equal(read(page(red, { offers: offer(65) })).status, 'ambiguous');
  assert.equal(read(page(red, { color: 'Blue', offers: offer(65) }), '42').status, 'ambiguous');
  assert.partialDeepStrictEqual(read(page({ ...red, size: '42' }, { color: 'Blue', size: '42', offers: offer(65) }), '42'), { status: 'ok', price: 65, color: 'Blue', sizeSeen: true });
  const offers = jsonLdOffers([JSON.stringify(page(red, { color: 'Blue', offers: offer(65) }))], URL_);
  assert.equal(choose(offers, [], 'https://shop.be/x-ultra?aid=1').price, 70);
});

test('the offer of the exact address wins over other colours', () => {
  const page = { '@type': 'Product', offers: [offer(50, { url: '/x-ultra?color=1' }), offer(60, { url: '/x-ultra?color=2' })] };
  assert.partialDeepStrictEqual(read(page), { status: 'ok', price: 50 });
});

test('a "from" price is not a price', () => {
  assert.equal(read({ '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: 50, highPrice: 80 } }).status, 'ambiguous');
  assert.partialDeepStrictEqual(read({ '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: '50.00', highPrice: 50, priceCurrency: 'EUR' } }), { status: 'ok', price: 50 });
});

test('the old price in a price specification is ignored', () => {
  const specs = [{ price: 120, priceType: 'https://schema.org/ListPrice' }, { price: 90 }];
  assert.partialDeepStrictEqual(read({ '@type': 'Product', offers: { '@type': 'Offer', priceCurrency: 'EUR', priceSpecification: specs } }), { status: 'ok', price: 90 });
});

test('broken data and recommended products are ignored', () => {
  assert.equal(choose(jsonLdOffers(['{oops', JSON.stringify({ '@type': 'ItemList', itemListElement: [{ item: { '@type': 'Product', offers: offer(5) } }] })], URL_), [], URL_).status, 'none');
});

test('of several products only the one of this page counts', () => {
  const own = { '@type': 'Product', name: 'X Ultra 360', offers: offer(100, { availability: 'OutOfStock' }) };
  const other = { '@type': 'Product', name: 'Trailblazer', offers: offer(90, { availability: 'InStock' }) };
  const page = (heading) => choose(jsonLdOffers([JSON.stringify([own, other])], URL_, heading), [], URL_);
  assert.equal(page('X  Ultra 360').status, 'soldout');
  assert.partialDeepStrictEqual(page('Iets anders'), { status: 'ambiguous', reason: 'products' });
  // One shoe, with a product per size.
  const shoe = (size, price) => ({ '@type': 'Product', name: `X Ultra 360 - ${size}`, offers: offer(price) });
  assert.partialDeepStrictEqual(read([shoe('41', 90), shoe('42', 95)], '42'), { status: 'ok', price: 95, sizeSeen: true });
});

test('sizes listed on one offer', () => {
  const page = (size) => ({ '@type': 'Product', size, offers: offer(90, { availability: 'InStock' }) });
  assert.partialDeepStrictEqual(read(page(['41', '42', '43']), '42'), { status: 'ok', price: 90, sizeSeen: false });
  assert.partialDeepStrictEqual(read(page(['40', '41']), '42'), { status: 'soldout', reason: 'size' });
  // Only the size that happens to be selected.
  assert.partialDeepStrictEqual(read(page('41'), '42'), { status: 'ok', sizeSeen: false });
});

test('another wanted size counts when the one in the address is sold out', () => {
  const variant = (size, stock, url, color) => ({ '@type': 'Product', size, color, offers: offer(90, { availability: stock, url }) });
  const page = (color) => ({ '@type': 'ProductGroup', hasVariant: [variant('42', 'OutOfStock', URL_, 'Black'), variant('42 2/3', 'InStock', 'https://shop.be/x-ultra?color=9', color)] });
  assert.equal(read(page('Black'), '42, 42 2/3').status, 'ok');
  assert.equal(read(page('Red'), '42, 42 2/3').status, 'soldout');
});

test('sold out in other words', () => {
  for (const availability of ['Out of stock', 'out_of_stock', 'oos', 'http://schema.org/SoldOut']) {
    assert.equal(read({ '@type': 'Product', offers: offer(90, { availability }) }).status, 'soldout', availability);
  }
});

test('currencies that are not euros are never taken for euros', () => {
  const cases = { CAD: 'CAD', try: 'TRY', '120 kr': 'kr', 'Fr. 120': 'CHF', '89.95GBP': 'GBP', '89,95EUR': 'EUR', 'A$ 20': 'USD', 89: null };
  for (const [text, currency] of Object.entries(cases)) assert.equal(parseCurrency(text), currency, text);
});

test('a lowest or member price is not the price', () => {
  const lowest = { '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: 80, priceCurrency: 'EUR' } };
  assert.equal(read(lowest, '42').status, 'ambiguous');
  assert.equal(read(lowest).status, 'ok');
  const member = { price: 80, validForMemberTier: { '@type': 'MemberProgramTier' } };
  assert.equal(read({ '@type': 'Product', offers: { '@type': 'Offer', priceSpecification: member } }).status, 'none');
});

test('holes in the data', () => {
  assert.partialDeepStrictEqual(read({ '@type': 'Product', hasVariant: [null], offers: [null, offer(50)] }), { status: 'ok', price: 50 });
});

test('variants named size / colour', () => {
  assert.equal(sizeFromName('X Ultra - 42 2/3 / Black'), '42 2/3');
  assert.equal(sizeFromName('Black / 42'), '42');
  const variant = (name, availability) => ({ '@type': 'Product', name, offers: offer(90, { availability }) });
  assert.equal(read({ '@type': 'ProductGroup', hasVariant: [variant('S - 42 / Black', 'OutOfStock'), variant('S - 43 / Black', 'InStock')] }, '42').status, 'soldout');
});

test('data that says little is not taken for more', () => {
  const page = [{ '@type': 'Product', name: 'Own shoe' }, { '@type': 'Product', name: 'Other', offers: offer(55) }];
  assert.equal(choose(jsonLdOffers([JSON.stringify(page)], URL_, 'Own shoe'), [], URL_).status, 'ambiguous');
  // One variant with its size, and a link to another.
  assert.equal(read({ '@type': 'ProductGroup', hasVariant: [{ '@type': 'Product', size: '41', offers: offer(90) }, { url: '/x' }] }, '42').status, 'ok');
});

test('tracking parameters do not hide the exact variant', () => {
  const variant = (color, price, id) => ({ '@type': 'Product', color, offers: offer(price, { url: `/x?variant=${id}` }) });
  const page = { '@type': 'ProductGroup', hasVariant: [variant('Black', 110, 1), variant('Blue', 70, 2)] };
  const url = 'https://shop.be/x?utm_source=a&variant=1';
  assert.equal(choose(jsonLdOffers([JSON.stringify(page)], url), [], url).price, 110);
});

test('42.5 counts as 42 2/3 where a shop has no thirds', () => {
  const page = (...sizes) => ({ '@type': 'ProductGroup', hasVariant: sizes.map((size) => ({ '@type': 'Product', size, offers: offer(90) })) });
  assert.equal(read(page('41', '42.5'), '42 2/3').status, 'ok');
  assert.equal(read(page('41 1/3', '42.5'), '42 2/3').status, 'soldout');
});

test('a colour in the variant name counts as a colour', () => {
  const variant = (name, stock, id) => ({ '@type': 'Product', name, offers: offer(90, { availability: stock, url: `/x?variant=${id}` }) });
  const page = [variant('X - 42 / Black', 'OutOfStock', 1), variant('X - 42 / Blue', 'InStock', 2)];
  const url = 'https://shop.be/x?variant=1';
  assert.equal(choose(jsonLdOffers([JSON.stringify({ '@type': 'ProductGroup', hasVariant: page })], url), ['42'], url).status, 'soldout');
});

test('two sizes in a name are not one size', () => {
  for (const name of ['Pant - 32 / 34', 'Sock - 42-44']) assert.equal(sizeFromName(name), null, name);
  assert.equal(sizeFromName('X Ultra 360-42'), '42');
  assert.equal(read({ '@type': 'Product', offers: offer(90, { availability: 'Not in stock' }) }).status, 'soldout');
  assert.equal(read({ '@type': 'ProductGroup', hasVariant: ['42', '43.5'].map((size) => ({ '@type': 'Product', size, offers: offer(90) })) }, '43 1/3').status, 'ok');
});

test('data without a price does not hide the shop\'s own', () => {
  const page = [{ '@type': 'Product', name: 'X', url: URL_, aggregateRating: {} }, { '@type': 'Product', name: 'X', offers: offer(70) }];
  assert.partialDeepStrictEqual(read(page), { status: 'ok', price: 70 });
  // Another product's price is not this one's.
  page[1].name = 'Y';
  assert.equal(read(page).status, 'ambiguous');
});

test('impossible prices are no prices', () => {
  for (const price of [1e999, 'Infinity', '9'.repeat(400), -5, 0]) assert.equal(read({ '@type': 'Product', offers: offer(price) }).status, 'none', String(price).slice(0, 10));
});

test('a model name that ends in a number keeps its size', () => {
  assert.equal(sizeFromName('Nike Pegasus 41 - 42'), '42');
  assert.equal(sizeFromName('Kayano 31 / 42'), '42');
  assert.equal(normalizeSize('42-43 EU'), null);
  assert.equal(normalizeSize('EU 42 - 43'), null);
});

test('another variant does not stand in for the sold-out one of the address', () => {
  const variant = (size, price, stock, id) => ({ '@type': 'Product', size, offers: offer(price, { availability: stock, url: `/x?v=${id}` }) });
  const page = (second) => [JSON.stringify({ '@type': 'ProductGroup', hasVariant: [variant('42', 90, 'OutOfStock', 1), second] })];
  const url = 'https://shop.be/x?v=1';
  assert.equal(choose(jsonLdOffers(page(variant('42', 70, 'InStock', 2)), url), ['42'], url).status, 'soldout');
  assert.equal(choose(jsonLdOffers(page(variant('42 2/3', 90, 'InStock', 2)), url), ['42', '42 2/3'], url).status, 'ok');
});

test('a product per colour: the address tells which', () => {
  const page = [['Black', 90, 1], ['Blue', 80, 2]].map(([color, price, id]) => ({ '@type': 'Product', name: `Shoe ${color}`, url: `/x?c=${id}`, offers: offer(price) }));
  const url = 'https://shop.be/x?c=1';
  assert.equal(choose(jsonLdOffers([JSON.stringify(page)], url, 'Shoe'), [], url).price, 90);
});

test('colours and other differences in variant names', () => {
  const page = (...rows) => [JSON.stringify({ '@type': 'ProductGroup', hasVariant: rows.map(([name, price], i) => ({ '@type': 'Product', name, offers: offer(price, { url: `/x?variant=${i + 1}` }) })) })];
  const at = (query, sizes, ...rows) => choose(jsonLdOffers(page(...rows), `https://shop.be/x${query}`), sizes, `https://shop.be/x${query}`);
  // The address is Black in another size: the price of Black counts.
  assert.equal(at('?variant=1', ['42'], ['X - Black / 41', 110], ['X - Black / 42', 110], ['X - Blue / 42', 90]).price, 110);
  // One colour at two prices is not a matter of colour.
  assert.equal(at('', [], ['X - 42 / Black', 110], ['X - 47 / Black', 90]).status, 'ambiguous');
  assert.equal(at('', ['42'], ['X - 42 / Black / Wide', 120], ['X - 42 / Black / Regular', 110]).status, 'ambiguous');
  assert.equal(at('', ['42'], ['X - 42 / Black', 120], ['X - 42 / Blue', 110]).price, 110);
});
