// Reads the price of a product page. A classic script without chrome.* calls, because it runs in
// three places: the offscreen page (downloaded HTML), a shop's tab (injected) and the tests.
//
// It never guesses. When the page names several prices and nothing says which one is right, the
// answer is "ambiguous" and the shop needs a price selector.
(() => {
  const MAX_TEXT = 1000;
  const MAX_PRICE = 100000;
  const MAX_MS = 3000;

  /** A page made to be slow would freeze the popup and every other check, so reading it is given up. */
  let deadline = Infinity;
  const inTime = () => {
    if (Date.now() > deadline) throw new Error('This page takes too long to read');
  };

  const distinct = (values) => [...new Set(values)];

  // --- Prices ---------------------------------------------------------------

  // Thousands groups first ("1.299,95", "1 299"), then a plain number with optional decimals.
  const NUMBER = /\d{1,3}(?:[ .,'’]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)/g;

  function toNumber(token) {
    const decimals = token.match(/[.,](\d{1,2})$/);
    const whole = decimals ? token.slice(0, -decimals[0].length) : token;
    return Number(whole.replace(/\D/g, '') + (decimals ? '.' + decimals[1] : ''));
  }

  const sane = (price) => (price > 0 && price < MAX_PRICE ? price : null);

  /** The one price in a text, or null when there is none or more than one. */
  function parsePrice(text) {
    const given = String(text ?? '').replace(/[\s\u00a0\u202f]+/g, ' ');
    // Never a price, and slow to search.
    if (given.length > MAX_TEXT) return null;
    const clean = given
      .replace(/[-–−]?\s?\d+(?:[.,]\d+)?\s?%/g, ' ')
      .trim();
    // Euros and cents in separate elements: "49 99".
    const split = clean.match(/^\D*(\d+) (\d{2})\D*$/);
    if (split) return sane(Number(`${split[1]}.${split[2]}`));
    const prices = distinct((clean.match(NUMBER) || []).map(toNumber).filter((n) => n > 0));
    return prices.length === 1 ? sane(prices[0]) : null;
  }

  /** A price in structured data: a number, or a string with a decimal point. */
  function structuredPrice(value) {
    if (typeof value === 'number') return sane(value);
    const text = String(value ?? '').trim();
    if (/^\d+(\.\d+)?$/.test(text)) return sane(Number(text));
    return parsePrice(text);
  }

  const CODES = /(?<!\p{L})(EUR|GBP|USD|PLN|CZK|CHF|SEK|DKK|NOK|HUF|RON|BGN|CAD|AUD|NZD|TRY|JPY|CNY|ISK)(?!\p{L})/iu;

  /** The currency a text names; null when it names none, which counts as euros. */
  function parseCurrency(text) {
    const s = String(text ?? '').trim();
    if (/^[a-z]{3}$/i.test(s)) return s.toUpperCase();
    if (/€/.test(s)) return 'EUR';
    const code = s.match(CODES);
    if (code) return code[1].toUpperCase();
    if (/£/.test(s)) return 'GBP';
    if (/\$/.test(s)) return 'USD';
    if (/zł/i.test(s)) return 'PLN';
    if (/Kč/i.test(s)) return 'CZK';
    if (/₺/.test(s)) return 'TRY';
    if (/(?<!\p{L})Fr\./iu.test(s)) return 'CHF';
    if (/(?<!\p{L})kr(?!\p{L})/iu.test(s)) return 'kr';
    return null;
  }

  /** The text of an element, with cents in their own element kept apart: 49<sup>95</sup> is "49 95". */
  function textOf(el) {
    inTime();
    let text = '';
    // Longer than any price or heading; a page can hold millions of tiny elements.
    let left = 5000;
    const walk = (node) => {
      if (left-- < 0 || text.length > MAX_TEXT) return;
      if (node.nodeType === 3) {
        const data = node.data.replace(/\s+/g, ' ');
        const end = text.slice(-20);
        if (/\d ?$/.test(end) && !/[.,]\d* ?$/.test(end) && /^ ?\d{2}(?!\d)/.test(data)) text += ' ';
        text += end.endsWith(' ') ? data.trimStart() : data;
        return;
      }
      // An old and a new price side by side are two prices, not euros and cents.
      const old = /^(del|s|strike)$/i.test(node.nodeName);
      if ((old || /^ins$/i.test(node.nodeName)) && /\d ?$/.test(text.slice(-20))) text += ' | ';
      for (const child of node.childNodes) walk(child);
      if (old && /\d ?$/.test(text.slice(-20))) text += ' | ';
    };
    walk(el);
    // Half a text could show one price where there are two.
    return left < 0 || text.length > MAX_TEXT ? '' : text;
  }

  // --- Sizes ----------------------------------------------------------------

  /** "EU 42⅔", "42.7" and "42 2/3" all become "42 2/3"; null when it isn't an EU shoe size. */
  function normalizeSize(value) {
    let s = String(value ?? '').slice(0, 100).toLowerCase().replace(/\s*⅔/g, ' 2/3').replace(/\s*⅓/g, ' 1/3').replace(/\s*½/g, '.5');
    // A range such as "42-43" is not one size.
    if (/\d\s?[-–]\s?\d{2}/.test(s)) return null;
    const eu = s.match(/\beur?\b[\s:.]*(\d{2}(?:\s\d\/\d|[.,]\d+)?)/) ?? s.match(/(?<![\d.,/])(\d{2}(?:\s\d\/\d|[.,]\d+)?)\s*eur?\b/);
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

  /** The shop's own UK to EU sizes, from the page being read. Brands differ, so there is no built-in list. */
  let ukSizes = new Map();
  /** The page says that its sizes without a name, such as "8,5", are UK sizes. */
  let bareUk = false;

  /** A size as shops write it, in EU sizes: "Schoenmaat 42", "UK 8 - EU 42", or "UK 8" with the shop's own table. */
  function euSizes(value) {
    const s = String(value ?? '').slice(0, 100).trim();
    const size = normalizeSize(s) ?? normalizeSize(s.replace(/^\p{L}*(?:maat|maten|size|taille|pointure|gr(?:ö|oe)(?:ß|ss)e|talla|taglia)\s*:?\s*/iu, ''));
    if (size) return [size];
    const uk = s.match(/\buk\s*(\d{1,2}(?:[.,]5|\s?½)?)(?![\d.,])/i) ?? s.match(/(?<![\d.,])(\d{1,2}(?:[.,]5|\s?½)?)\s*uk\b/i);
    const bare = bareUk && s.match(/^(\d{1,2}(?:[.,]5|\s?½)?)$/);
    return (uk || bare) ? ukSizes.get(ukKey((uk || bare)[1])) ?? [] : [];
  }

  const ukKey = (text) => String(Number(String(text).replace(/\s?½/, '.5').replace(',', '.')));

  /** Reads the shop's size tables, in rows or in columns, and pairs such as "42.5|43 (UK 8.5)". */
  function readUkSizes(doc) {
    const found = new Map();
    const add = (uk, eu) => {
      const m = String(uk).match(/^\s*(?:uk)?\s*(\d{1,2}(?:[.,]5|\s?½)?)\s*$/i);
      const sizes = String(eu).split('|').map(normalizeSize).filter(Boolean);
      if (!m || !sizes.length) return;
      const key = ukKey(m[1]);
      // Two tables that disagree are for other brands, or for women.
      if (found.has(key) && found.get(key).join() !== sizes.join()) found.set(key, []);
      else found.set(key, sizes);
    };
    const isEu = (text) => /^(eu|eur)\b/i.test(text);
    const isUk = (text) => /^uk\b(?!\s*\d)/i.test(text);
    for (const table of [...doc.querySelectorAll('table')].slice(0, 20)) {
      inTime();
      const rows = [...table.querySelectorAll('tr')].slice(0, 60).map((row) => [...row.children].slice(0, 60).map((cell) => cell.textContent.replace(/\s+/g, ' ').trim()));
      if (rows.length < 2) continue;
      const [euRow, ukRow] = [isEu, isUk].map((is) => rows.find((row) => is(row[0] ?? '')));
      if (euRow && ukRow) ukRow.slice(1).forEach((uk, i) => add(uk, euRow[i + 1]));
      const [eu, uk] = [isEu, isUk].map((is) => rows[0].findIndex(is));
      if (eu >= 0) for (const row of rows.slice(1)) add(uk >= 0 ? row[uk] : /^uk/i.test(row[0] ?? '') ? row[0] : '', row[eu]);
    }
    if (!found.size) {
      for (const script of doc.querySelectorAll('script:not([src])')) {
        inTime();
        for (const [, eu, uk] of script.textContent.matchAll(/"(\d{2}(?:[.,]\d)?(?:\|\d{2}(?:[.,]\d)?)?) \(UK (\d{1,2}(?:[.,]5)?)\)"/g)) add(uk, eu);
      }
    }
    return found;
  }

  /** Wanted sizes, as someone types them: "42, 42 2/3", "Maat 42 en 43". */
  const parseSizes = (text) =>
    distinct(String(text ?? '').slice(0, 500).split(/[,;]\s*(?=\D*\d{2})|\s\/\s|\s(?:en|of|and|or|et|ou|und|oder)\s|\n/i).map((part) => normalizeSize(part.replace(/^\s*(?:maat|size|taille|größe|talla|taglia)\s*:?/i, ''))).filter(Boolean));

  /** "X Ultra 360 - 42 / Black", as Shopify names its variants: the name, the size and the rest. */
  function variantName(name) {
    const m = String(name ?? '').slice(-300).match(/^(.*) [-–] ([^–]+? \/ [^–]+)$/);
    const parts = m ? m[2].split(' / ') : [];
    const sizes = distinct(parts.map(normalizeSize).filter(Boolean));
    const rest = parts.filter((part) => !normalizeSize(part));
    // "42 / Black / Wide": which of the two is the colour can't be told.
    return sizes.length === 1 ? { name: m[1], size: sizes[0], color: rest.length === 1 ? rest[0] : null } : null;
  }

  /** A size at the end of a variant's name: "X Ultra 360 - 42 2/3" or "…, EU 42". */
  function sizeFromName(name) {
    const variant = variantName(name);
    if (variant) return variant.size;
    // "32 / 34" is a waist and a length, "42-44" a range: neither is one size.
    if (/(?<!\d)\d{2}[-–]\d{2}\s*$|[-–]\s*\d{2}\s*\/\s*\d{2}\s*$/.test(String(name ?? '').slice(-100))) return null;
    const m = String(name ?? '').slice(-100).match(/(?:[-/,|]|\b(?:eu|eur|maat|size|taille|gr\.?|größe|taglia|talla))\s*(\d{2}(?:\s\d\/\d|\s?[⅓⅔½]|[.,]\d{1,2})?)\s*$/i);
    return m ? normalizeSize(m[1]) : null;
  }

  // --- Structured data ------------------------------------------------------

  const list = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
  const text = (value) => (value && typeof value === 'object' ? value.name ?? value.value ?? value['@value'] : value);
  const isType = (node, pattern) => list(node?.['@type']).some((type) => pattern.test(String(type)));

  function availability(value) {
    const s = String(text(value) ?? value?.['@id'] ?? '').replace(/[\s_-]+/g, '');
    if (/OutOfStock|NotInStock|SoldOut|Discontinued|InStoreOnly|^oos$|^(not|un)available$/i.test(s)) return false;
    if (/InStock|LimitedAvailability|OnlineOnly|PreOrder|PreSale|BackOrder|MadeToOrder/i.test(s)) return true;
    return null;
  }

  /** Every size a product or offer names; some shops list all of them on one offer. */
  function sizesOf(node) {
    inTime();
    const named = list(node?.additionalProperty).filter((property) => /size|maat|taille|größe|groesse|talla|taglia/i.test(String(property?.name ?? '')));
    const values = [...list(node?.size), ...named.flatMap((property) => list(property.value))];
    const found = distinct(values.flatMap((value) => euSizes(text(value))));
    if (found.length) return found;
    const own = sizeFromName(node?.name);
    return own ? [own] : euSizes(String(text(node?.name) ?? '').match(/\buk\s*\d{1,2}(?:[.,]5)?\s*$/i)?.[0]);
  }

  function offerPrice(offer) {
    const direct = structuredPrice(offer.price);
    if (direct) return { price: direct, currency: offer.priceCurrency };
    const specs = list(offer.priceSpecification).filter(
      (spec) => !spec?.validForMemberTier && !/ListPrice|Strikethrough|SRP|RegularPrice/i.test(String(spec?.priceType ?? '')) && structuredPrice(spec?.price),
    );
    const prices = distinct(specs.map((spec) => structuredPrice(spec.price)));
    if (prices.length === 1) return { price: prices[0], currency: specs[0].priceCurrency ?? offer.priceCurrency };
    return { price: null, currency: offer.priceCurrency };
  }

  function offersOf(product, inheritedUrl) {
    const found = [];
    if (!product || typeof product !== 'object') return found;
    for (const offer of list(product.offers)) {
      const inner = list(offer?.offers);
      if (inner.length) {
        found.push(...offersOf({ ...product, offers: inner }, inheritedUrl));
        continue;
      }
      if (!offer || typeof offer !== 'object') continue;
      const base = {
        sizes: [sizesOf(offer), sizesOf(offer.itemOffered), sizesOf(product)].find((sizes) => sizes.length) ?? [],
        url: String(offer.url ?? product.url ?? inheritedUrl ?? '').slice(0, 2000).replace(/&amp;/g, '&') || null,
        color: String(text(list(offer.color ?? product.color)[0]) ?? variantName(offer.name ?? product.name)?.color ?? '').slice(0, 100).trim() || null,
        available: availability(offer.availability),
      };
      if (isType(offer, /AggregateOffer/)) {
        const low = structuredPrice(offer.lowPrice ?? offer.price);
        const high = structuredPrice(offer.highPrice);
        const range = high ? low !== high : Number(offer.offerCount) > 1;
        // Only a lowest price: exact for a single article, a "from" price once there are sizes.
        const from = !high && offer.price == null && offer.offerCount == null;
        found.push({ ...base, price: low, range: Boolean(low && range), from: Boolean(low && from), currency: offer.priceCurrency ?? null });
      } else {
        const { price, currency } = offerPrice(offer);
        found.push({ ...base, price, range: false, currency: currency ?? null });
      }
    }
    const variants = list(product.hasVariant).map((variant) => offersOf(variant, product.url ?? inheritedUrl));
    // Only a full list of sizes tells that a size is missing; some shops name one variant and link to the rest.
    const listed = variants.every((offers) => offers.length && offers.every((offer) => offer.sizes.length));
    inTime();
    found.push(...variants.flat().map((offer) => ({ ...offer, listed })));
    return found;
  }

  const plainName = (name) => inTime() ?? String(text(name) ?? '').slice(0, 300).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  /** The product's name without a size at the end, so that its variants share one name. */
  const familyName = (product) => plainName(variantName(product.name)?.name ?? (sizeFromName(product.name) ? String(product.name).slice(-300).replace(/\s*(?:[-/,|]|\b(?:eu|eur|maat|size|taille|gr\.?|größe|taglia|talla))\s*\d{2}(?:\s\d\/\d|\s?[⅓⅔½]|[.,]\d{1,2})?\s*$/i, '') : product.name));

  /**
   * Every offer in the page's JSON-LD. Products inside lists ("others also bought") don't count.
   * With several products, only the one of this page does: by address, by name, or by the heading.
   * When that can't be told, the offers are marked `foreign`.
   */
  function jsonLdOffers(blocks, pageUrl, heading = '') {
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
        visit(JSON.parse(block.trim().replace(/^(?:<!--|\/\*.*?\*\/|<!\[CDATA\[)|(?:-->|\]\]>) ?;?$/g, '').replace(/[\u0000-\u001f]+/g, ' ')));
      } catch {
        // A shop's broken JSON is the same as none.
      }
    }
    let chosen = products;
    let named = [];
    if (products.length > 1 && pageUrl) {
      const own = products.filter((product) => samePage(product.url ?? product['@id'] ?? list(product.offers)[0]?.url, pageUrl, false));
      if (own.some((product) => offersOf(product).length)) chosen = own;
      // A review app describes this product without its price, next to the shop's own data.
      else named = own.map(familyName);
    }
    const sold = chosen.filter((product) => offersOf(product).length);
    const isTitled = (product) => familyName(product) && (plainName(product.name) === plainName(heading) || familyName(product) === plainName(heading) || named.includes(familyName(product)));
    const titled = sold.filter(isTitled);
    if (distinct(sold.map(familyName)).length > 1 || (!titled.length && sold.length && chosen.some(isTitled))) {
      // A shop can list each colour as a product, and the address tells which one this is.
      const exact = titled.length ? titled : sold.filter((product) => samePage(product.url ?? list(product.offers)[0]?.url, pageUrl, true));
      if (!exact.length || distinct(exact.map(familyName)).length > 1) return sold.flatMap((product) => offersOf(product)).map((offer) => ({ ...offer, foreign: true }));
      chosen = exact;
    }
    return chosen.flatMap((product) => offersOf(product));
  }

  /** The query without what only tells where a visitor came from. */
  const query = (url) => [...url.searchParams].filter(([key]) => !/^(utm_|gclid|gbraid|wbraid|fbclid|msclkid|srsltid)/i.test(key)).map((pair) => pair.join('=')).sort().join('&');

  function samePage(url, pageUrl, withQuery) {
    inTime();
    try {
      const a = new URL(url, pageUrl);
      const b = new URL(pageUrl);
      const path = (u) => u.pathname.replace(/\/$/, '');
      return Boolean(url) && a.hostname === b.hostname && path(a) === path(b) && (!withQuery || query(a) === query(b));
    } catch {
      return false;
    }
  }

  /** Some shops round 42 2/3 to 42.5, and 43 1/3 to 43.5. */
  const accepted = (wanted, sizes) =>
    sizes.some((size) => size.includes('/')) ? wanted : distinct(wanted.flatMap((size) => (/ [12]\/3$/.test(size) ? [size, size.replace(/ [12]\/3$/, '.5')] : [size])));

  /** One UK size can stand for two EU sizes; that is still one size. */
  const ukPair = (offer) => [...ukSizes.values()].map((sizes) => sizes.join()).find((pair) => pair.includes(',') && pair === offer.sizes?.join());

  /** The offer to follow: the wanted size, in stock, at one price. */
  function choose(offers, wanted, pageUrl) {
    if (!offers.length) return { status: 'none' };
    if (offers.some((offer) => offer.foreign)) return { status: 'ambiguous', reason: 'products' };
    let pool = offers;
    let sizeSeen = false;
    const sizesOfOffer = (offer) => offer.sizes ?? [];
    wanted = accepted(wanted, offers.flatMap(sizesOfOffer));
    if (wanted.length && offers.some((offer) => sizesOfOffer(offer).length)) {
      const matching = offers.filter((offer) => sizesOfOffer(offer).some((size) => wanted.includes(size)));
      const unknown = offers.filter((offer) => !sizesOfOffer(offer).length);
      if (matching.length) {
        pool = matching;
        // One offer for a list of sizes doesn't say whether this size is in stock.
        sizeSeen = matching.every((offer) => sizesOfOffer(offer).length === 1 || sizesOfOffer(offer).join() === ukPair(offer));
      } else if (unknown.length) {
        pool = unknown;
      } else if (offers.some((offer) => offer.listed) || distinct(offers.flatMap(sizesOfOffer)).length > 1) {
        return { status: 'soldout', reason: 'size' };
      }
      // A single other size is the one that happens to be selected, not the whole list.
    }
    const exact = pool.filter((offer) => samePage(offer.url, pageUrl, true));
    if (exact.some((offer) => offer.available !== false) || (exact.length && !sizeSeen)) pool = exact;
    // The address is of a wanted size that is sold out; another wanted size in that colour counts too.
    else if (exact.length) {
      const colors = new Set(exact.map(({ color }) => color));
      const sizes = new Set(exact.flatMap(sizesOfOffer));
      // Without a colour, another offer of the same size is another product.
      pool = pool.filter((offer) => colors.has(offer.color) && (offer.color || exact.includes(offer) || !sizesOfOffer(offer).some((size) => sizes.has(size))));
    } else {
      // The address is of another size: its colour still counts.
      const color = offers.find((offer) => samePage(offer.url, pageUrl, true))?.color;
      if (color && pool.every((offer) => offer.color)) pool = pool.filter((offer) => offer.color === color);
    }
    const buyable = pool.filter((offer) => offer.available !== false);
    if (!buyable.length) return { status: 'soldout', sizeSeen };
    const priced = buyable.filter((offer) => offer.price);
    if (!priced.length) return { status: 'none' };
    if (priced.some((offer) => offer.range || (offer.from && wanted.length))) return { status: 'ambiguous', reason: 'range' };

    // Different prices are fine between two wanted sizes, and between colours the page names: then
    // the cheapest counts. Anything else may be a seller or an unwanted size.
    const bySize = new Map();
    for (const offer of priced) {
      const size = sizesOfOffer(offer).join();
      if (!bySize.has(size)) bySize.set(size, new Set());
      bySize.get(size).add(offer.price);
    }
    const mixed = [...bySize.values()].some((prices) => prices.size > 1);
    const several = mixed || (!sizeSeen && distinct(priced.map((offer) => offer.price)).length > 1);
    const perColor = new Map(priced.map((offer) => [`${offer.color} ${sizeSeen ? sizesOfOffer(offer) : ''}`, offer.price]));
    const byColor = (sizeSeen || !wanted.length) && priced.every((offer) => offer.color && perColor.get(`${offer.color} ${sizeSeen ? sizesOfOffer(offer) : ''}`) === offer.price);
    if (several && !byColor) {
      return { status: 'ambiguous', reason: 'several' };
    }
    const best = priced.reduce((a, b) => (b.price < a.price ? b : a));
    return { status: 'ok', price: best.price, currency: parseCurrency(best.currency), sizeSeen, ...(several && { color: best.color }), ...(best.available == null && { stockUnknown: true }) };
  }

  // --- Shop platforms -------------------------------------------------------

  const AMAZON = ':is(#corePriceDisplay_desktop_feature_div, #corePrice_feature_div, #apex_offerDisplay_desktop, #apex_desktop_newAccordionRow, #corePriceDisplay_mobile_feature_div, #corePrice_mobile_feature_div, #apex_offerDisplay_mobile)';

  // Only "See all buying options", without a price of its own: nothing to buy at a known price.
  const AMAZON_NO_OFFER = `body:not(:has(${AMAZON} .a-price)) :is(#unqualifiedBuyBox, #buybox-see-all-buying-choices, #dynamic-aod .a-price)`;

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
    { name: 'amazon', host: /(^|\.)amazon\./, price: `${AMAZON} .a-price:not(.a-text-price)`, noOffer: `#outOfStock, ${AMAZON_NO_OFFER}`, from: `${AMAZON} .a-price-range` },
    // skisport.be, aktivwinter.be and their sister shops.
    { name: 'aktivcdn', price: '.pdp-price .pdp-price-now', buyable: '.pdp-form .pdp-size-input:not([disabled])' },
    { name: 'shopware', price: '.product-detail-buy .product-detail-price', soldOut: '.product-detail-buy .delivery-soldout' },
  ];

  /** A price with nothing but a currency beside it: "From €50" is not the price, in any language. */
  const bare = (value) => !/\p{L}/u.test(value.replace(/\b(EUR|GBP|USD|PLN|CZK|CHF|SEK|DKK|NOK|HUF|RON|BGN)\b|zł|Kč/gi, ''));

  function platformPrice(doc, url) {
    const { hostname } = new URL(url);
    for (const { name, host, price, attribute, soldOut, noOffer, from, buyable } of PLATFORMS) {
      if (host && !host.test(hostname)) continue;
      // These pages show no price at all.
      if (noOffer && doc.querySelector(noOffer)) return { status: 'soldout', source: name };
      const elements = [...doc.querySelectorAll(price)];
      if (!elements.length) continue;
      if (soldOut && doc.querySelector(soldOut)) return { status: 'soldout', source: name };
      const texts = elements.map(textOf);
      const prices = distinct(elements.map((el, i) => (attribute && el.getAttribute(attribute) ? structuredPrice(el.getAttribute(attribute)) : bare(texts[i]) ? parsePrice(texts[i]) : null)));
      if ((from && doc.querySelector(from)) || (buyable && !doc.querySelector(buyable)) || prices.length > 1 || !prices[0]) return { status: 'ambiguous', reason: 'platform', source: name };
      return { status: 'ok', price: Math.round(prices[0] * 100) / 100, currency: parseCurrency(texts.join(' ')), source: name, sizeSeen: false };
    }
    return { status: 'none' };
  }

  /** What the theme shows and the shop's data leaves out: standard Magento gives a price, but not that it is sold out or a "from" price. */
  function seenInTheme(doc, url, found, source) {
    if (found.status !== 'ok' || !found.stockUnknown) return null;
    const theme = PLATFORMS.find(({ host, price }) => (!host || host.test(new URL(url).hostname)) && doc.querySelector(price));
    if (theme?.soldOut && doc.querySelector(theme.soldOut)) return { status: 'soldout', source: theme.name };
    if (theme?.from && source !== 'json-ld' && doc.querySelector(theme.from)) return { status: 'ambiguous', reason: 'platform', source: theme.name };
    return null;
  }

  // --- Sizes on the page ----------------------------------------------------

  const SIZE_WORD = /size|maat|maten|taille|pointure|gr(?:ö|oe)(?:ß|ss)e|talla|taglia|velikost|velkost/i;
  const NO_STOCK = /sold ?out|out of stock|unavailable|not available|uitverkocht|niet (?:op voorraad|leverbaar|beschikbaar)|épuisé|indisponible|rupture|ausverkauft|nicht (?:verfügbar|lieferbar|auf lager)|agotado|esaurito|non disponibile/i;
  const NO_STOCK_NAME = /(?:^|[-_])(?:disabled|unavailable|sold-?out|out-?(?:of-?)?stock|no-?stock|agotado|oos|not-available|uitverkocht)(?:$|[-_])/i;

  const IN_STOCK = /(?<![a-zà-ü])(?:in stock|op voorraad|auf lager|en stock|last (?:piece|one|pair)|laatste (?:stuk|paar))\b/i;

  /** Sizes with whether they can be bought: true, false, or null when the page doesn't say. */
  function mergeSize(sizes, size, available) {
    const known = sizes.get(size);
    if (known !== true) sizes.set(size, available ?? known ?? null);
  }

  /** Magento keeps every option with the products that can still be bought. */
  function magentoSizes(doc) {
    const sizes = new Map();
    const visit = (node, depth) => {
      if (!node || typeof node !== 'object' || depth > 6) return;
      const attributes = node.jsonConfig?.attributes ?? node.spConfig?.attributes;
      if (!attributes) return Object.values(node).forEach((child) => visit(child, depth + 1));
      const salable = (node.jsonConfig ?? node.spConfig).salable;
      for (const attribute of Object.values(attributes)) {
        inTime();
        for (const option of list(attribute?.options)) {
          const products = salable?.[attribute.id] ? salable[attribute.id][option?.id] : option?.products;
          for (const size of euSizes(option?.label)) mergeSize(sizes, size, list(products).length > 0);
        }
      }
    };
    for (const script of doc.querySelectorAll('script[type="text/x-magento-init"]')) {
      if (!/"(jsonConfig|spConfig)"/.test(script.textContent)) continue;
      try {
        visit(JSON.parse(script.textContent), 0);
      } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
    }
    return sizes;
  }

  /** WooCommerce puts its variations in the form, unless there are very many. */
  function wooSizes(doc) {
    const sizes = new Map();
    let variations = [];
    try {
      variations = JSON.parse(doc.querySelector('form.variations_form[data-product_variations]')?.dataset.product_variations ?? '[]');
    } catch {
      // Broken data is the same as none.
    }
    for (const variation of list(variations || [])) {
      inTime();
      for (const value of Object.values(variation?.attributes ?? {})) {
        // "42-2-3" and "42-5" are how WordPress writes 42 2/3 and 42.5 in an address.
        const label = String(value).replace(/^(\D*\d{2})-(\d)-(\d)$/, '$1 $2/$3').replace(/^(\D*\d{2})-(\d)$/, '$1.$2').replace(/^(eu|uk|maat|size)-/i, '$1 ');
        for (const size of euSizes(label)) mergeSize(sizes, size, Boolean(variation.is_in_stock && variation.is_purchasable !== false));
      }
    }
    return sizes;
  }

  /** What shops keep about their sizes in scripts. The patterns are those of a few common shop systems. */
  function scriptSizes(doc) {
    const sizes = new Map();
    const buyable = new Map();
    for (const script of doc.querySelectorAll('script:not([src])')) {
      if (!/isBuyable|purchasable|configurableOptions/.test(script.textContent)) continue;
      const data = script.textContent.replaceAll('\\"', '"').replaceAll('\\/', '/');
      for (const [, stock, label] of data.matchAll(/"isBuyable":(true|false)[^{}]{0,300}"variantSpecifications":\{[^{}]{0,300}?"Size":"([^"]{1,40})"/g)) {
        inTime();
        for (const size of euSizes(label)) mergeSize(sizes, size, stock === 'true');
      }
      for (const [, options, name] of data.matchAll(/"values":\[((?:\{[^{}[\]]*\},?)+)\],"attributeCode":"([^"]*)"/g)) {
        inTime();
        if (SIZE_WORD.test(name)) for (const [, label] of options.matchAll(/"storeLabel":"([^"]*)"/g)) for (const size of euSizes(label)) mergeSize(sizes, size, null);
      }
      // These name the button of the size by its number.
      for (const [, stock, values] of data.matchAll(/"purchasable":(true|false),"values":\{([^{}]*)\}/g)) {
        inTime();
        for (const [, id] of values.matchAll(/:"?(\d+)/g)) buyable.set(id, buyable.get(id) || stock === 'true');
      }
    }
    if (buyable.size) for (const el of doc.querySelectorAll('[data-id][data-content]')) if (buyable.has(el.dataset.id)) for (const size of euSizes(el.dataset.content)) mergeSize(sizes, size, buyable.get(el.dataset.id));
    return sizes;
  }

  /**
   * Only sizes such as 11.5 are left. Whether that is UK or US isn't clear, but a men's 42 is between
   * 7 and 10 in both, at every brand.
   */
  function farFromWanted(doc, wanted) {
    if (/women|dames|femme|damen|mujer|donna|kids|kinder|junior|enfant/i.test(`${doc.title} ${doc.querySelector('h1')?.textContent.slice(0, 300)}`)) return false;
    const left = [];
    for (const el of doc.querySelectorAll('select option, a[data-size], button[data-size]')) {
      inTime();
      const select = el.closest('select');
      if (select && !SIZE_WORD.test([select.id, select.name, select.getAttribute('aria-label')].join(' '))) continue;
      const text = (el.dataset.size ?? el.textContent).trim();
      if (select && !el.value) continue;
      // Any other kind of size, and this says nothing.
      if (!/^\d{1,2}(?:[.,]5)?$/.test(text)) return false;
      const size = Number(text.replace(',', '.'));
      if (size < 3 || size > 17) return false;
      if (!el.disabled && el.dataset.stock !== '0' && !shownSoldOut(el, el.parentElement)) left.push(size);
    }
    const eu = wanted.map((size) => parseInt(size, 10));
    return left.length > 0 && eu.every((size) => size >= 39 && left.every((one) => one < size - 35 || one > size - 32 + 0.5));
  }

  /** Whether an element, or something between it and the list it is in, is shown as sold out. */
  function shownSoldOut(el, top, orDisabled = true) {
    const input = el.localName === 'label' ? el.control ?? null : null;
    const nodes = input ? [input] : [];
    for (let node = el; node && node !== top; node = node.parentElement) nodes.push(node);
    return nodes.some((node) => {
      if (orDisabled && (node.disabled || node.hasAttribute('disabled') || node.getAttribute('aria-disabled') === 'true')) return true;
      const names = [...node.classList, node.dataset?.testid ?? ''];
      // "disabled:opacity-50" only says how it would look.
      if (names.some((name) => (!name.includes(':') && NO_STOCK_NAME.test(name) && (orDisabled || !/disabled/i.test(name))) || /^(?:[a-z]{1,3}:)?line-through$/.test(name))) return true;
      if (/line-through/.test(node.getAttribute('style') ?? '') || /^(del|s|strike)$/.test(node.localName)) return true;
      if (NO_STOCK.test(`${node.getAttribute('title') ?? ''} ${node.getAttribute('aria-label') ?? ''}`)) return true;
      const style = node.ownerDocument.defaultView?.getComputedStyle(node);
      return Boolean(style && (/line-through/.test(style.textDecorationLine) || (orDisabled && style.cursor === 'not-allowed')));
    });
  }

  /** The sizes to choose from, as buttons, options or links, however the shop builds them. */
  function pickerSizes(doc) {
    const ELSEWHERE = 'table, dl, header, footer, nav, aside, script, style, [class*="filter"], [class*="review"], [class*="rating"], [class*="related"], [class*="recommend"], [class*="upsell"], [class*="cross-sell"]';
    const entries = [];
    for (const el of doc.body?.querySelectorAll('*') ?? []) {
      let own = '';
      for (const child of el.childNodes) if (child.nodeType === 3) own += child.data;
      own = own.replace(/\s+/g, ' ').trim();
      if (!own && el.matches('button, a, [role="radio"], [role="option"]')) own = (el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '').trim();
      // Some buttons show "8" and say "UK 8" when pointed at.
      const hint = /^\d{1,2}(?:[.,]5)?$/.test(own) && ['title', 'aria-label', 'data-original-title', 'data-bs-original-title'].map((name) => el.getAttribute(name)).find((given) => /^uk\s*\d/i.test(given ?? ''));
      if (hint) own = hint;
      if (!/\d/.test(own) || own.length > 60) continue;
      inTime();
      // Without the price and the stock some shops add: "42 - € 90 - uitverkocht".
      const soldOut = NO_STOCK.test(own);
      const label = own.replace(/\s*[-–|(:]*\s*(?:€|\$|£).*$/, '').replace(NO_STOCK, '').replace(/[\s\-–|(:]+[)\s]*$/, '');
      const sizes = euSizes(label);
      if (sizes.length && !el.closest(ELSEWHERE)) entries.push({ el, sizes, soldOut });
    }
    // The list around a size is the nearest element that holds another one too.
    const inside = new Map();
    for (const { el, sizes } of entries) {
      for (let node = el.parentElement, i = 0; node && i < 8; node = node.parentElement, i++) {
        if (!inside.has(node)) inside.set(node, new Set());
        sizes.forEach((size) => inside.get(node).add(size));
      }
    }
    const groups = new Map();
    const sure = new Set();
    for (const entry of entries) {
      let top = entry.el.parentElement;
      while (top && inside.has(top) && inside.get(top).size < 2) top = top.parentElement;
      if (!top || !inside.has(top)) continue;
      if (!groups.has(top)) groups.set(top, new Map());
      let item = entry.el;
      while (item.parentElement !== top) item = item.parentElement;
      const said = item.textContent.slice(0, 400);
      const available = entry.soldOut || shownSoldOut(entry.el, top) ? false : IN_STOCK.test(said) && !NO_STOCK.test(said) ? true : null;
      if (available === false && (entry.soldOut || shownSoldOut(entry.el, top, false))) sure.add(top);
      entry.sizes.forEach((size) => mergeSize(groups.get(top), size, available));
    }
    const named = (el) => {
      for (let node = el, i = 0; node && i < 4; node = node.parentElement, i++) {
        if (SIZE_WORD.test([node.id, node.getAttribute('class'), node.getAttribute('name'), node.getAttribute('aria-label'), node.dataset?.testid, node.dataset?.label].join(' '))) return true;
      }
      return false;
    };
    // Loose numbers only count as sizes when there are several, or when the page calls them sizes.
    // A list that is disabled as a whole can be waiting for a colour to be chosen.
    for (const [top, sizes] of groups) if (!sure.has(top) && [...sizes.values()].every((available) => available === false)) for (const size of sizes.keys()) sizes.set(size, null);
    const lists = [...groups].filter(([top, sizes]) => sizes.size >= 3 || (sizes.size === 2 && named(top)));
    const heading = doc.querySelector('h1');
    const [, first] = lists.find(([top]) => !heading || heading.compareDocumentPosition(top) & 4) ?? lists[0] ?? [];
    if (!first) return new Map();
    // The same list can be there twice, for a phone and for a large screen.
    const key = (sizes) => [...sizes.keys()].sort().join();
    const sizes = new Map(first);
    for (const [, other] of lists) if (other !== first && key(other) === key(first)) for (const [size, available] of other) if (available === false && sizes.get(size) == null) sizes.set(size, false);
    // Marks on some sizes tell that the others can be bought.
    if ([...sizes.values()].includes(false)) for (const [size, available] of sizes) if (available === null) sizes.set(size, true);
    return sizes;
  }

  /** Adds what the page itself tells about the wanted size, when the shop's data doesn't. */
  function checkSize(doc, url, result, wanted) {
    if (result.status !== 'ok' || result.sizeSeen || !wanted.length) return result;
    if (/(^|\.)amazon\./.test(new URL(url).hostname)) {
      // An address at Amazon is of one size.
      const chosen = [...doc.querySelectorAll('#variation_size_name .selection, #native_dropdown_selected_size_name option:checked, #inline-twister-expanded-dimension-text-size_name, #productTitle')]
        .flatMap((el) => euSizes(el.id === 'productTitle' ? textOf(el).match(/\b\d{2}(?:[.,]\d+|\s[12]\/3)?\s*eur?\b/i)?.[0] : textOf(el)));
      if (!chosen.length) {
        // The page lists every address of this product with its size.
        const asin = url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/)?.[1];
        for (const script of asin ? doc.querySelectorAll('script:not([src])') : []) {
          const list = script.textContent.match(/"dimensionValuesDisplayData"\s*:\s*\{[^{}]*\}/)?.[0];
          const values = list?.match(new RegExp(`"${asin}"\\s*:\\s*\\[([^\\]]*)\\]`))?.[1] ?? '';
          for (const [, value] of values.matchAll(/"([^"]*)"/g)) chosen.push(...euSizes(value));
        }
      }
      return chosen.length && accepted(wanted, chosen).includes(chosen[0]) ? { ...result, sizeSeen: true } : result;
    }
    const sizes = [magentoSizes, wooSizes, scriptSizes, pickerSizes].map((read) => read(doc)).find((found) => found.size);
    if (!sizes) {
      if (farFromWanted(doc, wanted)) return { status: 'soldout', reason: 'size', source: result.source };
      // A page for one size names it in the heading.
      const single = textOf(doc.querySelector('h1') ?? doc.createElement('p')).match(/\beur?\s*\d{2}(?:[.,]\d+|\s[12]\/3)?|\b\d{2}(?:[.,]\d+|\s[12]\/3)?\s*eur?\b/i);
      return single && wanted.includes(normalizeSize(single[0])) ? { ...result, sizeSeen: true } : result;
    }
    const stock = accepted(wanted, [...sizes.keys()]).filter((size) => sizes.has(size)).map((size) => sizes.get(size));
    if (stock.includes(true)) return { ...result, sizeSeen: true };
    if (stock.includes(null)) return { ...result, sizeListed: true };
    return { status: 'soldout', reason: 'size', source: result.source };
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
    const texts = elements.map((el) => (at ? el.getAttribute(at[2]) : textOf(el)));
    const prices = distinct(texts.map(at ? structuredPrice : parsePrice).filter(Boolean));
    if (!prices.length) return { status: 'selector', reason: 'noprice' };
    if (prices.length > 1) return { status: 'selector', reason: 'several' };
    return { status: 'ok', price: prices[0], currency: parseCurrency(texts.join(' ')) };
  }

  function microdata(doc) {
    const PRODUCT = '[itemtype*="schema.org/Product"]';
    const products = [...doc.querySelectorAll(PRODUCT)].filter((el) => !el.parentElement?.closest(PRODUCT));
    // A row of other products can come first; the page's own product holds the heading.
    const product = products.length > 1 ? products.find((el) => el.querySelector('h1')) : products[0];
    if (!product) return products.length ? [{ price: null, foreign: true }] : [];
    const own = (el) => el.closest(PRODUCT) === product;
    const read = (el) => el && (el.getAttribute('content') ?? el.getAttribute('href') ?? textOf(el));
    const first = (el, name) => {
      inTime();
      // Its own offer first, then the one around it.
      for (let offer = el.closest('[itemtype*="Offer"]'); offer && product.contains(offer); offer = offer.parentElement?.closest('[itemtype*="Offer"]')) {
        const named = offer.querySelector(`[itemprop="${name}"]`);
        if (named) return named;
      }
      return [...product.querySelectorAll(`[itemprop="${name}"]`)].find((other) => own(other) && !other.closest('[itemtype*="Offer"]'));
    };
    return [...product.querySelectorAll('[itemprop="price"]')].filter(own).map((el) => ({
      price: structuredPrice(read(el)),
      currency: read(first(el, 'priceCurrency')) ?? null,
      available: availability(read(first(el, 'availability'))),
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
      available: availability(stock),
      range: false,
      url: null,
    }];
  }

  const looksBlocked = (doc) =>
    /just a moment|access denied|attention required|captcha|robot (check|challenge|verification|or human)|human or robot|not a robot|are you (a )?(human|robot)|pardon our interruption|security check/i.test(doc.title || '') ||
    Boolean(doc.querySelector('form[action*="validateCaptcha"], #challenge-form, #challenge-running, iframe[src*="captcha-delivery"]'));

  /**
   * @param {Document} doc
   * @param {{url: string, sizes?: string, rule?: {price?: string, soldOut?: string}}} options
   * @returns {{status: 'ok'|'soldout'|'ambiguous'|'selector'|'none'|'blocked', price?: number,
   *   currency?: string|null, source?: string, sizeSeen?: boolean, reason?: string}}
   */
  function extract(doc, options) {
    deadline = Date.now() + MAX_MS;
    try {
      return read(doc, options);
    } catch (error) {
      console.warn(error);
      return { status: 'none' };
    } finally {
      deadline = Infinity;
    }
  }

  function read(doc, options) {
    const wanted = parseSizes(options.sizes);
    ukSizes = wanted.length ? readUkSizes(doc) : new Map();
    bareUk = ukSizes.size > 0 && [...doc.querySelectorAll('tr')].slice(0, 300).some((row) => row.children.length === 2 && SIZE_WORD.test(row.children[0].textContent.slice(0, 200)) && row.children[1].textContent.trim() === 'UK');
    const result = checkSize(doc, options.url, readPrice(doc, options, wanted), wanted);
    // Another look in a tab may show the sizes.
    return result.status === 'ok' && wanted.length && !result.sizeSeen && !result.sizeListed ? { ...result, sizeUnknown: true } : result;
  }

  function readPrice(doc, { url, rule = {} }, wanted) {
    const blocks = [...doc.querySelectorAll('script[type="application/ld+json" i]')].map((el) => el.textContent);
    const heading = textOf(doc.querySelector('h1') ?? doc.createElement('p'));
    const structured = { ...choose(jsonLdOffers(blocks, url, heading), wanted, url), source: 'json-ld' };

    if (rule.soldOut) {
      try {
        if (doc.querySelector(rule.soldOut)) return { status: 'soldout', source: 'selector' };
      } catch {
        return { status: 'selector', reason: 'invalid' };
      }
    }
    if (rule.price) {
      // The shop's own data still knows best whether the wanted size can be bought. For the rest, a
      // sold-out selector in Shops goes first, so that wrong data can be repaired there.
      if (structured.status === 'soldout' && (!rule.soldOut || structured.sizeSeen || structured.reason === 'size')) return structured;
      const read = readSelector(doc, rule.price);
      if (read.status !== 'ok' && looksBlocked(doc)) return { status: 'blocked' };
      return { ...read, source: 'selector', sizeSeen: Boolean(structured.sizeSeen) };
    }
    // Several products, and no telling which one is this page's: another source may know.
    let unclear = null;
    if (structured.reason === 'products') unclear = structured;
    else if (structured.status !== 'none') return seenInTheme(doc, url, structured, 'json-ld') ?? structured;
    for (const [source, read] of [['microdata', microdata], ['meta', metaOffers]]) {
      const found = choose(read(doc), wanted, url);
      if (found.reason === 'products') unclear ??= { ...found, source };
      else if (found.status !== 'none') return seenInTheme(doc, url, found, source) ?? { ...found, source };
    }
    const found = platformPrice(doc, url);
    if (found.status !== 'none') return found;
    if (looksBlocked(doc)) return { status: 'blocked' };
    return unclear ?? found;
  }

  globalThis.DealWatchExtract = { extract, parsePrice, parseCurrency, normalizeSize, parseSizes, sizeFromName, jsonLdOffers, choose };
})();
