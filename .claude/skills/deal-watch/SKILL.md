---
name: deal-watch
description: Run the daily Deal Watch round - find new webshop offers for the products in the Notion database Deals, fix shops the browser extension can't read by finding a CSS selector for the price, and report price changes. Use for the scheduled deal check, "find new deals", "check the deals", "fix the selectors", "zoek nieuwe aanbiedingen", "check de deals", "wat is er in prijs gedaald".
---

# Who does what

The browser extension in this repository rereads the price of every known offer about once a day, on the user's own computer. The agent does what needs judgement: finding offers, confirming them, repairing what the extension can't read, and reporting. Leave routine price checks to the extension.

Notion is the only link between the two:

- **Producten** (database Deals): what to look for. `Variant` describes the accepted version, `Maten` lists the accepted EU sizes, separated by commas; empty means size doesn't matter.
- **Aanbiedingen** (database Deals): one row per product page.
- **Shops**: how to read a shop, only for shops where the automatic way fails.

| Field in Aanbiedingen | Written by | Meaning |
| --- | --- | --- |
| `Aanbieding`, `Product`, `Link` | agent | Title, relation to the product, address of the product page |
| `Prijs` | agent | Total delivered to Belgium, VAT and shipping included |
| `Geverifieerd` | agent | Ticked when variant, size, stock and that total were confirmed on the site |
| `Artikelprijs`, `Vorige artikelprijs`, `Prijs gewijzigd op` | extension | Price on the page without shipping, the one before it, and when it changed |
| `Laatst gecontroleerd`, `Controle`, `Controledetail` | extension | When it last looked, the outcome, and the reason |

Only webshops are in scope, not second-hand marketplaces.

# The round

## 1. Repair

Go through every offer whose `Controle` needs attention (view "Werk voor agent"). Group them by shop, as one fix usually covers all offers of a shop.

- **Selector nodig**: find a selector, see below.
- **Te controleren**: open the page and read `Controledetail`.
  - The price is right after all: put it in `Artikelprijs` yourself. When it replaces another price, also fill in `Vorige artikelprijs` and `Prijs gewijzigd op`.
  - The price was misread: the shop needs a selector.
  - The shop charges another currency: work out `Prijs` in euros yourself.
- **Geblokkeerd**: check the offer by hand in this round. Leave the shop's robot check alone.
- **Pagina weg**: when the product moved, correct `Link`. Otherwise name it in the report as an offer to remove.

After a fix, clear `Laatst gecontroleerd` and `Controle` on the affected offers. The extension then takes them first.

This step is done when every offer in the view was fixed or is named in the report with the reason.

## 2. Discover

Search for new shops and new product pages for every product. Before adding one, confirm on the page that it is the exact model and variant, that an accepted size can be bought, and that the shop delivers to Belgium. Skip pages whose address is already in `Link`; ignore tracking parameters when comparing, but keep parameters that select a colour or size.

Leave the extension's fields empty on a new offer.

For a shop that isn't among the offers yet, also test whether its price can be read, and add it to Shops when it can't.

## 3. Report

Report offers whose `Prijs gewijzigd op` is since the last report, new offers, and offers that came back in stock (`Controledetail` says "Weer op voorraad"). Lead with the cheapest confirmed delivered price per product.

`Artikelprijs` has no shipping in it. When it changed, work out the delivered total again, update `Prijs`, and only then compare shops. Present an offer without `Geverifieerd` as unconfirmed.

# Finding a price selector

First test whether one is needed. Run the contents of `extract.js` from this repository in the product page, then:

```js
DealWatchExtract.extract(document, { url: location.href, sizes: '42, 42 2/3', rule: {} })
```

`status: 'ok'` with the right price means the shop needs no row in Shops. Otherwise find a selector and test it the same way, with `rule: { price: '…', soldOut: '…' }`.

A good price selector:

- matches the current price only, not the crossed-out price, a price per instalment, or prices of recommended products;
- hangs on something with a meaning, such as `[data-testid="price"]`, `[itemprop="price"]` or `#product .price--current`, as generated class names (`.css-1x2y3z`) change with every release;
- gives the right price on two product pages of the shop, one of them discounted when there is one.

Save one row per domain in Shops:

- `Domein`: without `www.`, for example `amazon.de`. Each country domain is a shop of its own.
- `Prijsselector`: the CSS selector. To read an attribute, add it after an @: `meta[itemprop="price"]@content`.
- `Uitverkocht-selector`: optional; something that exists only when the product can't be bought.
- `Tabblad nodig`: tick it when the price is missing from the page's source and only appears once scripts have run.
