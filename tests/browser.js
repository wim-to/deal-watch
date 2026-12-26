// The whole extension in a real Chromium, against a stand-in for Notion and a few shops on this
// machine. Needs Playwright and openssl; not part of `npm test`. Pass a folder to keep screenshots.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'deal-watch-'));
const shots = process.argv[2];

// --- Shops ---
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const simple = (price, stock = 'InStock') => ld({ '@type': 'Product', offers: { price, priceCurrency: 'EUR', availability: stock } });
const buttons = (sizes) => `<h1>X Ultra</h1><div>${sizes.map(([size, name = '']) => `<button><span class="${name}">${size}</span></button>`).join('')}</div>`;
const shoe = (sizes) => ld({ '@type': 'ProductGroup', hasVariant: sizes.map(([size, price, stock]) => ({ '@type': 'Product', size, offers: { price, priceCurrency: 'EUR', availability: stock } })) });
const SHOPS = {
  'simple.test': () => simple('59.95'),
  'drop.test': () => simple(80),
  'size.test': () => shoe([['41', 90, 'InStock'], ['42', 110, 'OutOfStock'], ['42 2/3', 105, 'InStock']]),
  // Sizes as shops show them, next to a price for the whole shoe.
  'size-struck.test': () => simple(70) + buttons([['EU 41'], ['EU 42', 'a:line-through'], ['EU 42.5', 'a:line-through'], ['EU 47']]),
  'size-free.test': () => simple(70) + buttons([['41', 'is-disabled'], ['42 2/3', 'disabled:opacity-50'], ['43 1/3']]),
  'size-listed.test': () => simple(70) + buttons([['41 1/3'], ['42'], ['43 1/3']]),
  'size-absent.test': () => simple(70) + '<select name="size"><option>Kies</option><option>UK 9 - EU 43 1/3</option><option>UK 10 - EU 44 2/3</option></select>',
  // The whole list waits for a colour; that says nothing about stock.
  'size-waiting.test': () => simple(70) + '<select name="size"><option disabled>41</option><option disabled>42</option><option disabled>43</option></select>',
  'size-uk.test': () => shoe([['UK 8', 90, 'OutOfStock'], ['UK 8,5', 95, 'InStock'], ['UK 9', 80, 'InStock']]) + '<table><tr><th>US</th><td>8,5</td><td>9</td></tr><tr><th>UK</th><td>8</td><td>8,5</td></tr><tr><th>EU</th><td>42</td><td>42 2/3</td></tr></table>',
  'size-magento.test': () => simple(70) + `<script type="text/x-magento-init">${JSON.stringify({ '[data-role=swatch-options]': { 'Magento_Swatches/js/swatch-renderer': { jsonConfig: { attributes: { 200: { id: '200', code: 'maat', options: [{ id: '1', label: 'UK 8 - EU 42', products: [] }, { id: '2', label: 'UK 9 - EU 43 1/3', products: ['5'] }] } } } } } })}</script>`,
  'size-woo.test': () => simple(70) + `<form class="variations_form" data-product_variations='${JSON.stringify([['42-2-3', true], ['43', false]].map(([size, stock]) => ({ attributes: { attribute_pa_size: size }, is_in_stock: stock })))}'></form>`,
  // Only there once the shop's script has run, and other products first.
  'size-script.test': () => simple(70) + `<div id="p"></div><script>setTimeout(() => { p.innerHTML = '<ul class="maten"><li><button>41</button></li><li><button>42</button></li><li><button disabled>43</button></li></ul>' }, 800)</script>`,
  'size-far.test': () => simple(95) + '<div>Größenauswahl <a href="#" data-size="11.5">11.5</a></div>',
  'size-near.test': () => simple(95) + '<div>Größenauswahl <a href="#" data-size="8.5">8.5</a> <a href="#" data-size="11.5">11.5</a></div>',
  'size-presta.test': () => simple(70) + '<ul id="group_8"><li class="out-stock"><label><input type="radio"><span>41</span></label></li><li><label><input type="radio"><span>42</span></label></li><li class="out-stock"><label><input type="radio"><span>43</span></label></li></ul>',
  'size-said.test': () => simple(70) + ['41', '42', '43'].map((size) => `<a href="#${size}"><b>EUR ${size}</b><i hidden>in stock</i></a>`).join(''),
  'size-graphql.test': () => simple(70) + `<script>push("${JSON.stringify({ configurableOptions: [{ values: ['40 2/3', '43 1/3', '46'].map((storeLabel) => ({ id: 'x', storeLabel, swatchData: null })), attributeCode: 'shoe_size_eu_axis' }] }).replaceAll('"', '\\"')}")</script>`,
  'size-buyable.test': () => simple(70) + `<script>data = JSON.parse('${JSON.stringify([['42', false], ['42 ⅔', true]].map(([Size, isBuyable]) => ({ isBuyable, stockStatus: 'x', variantSpecifications: { Size } })))}')</script>`,
  'size-ids.test': () => simple(70) + '<button data-id="7" data-content="42">42</button><button data-id="8" data-content="43">43</button><script>data = {"x":[{"id":1,"purchasable":true,"values":{"74":7,"98":1}},{"id":2,"purchasable":false,"values":{"74":8,"98":1}}]}</script>',
  // Chrome's own style tells more than the page as text.
  'size-styled.test': () => simple(70) + `<style>.x1 { text-decoration: line-through }</style>${buttons([['41'], ['42', 'x1'], ['43']])}`,
  'size-none.test': () => simple(70) + '<table><tr><td>41</td></tr><tr><td>42</td></tr><tr><td>43</td></tr></table>',
  'soldout.test': () => simple(80, 'OutOfStock'),
  'selector.test': () => '<s class="old">€ 120,00</s> <b class="now">€ 99,95</b>',
  'unknown.test': () => '<s>€ 120,00</s> <b>€ 99,95</b>',
  'script.test': () => `<div id="p"></div><script>setTimeout(() => { p.innerHTML = '<b class="now">49,99 €</b>' }, 800)</script>`,
  'wall.test': (req) => (/navigate/.test(req.headers['sec-fetch-mode']) ? simple(70) : { code: 403, body: 'no' }),
  'captcha.test': () => ({ code: 403, body: '<title>Just a moment...</title>' }),
  'gone.test': () => ({ code: 404, body: 'gone' }),
  'pounds.test': () => ld({ '@type': 'Product', offers: { price: 85, priceCurrency: 'GBP' } }),
  'misread.test': () => simple(5.99),
  // The standard themes of common platforms, without any structured data.
  'woo.test': () => '<div class="summary entry-summary"><p class="price"><del><span class="woocommerce-Price-amount amount">€120,00</span></del> <ins><span class="woocommerce-Price-amount amount"><bdi>89,95&nbsp;€</bdi></span></ins> <small class="woocommerce-price-suffix"><span class="woocommerce-Price-amount amount">€74,34</span> excl.</small></p></div><ul class="products"><li><span class="price"><span class="woocommerce-Price-amount amount">€10,00</span></span></li></ul>',
  'woo-range.test': () => '<div class="summary entry-summary"><p class="price"><span class="woocommerce-Price-amount amount">€80,00</span> – <span class="woocommerce-Price-amount amount">€95,00</span></p></div>',
  'woo-out.test': () => '<div class="summary entry-summary"><p class="price"><span class="woocommerce-Price-amount amount">€80,00</span></p><p class="stock out-of-stock">Uitverkocht</p></div>',
  'magento.test': () => '<div class="product-info-main"><div class="price-box"><span class="special-price"><span class="price-container"><span class="price-label">Special Price</span><span data-price-amount="104.9500" data-price-type="finalPrice"><span class="price">104,95 €</span></span></span></span><span class="old-price"><span data-price-amount="150" data-price-type="oldPrice">150,00 €</span></span></div></div>',
  'magento-from.test': () => '<div class="product-info-main"><div class="price-box"><span class="normal-price"><span class="price-label">Vanaf</span><span data-price-amount="99" data-price-type="finalPrice">99,00 €</span></span></div></div>',
  'magento-pounds.test': () => '<div class="product-info-main"><div class="price-box"><span data-price-amount="99" data-price-type="finalPrice">£99.00</span></div></div>',
  // Magento's own theme also gives a price as microdata, without the stock.
  'luma-out.test': () => '<div itemscope itemtype="https://schema.org/Product"><h1>X</h1><div class="product-info-main"><div class="stock unavailable">Niet op voorraad</div><div class="price-box" itemprop="offers" itemscope itemtype="https://schema.org/Offer"><span class="normal-price"><span data-price-type="finalPrice" data-price-amount="89.95">€ 89,95</span></span><meta itemprop="price" content="89.95"><meta itemprop="priceCurrency" content="EUR"></div></div></div>',
  'luma-from.test': () => '<div itemscope itemtype="https://schema.org/Product"><h1>X</h1><div class="product-info-main"><div class="price-box" itemprop="offers" itemscope itemtype="https://schema.org/Offer"><span class="normal-price"><span class="price-label">Vanaf</span><span data-price-type="finalPrice" data-price-amount="89.95">€ 89,95</span></span><meta itemprop="price" content="89.95"><meta itemprop="priceCurrency" content="EUR"></div></div></div>',
  'presta.test': () => '<div class="product-prices"><span class="regular-price">120,00 €</span><div class="current-price"><span class="current-price-value" content="96">96,00 €</span></div></div>',
  'presta-out.test': () => '<div class="product-prices"><span class="current-price-value" content="96">96,00 €</span></div><div id="product-availability"><div class="alert alert-danger">Niet op voorraad</div></div>',
  'shopify.test': () => '<div class="product__info-container"><div class="price price--on-sale"><div class="price__regular"><span class="price-item price-item--regular">€85,00</span></div><div class="price__sale"><s class="price-item price-item--regular">€110,00</s><span class="price-item price-item--sale">€85,00 EUR</span></div></div></div>',
  'shopify-from.test': () => '<div class="product__info-container"><div class="price"><div class="price__regular"><span class="price-item price-item--regular">Vanaf €85,00</span></div></div></div>',
  'amazon.test': () => '<div id="corePriceDisplay_desktop_feature_div"><span class="a-price priceToPay"><span class="a-offscreen"> </span><span aria-hidden="true"><span class="a-price-whole">104<span class="a-price-decimal">,</span></span><span class="a-price-fraction">95</span><span class="a-price-symbol">€</span></span></span><span class="a-price a-text-price"><span class="a-offscreen">149,95 €</span></span></div>',
  'amazon.apex.test': () => '<div id="apex_offerDisplay_desktop"><span class="a-price"><span class="a-offscreen">€104.95</span><span aria-hidden="true">€104.95</span></span></div>',
  'amazon.mobile.test': () => '<div id="corePriceDisplay_mobile_feature_div"><span class="a-price priceToPay"><span class="a-offscreen">€104.95</span><span aria-hidden="true">€104.95</span></span><span class="a-price a-text-price"><span class="a-offscreen">€150.00</span></span></div>',
  'amazon.from.test': () => '<div id="dynamic-aod"><span class="a-price"><span class="a-offscreen">€128.23</span></span></div>',
  'amazon.options.test': () => '<div id="corePrice_feature_div"></div><div id="unqualifiedBuyBox"><span id="buybox-see-all-buying-choices"><a href="/gp/offer-listing/B0">See All Buying Options</a></span></div>',
  'amazon.out.test': () => '<div id="outOfStock"><span class="a-color-price">Currently unavailable.</span></div>',
  'amazon.both.test': () => '<div id="corePrice_feature_div"><span class="a-price"><span class="a-offscreen">€89.95</span></span></div><span id="buybox-see-all-buying-choices"><a href="/gp/offer-listing/B0">See All Buying Options</a></span>',
  'amazon.range.test': () => '<div id="corePrice_feature_div"><span class="a-price-range"><span class="a-price"><span class="a-offscreen">95,00 €</span></span> - <span class="a-price"><span class="a-offscreen">150,00 €</span></span></span></div>',
  'ski.test': () => '<div class="pdp-price"><span class="pdp-price-now">€ 52</span><del>€ 65</del></div><form class="pdp-form"><input type="radio" class="pdp-size-input"></form><span class="pdp-card-price">€ 10</span>',
  'ski-out.test': () => '<div class="pdp-price"><span class="pdp-price-now">€ 52</span></div><form class="pdp-form"><input type="radio" class="pdp-size-input" disabled></form>',
  // Data with a hole in it, other products before the own one, and cents in their own element.
  'null.test': () => ld({ '@type': 'ProductGroup', hasVariant: [null, { '@type': 'Product', offers: { price: 90, priceCurrency: 'EUR' } }] }),
  'carousel.test': () => '<div itemscope itemtype="https://schema.org/Product"><span itemprop="price" content="65"></span></div><div itemscope itemtype="https://schema.org/Product"><h1>X Ultra</h1><div itemprop="offers" itemscope itemtype="https://schema.org/Offer"><meta itemprop="price" content="95"><link itemprop="availability" href="https://schema.org/InStock"></div></div>',
  'cents.test': () => '<div class="now">€ 99<sup>95</sup></div>',
  // A heading of very many tiny elements.
  'nodes.test': () => `<h1>${'1<b></b>'.repeat(150000)}</h1>${simple(75)}`,
  // Data made to be slow: every offer looks at every property.
  'heavy.test': () => ld({ '@type': 'Product', additionalProperty: Array(20000).fill({ name: 'size', value: 'x' }), offers: Array(20000).fill({ price: 1 }) }),
  'infinite.test': () => ld({ '@type': 'Product', offers: { price: '9'.repeat(400), priceCurrency: 'EUR' } }),
  'pounds.test': () => '<div itemscope itemtype="https://schema.org/Product"><h1>X</h1><div itemprop="offers" itemscope itemtype="https://schema.org/AggregateOffer"><meta itemprop="priceCurrency" content="GBP"><div itemprop="offers" itemscope itemtype="https://schema.org/Offer"><meta itemprop="price" content="85"></div></div></div>',
  'human.test': () => ({ body: '<!DOCTYPE html><title>Robot or human?</title>' }),
  'indent.test': () => `<div class="now">${`<i>\n${' '.repeat(80)}</i>`.repeat(20)}€ 89,95</div>`,
  'oldnew.test': () => '<div class="now"><del>120</del><ins>95</ins></div>',
  'emptygone.test': () => ({ code: 404, body: '' }),
  'robot.test': () => ({ body: '<!DOCTYPE html><title>Robotstofzuiger X1</title><div class="summary entry-summary"><p class="price"><span class="woocommerce-Price-amount amount">€80,00</span></p></div>' }),
  'elsewhere.test': () => ({ code: 302, headers: { Location: 'https://www.simple.test/p/1' }, body: '' }),
  // A download is anonymous.
  'cookie.test': (req) => simple(req.headers.cookie ? 50 : 60),
  // Opened in a tab, this would be downloaded.
  'file.test': () => ({ type: 'application/zip', body: 'PK' }),
  // An image that never arrives, and a price written by a script.
  'slow.test': () => '<div class="now"></div><img src="/hang"><script>setTimeout(() => (document.querySelector(".now").textContent = "€ 88,00"), 300)</script>',
  // A page that never ends.
  'stuck.test': () => ({ body: '<!DOCTYPE html><title>Product</title><p>Loading', open: true }),
  'shopware.test': () => '<div class="product-detail-buy"><p class="product-detail-price with-list-price">92,50 €*</p><span class="product-detail-list-price-wrapper"><span class="list-price-price">130,00 €</span></span></div>',
};

