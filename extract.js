// Reads the price of a product page. A classic script without chrome.* calls, because it runs in
// three places: the offscreen page (downloaded HTML), a shop's tab (injected) and the tests.
//
// It never guesses. When the page names several prices and nothing says which one is right, the
// answer is "ambiguous" and the shop needs a price selector.
(() => {
  const distinct = (values) => [...new Set(values)];

  // --- Prices ---------------------------------------------------------------

  // Thousands groups first ("1.299,95", "1 299"), then a plain number with optional decimals.
  const NUMBER = /\d{1,3}(?:[ .,'’]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)/g;

  function toNumber(token) {
    const decimals = token.match(/[.,](\d{1,2})$/);
    const whole = decimals ? token.slice(0, -decimals[0].length) : token;
    return Number(whole.replace(/\D/g, '') + (decimals ? '.' + decimals[1] : ''));
  }

  /** The one price in a text, or null when there is none or more than one. */
  function parsePrice(text) {
    const clean = String(text ?? '')
      .replace(/[\s\u00a0\u202f]+/g, ' ')
      .replace(/[-–−]?\s?\d+(?:[.,]\d+)?\s?%/g, ' ')
      .trim();
    // Euros and cents in separate elements: "49 99".
    const split = clean.match(/^\D*(\d+) (\d{2})\D*$/);
    if (split) return Number(`${split[1]}.${split[2]}`);
    const prices = distinct((clean.match(NUMBER) || []).map(toNumber).filter((n) => n > 0));
    return prices.length === 1 ? prices[0] : null;
  }

  /** A price in structured data: a number, or a string with a decimal point. */
  function structuredPrice(value) {
    if (typeof value === 'number') return value > 0 ? value : null;
    const text = String(value ?? '').trim();
    if (/^\d+(\.\d+)?$/.test(text)) return Number(text) || null;
    return parsePrice(text);
  }

  function parseCurrency(text) {
    const s = String(text ?? '');
    if (/€|\bEUR\b/i.test(s)) return 'EUR';
    if (/£|\bGBP\b/i.test(s)) return 'GBP';
    if (/\$|\bUSD\b/i.test(s)) return 'USD';
    if (/zł|\bPLN\b/i.test(s)) return 'PLN';
    if (/Kč|\bCZK\b/i.test(s)) return 'CZK';
    if (/\b(CHF|SEK|DKK|NOK|HUF|RON|BGN)\b/i.test(s)) return s.match(/\b(CHF|SEK|DKK|NOK|HUF|RON|BGN)\b/i)[1].toUpperCase();
    return null;
  }

  // --- Sizes ----------------------------------------------------------------

  /** "EU 42⅔", "42.7" and "42 2/3" all become "42 2/3"; null when it isn't an EU shoe size. */
  function normalizeSize(value) {
    let s = String(value ?? '').toLowerCase().replace(/\s*⅔/g, ' 2/3').replace(/\s*⅓/g, ' 1/3').replace(/\s*½/g, '.5');
    const eu = s.match(/\beur?\b[\s:.]*(\d{2}(?:\s\d\/\d|[.,]\d+)?)/);
    if (eu) s = eu[1];
    else if (/\b(uk|us|cm)\b/.test(s)) return null;
    const m = s.trim().match(/^(\d{2})(?:\s(\d)\/(\d)|[.,](\d+))?$/);
    if (!m || Number(m[1]) < 30 || Number(m[1]) > 52) return null;
    const fraction = m[2] ? Number(m[2]) / Number(m[3]) : m[4] ? Number(`0.${m[4]}`) : 0;
    if (fraction < 0.1) return m[1];
    if (fraction < 0.45) return `${m[1]} 1/3`;
    if (fraction < 0.58) return `${m[1]}.5`;
    return `${m[1]} 2/3`;
  }

  const parseSizes = (text) => distinct(String(text ?? '').split(/[,;]\s*(?=\D*\d{2})/).map(normalizeSize).filter(Boolean));

  /** A size at the end of a variant's name: "X Ultra 360 - 42 2/3" or "…, EU 42". */
  function sizeFromName(name) {
    const m = String(name ?? '').match(/(?:[-/,|]|\b(?:eu|eur|maat|size|taille|gr\.?|größe|taglia|talla))\s*(\d{2}(?:\s\d\/\d|\s?[⅓⅔½]|[.,]\d{1,2})?)\s*$/i);
    return m ? normalizeSize(m[1]) : null;
  }

  // --- Structured data ------------------------------------------------------

  const list = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
  const text = (value) => (value && typeof value === 'object' ? value.name ?? value.value ?? value['@value'] : value);
  const isType = (node, pattern) => list(node?.['@type']).some((type) => pattern.test(String(type)));

  function availability(value) {
    const s = String(text(value) ?? value?.['@id'] ?? '');
    if (/OutOfStock|SoldOut|Discontinued|InStoreOnly/i.test(s)) return false;
    if (/InStock|LimitedAvailability|OnlineOnly|PreOrder|PreSale|BackOrder|MadeToOrder/i.test(s)) return true;
    return null;
  }

  function sizeOf(node) {
    for (const size of list(node?.size)) {
      const found = normalizeSize(text(size));
      if (found) return found;
    }
    for (const property of list(node?.additionalProperty)) {
      if (/size|maat|taille|größe|groesse|talla|taglia/i.test(String(property?.name ?? ''))) {
        const found = normalizeSize(text(property.value));
        if (found) return found;
      }
    }
    return sizeFromName(node?.name);
  }

  function offerPrice(offer) {
    const direct = structuredPrice(offer.price);
    if (direct) return { price: direct, currency: offer.priceCurrency };
    const specs = list(offer.priceSpecification).filter(
      (spec) => !/ListPrice|Strikethrough|SRP|RegularPrice/i.test(String(spec?.priceType ?? '')) && structuredPrice(spec?.price),
    );
    const prices = distinct(specs.map((spec) => structuredPrice(spec.price)));
    if (prices.length === 1) return { price: prices[0], currency: specs[0].priceCurrency ?? offer.priceCurrency };
    return { price: null, currency: offer.priceCurrency };
  }

  function offersOf(product, inheritedUrl) {
    const found = [];
    for (const offer of list(product.offers)) {
      const inner = list(offer?.offers);
      if (inner.length) {
        found.push(...offersOf({ ...product, offers: inner }, inheritedUrl));
        continue;
      }
      if (!offer || typeof offer !== 'object') continue;
      const base = {
        size: sizeOf(offer) ?? sizeOf(offer.itemOffered) ?? sizeOf(product),
        url: String(offer.url ?? product.url ?? inheritedUrl ?? '').replace(/&amp;/g, '&') || null,
        color: String(text(list(offer.color ?? product.color)[0]) ?? '').trim() || null,
        available: availability(offer.availability),
      };
      if (isType(offer, /AggregateOffer/)) {
        const low = structuredPrice(offer.lowPrice ?? offer.price);
        const high = structuredPrice(offer.highPrice);
        const range = high ? low !== high : Number(offer.offerCount) > 1;
        found.push({ ...base, price: low, range: Boolean(low && range), currency: offer.priceCurrency ?? null });
      } else {
        const { price, currency } = offerPrice(offer);
        found.push({ ...base, price, range: false, currency: currency ?? null });
      }
    }
    for (const variant of list(product.hasVariant)) found.push(...offersOf(variant, product.url ?? inheritedUrl));
    return found;
  }

  /** Every offer in the page's JSON-LD. Products inside lists ("others also bought") don't count. */
  function jsonLdOffers(blocks, pageUrl) {
    const products = [];
    const visit = (node) => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node || typeof node !== 'object') return;
      if (isType(node, /(Product|ProductGroup|ProductModel|IndividualProduct)$/)) return products.push(node);
      visit(node['@graph']);
      visit(node.mainEntity);
    };
    for (const block of blocks) {
      try {
        visit(JSON.parse(block.replace(/^\s*(?:<!--|\/\*.*?\*\/|<!\[CDATA\[)|(?:-->|\]\]>)\s*;?\s*$/g, '').replace(/[\u0000-\u001f]+/g, ' ')));
      } catch {
        // A shop's broken JSON is the same as none.
      }
    }
    let chosen = products;
    if (products.length > 1 && pageUrl) {
      const own = products.filter((product) => samePage(product.url ?? product['@id'] ?? list(product.offers)[0]?.url, pageUrl, false));
      if (own.length) chosen = own;
    }
    return chosen.flatMap((product) => offersOf(product));
  }

  function samePage(url, pageUrl, withQuery) {
    try {
      const a = new URL(url, pageUrl);
      const b = new URL(pageUrl);
      const path = (u) => u.pathname.replace(/\/$/, '');
      return Boolean(url) && a.hostname === b.hostname && path(a) === path(b) && (!withQuery || a.search.replace(/&$/, '') === b.search.replace(/&$/, ''));
    } catch {
      return false;
    }
  }

  /** The offer to follow: the wanted size, in stock, at one price. */
  function choose(offers, wanted, pageUrl) {
    if (!offers.length) return { status: 'none' };
    let pool = offers;
    let sizeSeen = false;
    if (wanted.length && offers.some((offer) => offer.size)) {
      const matching = offers.filter((offer) => wanted.includes(offer.size));
      const unknown = offers.filter((offer) => !offer.size);
      if (matching.length) {
        pool = matching;
        sizeSeen = true;
      } else if (!unknown.length) {
        return { status: 'soldout', reason: 'size' };
      } else {
        pool = unknown;
      }
    }
    const exact = pool.filter((offer) => samePage(offer.url, pageUrl, true));
    if (exact.length) pool = exact;
    const buyable = pool.filter((offer) => offer.available !== false);
    if (!buyable.length) return { status: 'soldout', sizeSeen };
    const priced = buyable.filter((offer) => offer.price);
    if (!priced.length) return { status: 'none' };
    if (priced.some((offer) => offer.range)) return { status: 'ambiguous', reason: 'range' };

    // Different prices are fine between two wanted sizes, and between colours the page names: then
    // the cheapest counts. Anything else may be a seller or an unwanted size.
    const bySize = new Map();
    for (const offer of priced) bySize.set(offer.size, [...(bySize.get(offer.size) || []), offer.price]);
    const mixed = [...bySize.values()].some((prices) => distinct(prices).length > 1);
    const several = mixed || (!sizeSeen && distinct(priced.map((offer) => offer.price)).length > 1);
    const byColor = priced.every((offer) => offer.color) && (sizeSeen || !wanted.length);
    if (several && !byColor) {
      return { status: 'ambiguous', reason: 'several' };
    }
    const best = priced.reduce((a, b) => (b.price < a.price ? b : a));
    return { status: 'ok', price: best.price, currency: parseCurrency(best.currency), sizeSeen, ...(several && { color: best.color }) };
  }

  // --- Shop platforms -------------------------------------------------------

  const AMAZON = ':is(#corePriceDisplay_desktop_feature_div, #corePrice_feature_div, #apex_offerDisplay_desktop, #apex_desktop_newAccordionRow)';

  // Only "See all buying options", without a price of its own: nothing to buy at a known price.
  const AMAZON_NO_OFFER = `body:not(:has(${AMAZON} .a-price)) :is(#unqualifiedBuyBox, #buybox-see-all-buying-choices)`;

  /**
   * Where the standard themes of common platforms put the price of the product itself, taken from
   * their own templates or pages. Many shops keep these class names. `from` marks a "from" price, and
   * without `buyable` on the page it isn't clear that the product can be bought.
   */
  const PLATFORMS = [
    { name: 'woocommerce', price: '.entry-summary p.price .woocommerce-Price-amount:not(del *, .woocommerce-price-suffix *)', soldOut: '.entry-summary p.stock.out-of-stock' },
    { name: 'magento', price: '.product-info-main .price-box [data-price-type="finalPrice"]', attribute: 'data-price-amount', soldOut: '.product-info-main .stock.unavailable', from: '.product-info-main .normal-price .price-label' },
    { name: 'prestashop', price: '.product-prices .current-price-value', attribute: 'content', soldOut: '#product-availability .alert-danger' },
    { name: 'shopify', price: '.product__info-container .price--on-sale .price-item--sale, .product__info-container .price:not(.price--on-sale) .price__regular span.price-item--regular', soldOut: '.product__info-container .price--sold-out' },
    { name: 'amazon', price: `${AMAZON} .a-price:not(.a-text-price)`, noOffer: `#outOfStock, ${AMAZON_NO_OFFER}`, from: `${AMAZON} .a-price-range` },
    // skisport.be, aktivwinter.be and their sister shops.
    { name: 'aktivcdn', price: '.pdp-price .pdp-price-now', buyable: '.pdp-form .pdp-size-input:not([disabled])' },
    { name: 'shopware', price: '.product-detail-buy .product-detail-price', soldOut: '.product-detail-buy .delivery-soldout' },
  ];

  /** A price with nothing but a currency beside it: "From €50" is not the price, in any language. */
  const bare = (value) => !/\p{L}/u.test(value.replace(/\b(EUR|GBP|USD|PLN|CZK|CHF|SEK|DKK|NOK|HUF|RON|BGN)\b|zł|Kč/gi, ''));

  function platformPrice(doc) {
    for (const { name, price, attribute, soldOut, noOffer, from, buyable } of PLATFORMS) {
      // These pages show no price at all.
      if (noOffer && doc.querySelector(noOffer)) return { status: 'soldout', source: name };
      const elements = [...doc.querySelectorAll(price)];
      if (!elements.length) continue;
      if (soldOut && doc.querySelector(soldOut)) return { status: 'soldout', source: name };
      const texts = elements.map((el) => el.textContent);
      const prices = distinct(elements.map((el, i) => (attribute && el.getAttribute(attribute) ? structuredPrice(el.getAttribute(attribute)) : bare(texts[i]) ? parsePrice(texts[i]) : null)));
      if ((from && doc.querySelector(from)) || (buyable && !doc.querySelector(buyable)) || prices.length > 1 || !prices[0]) return { status: 'ambiguous', reason: 'platform', source: name };
      return { status: 'ok', price: Math.round(prices[0] * 100) / 100, currency: parseCurrency(texts.join(' ')), source: name, sizeSeen: false };
    }
    return { status: 'none' };
  }

  // --- The page -------------------------------------------------------------

  /** Reads "selector" or "selector@attribute". */
  function readSelector(doc, selector) {
    const at = selector.match(/^(.*)@([\w-]+)$/);
    let elements;
    try {
      elements = [...doc.querySelectorAll(at ? at[1].trim() : selector)];
    } catch {
      return { status: 'selector', reason: 'invalid' };
    }
    if (!elements.length) return { status: 'selector', reason: 'missing' };
    const texts = elements.map((el) => (at ? el.getAttribute(at[2]) : el.textContent));
    const prices = distinct(texts.map(parsePrice).filter(Boolean));
    if (!prices.length) return { status: 'selector', reason: 'noprice' };
    if (prices.length > 1) return { status: 'selector', reason: 'several' };
    return { status: 'ok', price: prices[0], currency: parseCurrency(texts.join(' ')) };
  }

  function microdata(doc) {
    const product = doc.querySelector('[itemtype*="schema.org/Product"]');
    if (!product) return [];
    const own = (el) => el.closest('[itemtype*="schema.org/Product"]') === product;
    const read = (el) => el && (el.getAttribute('content') ?? el.getAttribute('href') ?? el.textContent);
    const first = (name) => [...product.querySelectorAll(`[itemprop="${name}"]`)].find(own);
    return [...product.querySelectorAll('[itemprop="price"]')].filter(own).map((el) => ({
      price: structuredPrice(read(el)),
      currency: read(first('priceCurrency')) ?? null,
      available: availability(read(first('availability'))),
      size: null,
      range: false,
      url: null,
    }));
  }

  function metaOffers(doc) {
    const meta = (name) => doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content');
    const price = structuredPrice(meta('product:sale_price:amount') ?? meta('product:price:amount') ?? meta('og:price:amount'));
    if (!price) return [];
    const stock = String(meta('product:availability') ?? meta('og:availability') ?? '');
    return [{
      price,
      currency: meta('product:sale_price:currency') ?? meta('product:price:currency') ?? meta('og:price:currency') ?? null,
      available: /out ?of ?stock|oos/i.test(stock) ? false : null,
      size: null,
      range: false,
      url: null,
    }];
  }

  const looksBlocked = (doc) =>
    /just a moment|access denied|attention required|captcha|robot|are you (a )?human|pardon our interruption|security check/i.test(doc.title || '') ||
    Boolean(doc.querySelector('form[action*="validateCaptcha"], #challenge-form, #challenge-running, iframe[src*="captcha-delivery"]'));

  /**
   * @param {Document} doc
   * @param {{url: string, sizes?: string, rule?: {price?: string, soldOut?: string}}} options
   * @returns {{status: 'ok'|'soldout'|'ambiguous'|'selector'|'none'|'blocked', price?: number,
   *   currency?: string|null, source?: string, sizeSeen?: boolean, reason?: string}}
   */
  function extract(doc, { url, sizes = '', rule = {} }) {
    const wanted = parseSizes(sizes);
    const blocks = [...doc.querySelectorAll('script[type="application/ld+json" i]')].map((el) => el.textContent);
    const structured = { ...choose(jsonLdOffers(blocks, url), wanted, url), source: 'json-ld' };

    if (rule.soldOut) {
      try {
        if (doc.querySelector(rule.soldOut)) return { status: 'soldout', source: 'selector' };
      } catch {
        return { status: 'selector', reason: 'invalid' };
      }
    }
    if (rule.price) {
      // The shop's own data still knows best whether the wanted size can be bought.
      if (structured.status === 'soldout') return structured;
      const read = readSelector(doc, rule.price);
      if (read.status !== 'ok' && looksBlocked(doc)) return { status: 'blocked' };
      return { ...read, source: 'selector', sizeSeen: Boolean(structured.sizeSeen) };
    }
    if (structured.status !== 'none') return structured;
    for (const [source, read] of [['microdata', microdata], ['meta', metaOffers]]) {
      const found = choose(read(doc), wanted, url);
      if (found.status !== 'none') return { ...found, source };
    }
    if (looksBlocked(doc)) return { status: 'blocked' };
    return platformPrice(doc);
  }

  globalThis.DealWatchExtract = { extract, parsePrice, parseCurrency, normalizeSize, parseSizes, sizeFromName, jsonLdOffers, choose };
})();
