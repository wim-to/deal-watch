# Architecture

```
manifest.json      permissions, worker, popup
background.js      the round: alarm, one batch at a time, popup orders
lib/notion.js      all Notion requests and field names
lib/check.js       opens one page: download first, background tab second
lib/update.js      what a result means for the offer in Notion
extract.js         finds the price in a page (also used by the agent)
offscreen.*        parses downloaded pages, as a service worker has no DOM
popup/             connect, pause, check now, recent checks
_locales/          six languages
tests/             unit tests, and browser.js for the whole extension (PART=1/2 and PART=2/2 side by side take half the time)
```

## A round

1. An alarm wakes the worker every minute. **Check now** runs rounds one after another in the worker until nothing is due, also with the popup closed, with 30 seconds of rest per shop. A Web Lock keeps two rounds from overlapping.
2. An offer that can't be read or saved now is left alone for 30 minutes, so it never holds up the others. Notion returns the offers that were never checked, or else those checked longest ago. After an update, offers on "Selector nodig" go first, once. Up to ten are taken, each from a different shop, and four are read side by side.
3. The page is downloaded without cookies and parsed offscreen, without running its scripts. When that gives no price, the page opens in a muted tab, in a collapsed tab group named Deal Watch, two at most at a time. The tab is read while images and ads still load, and closed after 20 seconds at most, so one shop can't hold up the rest.
4. `extract.js` looks in this order: the shop's selector from Shops, JSON-LD, microdata, meta tags, the standard themes of common platforms. With a selector, JSON-LD still decides whether the wanted size is sold out. When a shop's data gives a price and says nothing about stock, the theme's own sold-out and "from" labels are checked too.

   For the wanted size it reads the sizes in JSON-LD, then what Magento, WooCommerce and a few other shop systems keep in scripts, then the list of sizes on the page. A size is sold out when it is disabled, struck through or labelled so. UK sizes are only converted with the size table of the shop itself; a shop with nothing but sizes such as 11.5 left has no 42, whether those are UK or US. A download that gives a price without the stock of the size is followed by a tab, as many shops build the list with a script; if that fails, the price of the download stays.
5. `decide` turns the result into a status, and the offer is saved. `Prijs`, the agent's delivered total, is never written.

Notion holds the queue and the prices. The browser only keeps the token, the switch and the last 30 checks for the popup.