// PART=1/2 and PART=2/2 each take half of the shops, to run side by side. The checks below need these in both.
const [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number);
const always = ['simple.test', 'drop.test', 'wall.test', 'script.test', 'unknown.test', 'size-none.test'];
Object.keys(SHOPS).filter((host) => !always.includes(host)).forEach((host, i) => {
  if (i % parts !== part - 1) delete SHOPS[host];
});
const mine = (expected) => Object.fromEntries(Object.entries(expected).filter(([host]) => SHOPS[host]));

// --- Notion ---
const text = (s) => [{ plain_text: s }];
const offers = Object.keys(SHOPS).map((host) => ({
  id: host,
  properties: {
    Aanbieding: { title: text(`Salomon X Ultra 360 GTX, ${host}`) },
    Product: { relation: [{ id: /^size/.test(host) ? 'shoe' : 'bag' }] },
    Link: { url: `https://www.${host}/p/1` },
    Prijs: { number: 100 },
    Artikelprijs: { number: host === 'drop.test' ? 100 : null },
    'Vorige artikelprijs': {}, 'Prijs gewijzigd op': {}, 'Laatst gecontroleerd': { date: null },
    Controle: { select: null }, Controledetail: {},
  },
}));
const product = (id, sizes) => ({ id, properties: { Maten: { rich_text: text(sizes) } } });
const shop = (host, price) => ({ id: host, properties: { Domein: { title: text(host) }, Prijsselector: { rich_text: text(price) }, 'Uitverkocht-selector': { rich_text: [] } } });
const tables = {
  offers: ['Aanbiedingen', offers],
  products: ['Producten', [product('shoe', '42, 42 2/3'), product('bag', '')]],
  shops: ['Shops', [shop('selector.test', '.now'), shop('slow.test', '.now'), shop('indent.test', '.now'), shop('oldnew.test', '.now'), shop('cents.test', '.now'), shop('script.test', '.now')]],
};
const saved = {};
const retried = new Set();
const detail = (id) => saved[id]?.Controledetail.rich_text[0]?.text.content ?? '';
const readAgain = (id) => saved[id]?.Controle.select.name === 'Selector nodig' || /Maat (niet gecontroleerd|staat in de lijst)/.test(detail(id));
let busy = 1; // Notion is busy once, at the first save.
let refuse = null;

