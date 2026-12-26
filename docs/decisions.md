# Technical decisions

## An Android test app before moving the checks to a phone (2026-12-26)

A phone is always online and a computer isn't, so the checks may move there. The [test app](../android/README.md) first finds out how many shops can be read from an invisible WebView, also at night. It uses the owner's Android template and the extension's own `extract.js`. Rejected: GeckoView, which adds about 100 MB for its own browser engine, and making the WebView look like Chrome, because a shop that refuses it should be able to.

## Notion is the only link between agent and extension (2026-12-24)

Both read and write the same rows, each in its own fields. There is nothing to synchronise, and a closed browser is only a pause. Rejected: letting the agent hand offers to the extension directly, which needs a server or a message channel and gives two lists.

## The item price has its own field

`Prijs` is the total delivered to Belgium, which the agent works out in the cart. A product page only shows the item price, so the extension writes `Artikelprijs`. Writing both to one field would turn every free-shipping threshold into a false price change.

## Selectors per shop, and only where needed

Many shops publish their price as structured data for search engines, which survives a redesign better than CSS classes. The agent saves a selector only for shops where that fails, one row per domain. A selector that stops working is reported, never silently replaced by the automatic way, because it was added for a reason.

## Default selectors per platform, not per shop

`extract.js` knows where the standard themes of WooCommerce, Magento, PrestaShop, Shopify and Shopware put the price, taken from their published templates, and where Amazon and the skisport.be family put it. One entry covers many shops. They come last, after everything a shop states about itself, and give no price when they find a range or a "from" price. Selectors for one shop belong in Notion, where the agent can repair them without a new version.

## No price library

Looked at on 2026-12-24: PriceGhost, PriceBuddy, Discount Bandit and Mozilla's Price Wise. The first three are servers, and none has rules for the outdoor shops followed here. Price Wise scores a rendered page with a model trained on dollar prices, and has been unmaintained since 2019. PriceGhost and Discount Bandit did confirm where Amazon puts its price. No code was copied.

## Amazon without a main offer is sold out

When Amazon shows only "See all buying options", other sellers may still have the product, possibly used. The user counts this as sold out.

## Never guess

A page that names its colours counts with the cheapest colour in stock, and says which. Several other prices, a "from" price, another currency, or a price under half or over double the known one are not saved as the price. A missed deal comes back in the agent's list; a wrong price would hide in the report.

## Download first, tab second

A download is light and invisible. A tab runs the shop's scripts and passes as the normal visit it is, but shows for a few seconds. Chrome has no invisible tabs for extensions, so they go in a collapsed tab group. Rejected: a minimized window. Robot checks are reported, not solved.

## Sizes: say what was seen

A shop that keeps showing a price while your size is gone looks like a deal and isn't one. So a size counts as available only when the page marks others as sold out, or gives stock per size. A list without any marks is noted as such, and a list that is disabled as a whole can be waiting for a colour. There is no built-in table from UK to EU, as UK 8 is 42 at one brand and 42 2/3 at another.

## Access to all https sites

New shops arrive every day, and asking for permission per shop would stop the round each time. Links are limited to public https addresses, and a page that leads to another site is reported instead of read. This is a barrier, not a wall: a public name can still lead to a private address, and a redirect is only seen once it has been followed.

Downloads carry no cookies, so a row in Notion can't read a page the user is logged in to that way. A tab does have the cookies, as it is a normal visit. Whoever can write in Deals can therefore make the browser open a page there and learn a price from it; give access to Deals only to people and agents you trust.

## The house style of the other extensions

The popup reuses the Gmail Extension's stylesheet: Chrome's Material look, a tinted page with white cards, a line icon per row, a tinted bar for errors, automatic dark mode and six languages. Like that extension and Content's, it has no build step.
