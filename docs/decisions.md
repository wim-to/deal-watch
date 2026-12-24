# Technical decisions

## Notion is the only link between agent and extension (2026-12-24)

Both read and write the same rows, each in its own fields. There is nothing to synchronise, and a closed browser is only a pause. Rejected: letting the agent hand offers to the extension directly, which needs a server or a message channel and gives two lists.

## The item price has its own field

`Prijs` is the total delivered to Belgium, which the agent works out in the cart. A product page only shows the item price, so the extension writes `Artikelprijs`. Writing both to one field would turn every free-shipping threshold into a false price change.

## Selectors per shop, and only where needed

Many shops publish their price as structured data for search engines, which survives a redesign better than CSS classes. The agent saves a selector only for shops where that fails, one row per domain. A selector that stops working is reported, never silently replaced by the automatic way, because it was added for a reason.

## Default selectors per platform, not per shop

`extract.js` knows where the standard themes of WooCommerce, Magento, PrestaShop, Shopify and Shopware put the price, taken from their published templates. One entry covers many shops. They come last, after everything a shop states about itself, and give no price when they find a range or a "from" price. Selectors for one shop belong in Notion, where the agent can repair them without a new version.

## Never guess

Several different prices, a "from" price, another currency, or a price under half or over double the known one are not saved as the price. A missed deal comes back in the agent's list; a wrong price would hide in the report.

## Download first, tab second

A download is light and invisible. A tab runs the shop's scripts and passes as the normal visit it is, but shows for a few seconds. Chrome has no invisible tabs for extensions, so they go in a collapsed tab group. Rejected: a minimized window. Robot checks are reported, not solved.

## Access to all https sites

New shops arrive every day, and asking for permission per shop would stop the round each time. Links are limited to public https addresses, the same rule as in the Content extension, so a row in Notion can't point this browser at a router or an intranet.

## The house style of the other extensions

The popup reuses the Gmail Extension's stylesheet: Chrome's Material look, a tinted page with white cards, a line icon per row, a tinted bar for errors, automatic dark mode and six languages. Like that extension and Content's, it has no build step.