function notion(req, body) {
  if (req.headers.authorization !== 'Bearer good') return { code: 401, body: JSON.stringify({ message: 'API token is invalid.' }) };
  const json = (data) => ({ type: 'application/json', body: JSON.stringify(data) });
  if (req.url === '/v1/search') {
    return json({ results: Object.entries(tables).map(([id, [title, rows]]) => ({ id, title: text(title), url: 'https://www.notion.so/x', properties: rows[0].properties })), has_more: false });
  }
  const table = req.url.match(/^\/v1\/data_sources\/(\w+)\/query$/)?.[1];
  if (table) {
    const due = JSON.stringify(body.filter ?? '').includes('is_empty":true');
    const retry = JSON.stringify(body.filter ?? '').includes('"equals":"Selector nodig"');
    const updated = body.filter?.and?.at(-1).date?.before;
    const stuck = () => current.filter(({ id }) => readAgain(id) && saved[id]['Laatst gecontroleerd'].date.start < updated);
    const recent = JSON.stringify(body.filter ?? '').includes('"before"');
    const current = offers.map((offer) => ({ ...offer, properties: { ...offer.properties, ...saved[offer.id], Controledetail: { rich_text: text(detail(offer.id)) } } }));
    const rows = table !== 'offers' ? tables[table][1] : due ? offers.filter((offer) => !saved[offer.id]) : retry ? stuck() : recent ? [] : current;
    return json({ results: rows, has_more: false });
  }
  const id = req.url.match(/^\/v1\/pages\/(.+)$/)?.[1];
  assert.equal(req.method, 'PATCH');
  if (refuse === id) return { code: 400, body: JSON.stringify({ message: 'Nee.' }) };
  if (busy > 0 && busy--) return { code: 429, body: '{}' };
  if (saved[id]) {
    assert.ok(readAgain(id), `${id} written twice`);
    retried.add(id);
  }
  saved[id] = body.properties;
  return json({});
}

execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=test', '-keyout', `${work}/key.pem`, '-out', `${work}/cert.pem`], { stdio: 'ignore' });
const server = https.createServer({ key: fs.readFileSync(`${work}/key.pem`), cert: fs.readFileSync(`${work}/cert.pem`) }, async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const host = req.headers.host.replace(/^www\./, '');
  const answer = host === 'api.notion.com' ? notion(req, raw && JSON.parse(raw)) : req.url === '/p/1' && SHOPS[host]?.(req);
  if (req.url === '/hang') return;
  const { code = 200, open, headers, type = 'text/html; charset=utf-8', body } = typeof answer === 'string' ? { body: `<!DOCTYPE html><title>Product</title>${answer}` } : answer || { code: 404, body: '' };
  res.writeHead(code, { 'Content-Type': type, ...headers });
  if (open) res.write(body);
  else res.end(body);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const context = await chromium.launchPersistentContext(`${work}/profile`, {
  channel: 'chromium',
  locale: 'en-US',
  deviceScaleFactor: 2,
  viewport: { width: 360, height: 600 },
  args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`, `--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`, '--ignore-certificate-errors', '--no-proxy-server'],
});
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await context.addCookies([{ name: 'session', value: '1', url: 'https://www.cookie.test/' }]);
  page.on('pageerror', (error) => { throw error; });
  const shoot = async (name) => {
    if (!shots) return;
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({ path: path.join(shots, `${name}-${colorScheme}.png`), fullPage: true });
    }
  };
  await page.goto(`chrome-extension://${new URL(worker.url()).host}/popup/popup.html`);
  await page.waitForSelector('#setup:not([hidden])');
  await shoot('setup');

  await page.fill('#token', 'bad');
  await page.click('#connect');
  await page.waitForSelector('#error:not([hidden])');
  await shoot('bad-token');

  await page.fill('#token', 'good');
  await page.click('#connect');
  await page.waitForSelector('#main:not([hidden])');
  await shoot('empty');

  await worker.evaluate(() => {
    globalThis.seen = [];
    globalThis.groups = 0;
    chrome.tabGroups.onCreated.addListener(() => groups++);
    chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
      if (change.status !== 'loading' || !tab.url?.includes('.test')) return;
      const group = tab.groupId === -1 ? null : await chrome.tabGroups.get(tab.groupId);
      seen.push([tab.url, tab.active, group?.title, group?.collapsed]);
    });
  });
  // One click works through the whole list.
  await page.click('#check');
  await page.waitForFunction(() => document.querySelectorAll('#history li').length > 0);
  // It goes on without the popup, and a reopened popup says so.
  await page.goto('about:blank');
  const before = Object.keys(saved).length;
  for (let i = 0; i < 400 && Object.keys(saved).length < before + 8; i++) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(Object.keys(saved).length >= before + 8, 'checking stopped with the popup');
  await page.goto(`chrome-extension://${new URL(worker.url()).host}/popup/popup.html`);
  await page.waitForSelector('#check[disabled]');
  // The counter keeps up with every offer, not with every round.
  const shown = await page.evaluate(() => chrome.storage.local.get(['left', 'history']));
  if (shown.history.length < 30) assert.equal(shown.left.count, offers.length - shown.history.length);
  await shoot('checking');
  await page.waitForSelector('#check:not([disabled])', { timeout: 60000 });
  assert.ok(await page.isHidden('#error'), await page.textContent('#error'));
  await shoot('checked');
  assert.match(await page.textContent('#last'), /^Everything is up to date · /);

  const found = Object.fromEntries(Object.entries(saved).map(([id, p]) => [id, [p.Controle.select.name, p.Artikelprijs?.number ?? null]]));
  assert.deepEqual(found, mine({
    'simple.test': ['OK', 59.95],
    'drop.test': ['OK', 80],
    'size.test': ['OK', 105],
    'size-struck.test': ['Uitverkocht', null],
    'size-free.test': ['OK', 70],
    'size-listed.test': ['OK', 70],
    'size-absent.test': ['Uitverkocht', null],
    'size-waiting.test': ['OK', 70],
    'size-uk.test': ['OK', 95],
    'size-magento.test': ['Uitverkocht', null],
    'size-woo.test': ['OK', 70],
    'size-script.test': ['OK', 70],
    'size-none.test': ['OK', 70],
    'size-far.test': ['Uitverkocht', null],
    'size-near.test': ['OK', 95],
    'size-presta.test': ['OK', 70],
    'size-said.test': ['OK', 70],
    'size-graphql.test': ['Uitverkocht', null],
    'size-buyable.test': ['OK', 70],
    'size-ids.test': ['OK', 70],
    'size-styled.test': ['Uitverkocht', null],
    'soldout.test': ['Uitverkocht', null],
    'selector.test': ['OK', 99.95],
    'unknown.test': ['Selector nodig', null],
    'script.test': ['Te controleren', null], // 49,99 is under half of the known 100
    'wall.test': ['OK', 70],
    'captcha.test': ['Geblokkeerd', null],
    'gone.test': ['Pagina weg', null],
    'pounds.test': ['Te controleren', null],
    'misread.test': ['Te controleren', null],
    'woo.test': ['OK', 89.95],
    'woo-range.test': ['Selector nodig', null],
    'woo-out.test': ['Uitverkocht', null],
    'magento.test': ['OK', 104.95],
    'magento-from.test': ['Selector nodig', null],
    'magento-pounds.test': ['Te controleren', null],
    'luma-out.test': ['Uitverkocht', null],
    'luma-from.test': ['Selector nodig', null],
    'presta.test': ['OK', 96],
    'presta-out.test': ['Uitverkocht', null],
    'shopify.test': ['OK', 85],
    'shopify-from.test': ['Selector nodig', null],
    'amazon.test': ['OK', 104.95],
    'amazon.apex.test': ['OK', 104.95],
    'amazon.mobile.test': ['OK', 104.95],
    'amazon.from.test': ['Uitverkocht', null],
    'amazon.options.test': ['Uitverkocht', null],
    'amazon.out.test': ['Uitverkocht', null],
    'amazon.both.test': ['OK', 89.95],
    'amazon.range.test': ['Selector nodig', null],
    'ski.test': ['OK', 52],
    'ski-out.test': ['Selector nodig', null],
    'null.test': ['OK', 90],
    'carousel.test': ['OK', 95],
    'cents.test': ['OK', 99.95],
    'nodes.test': ['OK', 75],
    'heavy.test': ['Selector nodig', null],
    'infinite.test': ['Selector nodig', null],
    'pounds.test': ['Te controleren', null],
    'human.test': ['Geblokkeerd', null],
    'indent.test': ['OK', 89.95],
    'oldnew.test': ['Selector nodig', null],
    'emptygone.test': ['Pagina weg', null],
    'robot.test': ['OK', 80],
    'elsewhere.test': ['Te controleren', null],
    'cookie.test': ['OK', 60],
    'file.test': ['Te controleren', null],
    'slow.test': ['OK', 88],
    'stuck.test': ['Te controleren', null],
    'shopware.test': ['OK', 92.5],
  }), JSON.stringify(Object.keys(found).map((id) => [id, detail(id)])));
  const { history } = await worker.evaluate(() => chrome.storage.local.get('history'));
  assert.equal(new Set(history.map((entry) => entry.url)).size, Math.min(offers.length, 30), 'checks lost from the history');
  assert.equal(saved['drop.test']['Vorige artikelprijs'].number, 100);
  assert.match(saved['script.test'].Controledetail.rich_text[0].text.content, /49,99/);
  // After an update, only the offers without a selector are read again, once.
  await worker.evaluate(() => chrome.storage.local.set({ updatedAt: Date.now() }));
  await worker.evaluate(() => chrome.storage.session.remove('visits'));
  await page.click('#check');
  // The offers that are read again are counted too.
  const again = Object.keys(found).filter(readAgain).length;
  await page.waitForFunction((n) => document.getElementById('last').textContent.startsWith(`${n} left`), again);
  await page.waitForSelector('#check:not([disabled])', { timeout: 60000 });
  assert.deepEqual([...retried].sort(), Object.keys(found).filter(readAgain).sort());
  assert.match(await page.textContent('#last'), /^Everything is up to date · /);

  const { seen, groups } = await worker.evaluate(() => ({ seen: globalThis.seen, groups: globalThis.groups }));
  assert.ok(seen.length && seen.every(([, active, title, collapsed]) => !active && title === 'Deal Watch' && collapsed), JSON.stringify(seen));
  console.log(`${seen.length} pages were read in a collapsed group; the group was made ${groups} times.`);
  assert.equal(context.pages().filter((p) => p.url().includes('.test')).length, 0, 'a shop tab stayed open');

  // A refused row and a tab closed by the user don't keep the others waiting.
  refuse = 'simple.test';
  for (const id of ['simple.test', 'wall.test', 'drop.test']) delete saved[id];
  await worker.evaluate(async () => {
    await chrome.storage.session.remove('visits');
    chrome.tabs.onUpdated.addListener((id, change, tab) => tab.url?.includes('wall.test') && chrome.tabs.remove(id).catch(() => {}));
  });
  await page.click('#check');
  await page.waitForSelector('#check:not([disabled])', { timeout: 30000 });
  assert.equal(saved['drop.test'].Controle.select.name, 'OK');
  assert.ok(!saved['simple.test'] && !saved['wall.test']);
  assert.match(await page.textContent('#last'), /^2 left/);

  const sized = Object.fromEntries(Object.keys(saved).filter((id) => /^size-/.test(id) && saved[id].Controle.select.name === 'OK').map((id) => [id, detail(id)]));
  assert.deepEqual(sized, mine({
    'size-free.test': '',
    'size-listed.test': 'Maat staat in de lijst, voorraad per maat niet vermeld.',
    'size-waiting.test': 'Maat staat in de lijst, voorraad per maat niet vermeld.',
    'size-uk.test': '',
    'size-woo.test': '',
    'size-script.test': '',
    'size-none.test': 'Maat niet gecontroleerd.',
    'size-near.test': 'Maat niet gecontroleerd.',
    'size-presta.test': '',
    'size-said.test': '',
    'size-buyable.test': '',
    'size-ids.test': '',
  }));

  // Chrome never answers when a tab is closed; the rest goes on.
  for (const id of ['wall.test', 'simple.test', 'drop.test']) delete saved[id];
  refuse = '';
  await worker.evaluate(async () => {
    await chrome.storage.session.remove(['visits', 'skips']);
    chrome.tabs.remove = () => new Promise(() => {});
  });
  await page.click('#check');
  await page.waitForSelector('#check:not([disabled])', { timeout: 50000 });
  assert.equal(saved['simple.test'].Controle.select.name, 'OK');

  // Checked just now, so due again only once the interval is over.
  await page.selectOption('#every', '6');
  await page.waitForFunction(() => chrome.storage.local.get().then(({ every, left }) => every === 6 && !left));
  await shoot('interval');

  await page.click('#sign-out');
  await page.waitForSelector('#setup:not([hidden])');
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get()), { problem: null });
  assert.deepEqual(await worker.evaluate(() => chrome.alarms.getAll()), []);
  console.log(`All ${offers.length} offers came back as expected.`);
} finally {
  await context.close();
  server.close();
  server.closeAllConnections();
  fs.rmSync(work, { recursive: true, force: true });
}
