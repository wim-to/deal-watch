# Findings

Four rounds and a code review. All confirmed by reproduction or by a reachable path in the code, unless marked SUSPECTED. Findings in rounds 2 to 4 include side effects of earlier fixes.

| # | Round | Area | Severity | Finding | File | Status |
|---|---|---|---|---|---|---|
| 1 | 1 | bugs | High | One offer that fails to read or save blocks the whole queue | `background.js` | FIXED |
| 2 | 1 | bugs | High | Another product's price is taken when a page describes several | `extract.js` | FIXED |
| 3 | 1 | bugs | High | Sold out by mistake when a shop lists its sizes on one offer | `extract.js` | FIXED |
| 4 | 1 | bugs | High | "Check now" ends at the first passing Notion error | `background.js` | FIXED |
| 5 | 1 | bugs | Medium | Unknown currencies counted as euros | `extract.js` | FIXED |
| 6 | 1 | bugs | Medium | Common wordings of "sold out" missed | `extract.js` | FIXED |
| 7 | 1 | bugs | Medium | "From" and member prices taken as the price | `extract.js` | FIXED |
| 8 | 1 | bugs | Medium | Microdata: first product on the page, and availability of another | `extract.js` | FIXED |
| 9 | 1 | bugs | Medium | Another wanted size ignored when the one in the address is sold out | `extract.js` | FIXED |
| 10 | 1 | bugs | Medium | "Pagina weg" for good after a single reading | `lib/check.js` | FIXED |
| 11 | 1 | bugs | Medium | "Weer op voorraad" gone at the next reading, before the agent sees it | `lib/update.js` | FIXED |
| 12 | 1 | bugs | Medium | Cents in their own element and attribute selectors misread | `extract.js` | FIXED |
| 13 | 1 | bugs | Medium | Data of an old account written after sign out | `background.js` | FIXED |
| 14 | 1 | bugs | Low | Server errors reported as "Selector nodig" | `lib/check.js` | FIXED |
| 15 | 1 | bugs | Low | Robot check recognised too broadly | `extract.js` | FIXED |
| 16 | 1 | bugs | Low | Some notations of sizes not understood | `extract.js` | FIXED |
| 17 | 1 | bugs | Low | Invisible character in a pasted token shown as no connection | `lib/notion.js` | FIXED |
| 18 | 1 | bugs | Low | One large shop holds up the others | `lib/notion.js` | FIXED |
| 19 | 1 | performance | Low | Two Notion requests a minute while nothing is due | `background.js` | WON'T FIX: light, and new offers are picked up at once |
| 20 | 1 | visual | Medium | Popup higher than Chrome's 600 px with an error or while checking | `popup/popup.css` | FIXED |
| 21 | 1 | visual | Medium | Keyboard focus lost at every new check | `popup/popup.js` | FIXED |
| 22 | 1 | visual | Low | Stray divider above the empty list | `popup/popup.css` | FIXED |
| 23 | 1 | security | High | Downloads carry the cookies of logged-in sites | `lib/check.js` | FIXED for downloads; tabs accepted, see residual risks |
| 24 | 1 | security | High | Agent skill does not treat page text as data | `SKILL.md` | FIXED |
| 25 | 1 | security | Medium | A shop can redirect a visit with cookies to any site | `lib/check.js` | FIXED for downloads; tabs accepted, see residual risks |
| 26 | 1 | security | Medium | Router and intranet reachable by redirect or public name | `lib/check.js` | OPEN: names extended and docs corrected, see proposals |
| 27 | 1 | security | Medium | Slow pattern on very long text freezes the parser | `extract.js` | FIXED |
| 28 | 1 | security | Medium | A shop can put a file in Downloads through a tab | `lib/check.js` | OPEN: plain case fixed, see proposals |
| 29 | 1 | security | Low | Shop text reaches the agent as a colour name | `lib/update.js` | FIXED |
| 30 | 1 | security | Low | Size limit checked after the whole page is in memory | `lib/check.js` | FIXED |
| 31 | 1 | security | Low | Popup links to any kind of address | `popup/popup.js` | FIXED |
| 32 | 2 | bugs | High | Standard Magento: sold out saved as OK, "from" price as exact | `extract.js` | FIXED |
| 33 | 2 | bugs | Medium | One refused row ends "Check now" | `background.js` | FIXED |
| 34 | 2 | bugs | Medium | Sizes in Shopify names such as "42 / Black" missed | `extract.js` | FIXED |
| 35 | 2 | bugs | Medium | Tab reading rarely ends as "Te controleren" for a readable page | `lib/check.js` | OPEN, SUSPECTED: 3 of about 30 runs under load; cause not found, opening a tab is now retried |
| 36 | 2 | bugs | Medium | Another product's price when this page's product has none | `extract.js` | FIXED |
| 37 | 2 | bugs | Low | Tracking parameters hide the exact variant | `extract.js` | FIXED |
| 38 | 2 | bugs | Low | Microdata cents in their own element | `extract.js` | FIXED |
| 39 | 2 | bugs | Low | A partial list of variants counted as all sizes | `extract.js` | FIXED |
| 40 | 2 | bugs | Low | 42.5 not accepted for 42 2/3 (and 43.5 for 43 1/3) | `extract.js` | FIXED |
| 41 | 2 | bugs | Low | A Notion answer cut off halfway ends "Check now" | `lib/notion.js` | FIXED |
| 42 | 2 | security | Medium | Heading of very many elements freezes the extension | `extract.js` | FIXED |
| 43 | 2 | security | Low | Shops on one shared domain count as one site | `lib/check.js` | WON'T FIX: a shop can state any price on its own page anyway |
| 44 | 3 | bugs | Medium | A sold-out colour hidden by another colour in the wanted size | `extract.js` | FIXED |
| 45 | 3 | bugs | Medium | Names with two sizes read as one | `extract.js` | FIXED |
| 46 | 3 | bugs | Low | Price without any stock information saved as plain OK | `lib/update.js` | OPEN: proposal |
| 47 | 3 | bugs | Low | "Not in stock" read as in stock | `extract.js` | FIXED |
| 48 | 3 | bugs | Low | A review app's data hides the shop's own | `extract.js` | FIXED |
| 49 | 3 | bugs | Low | Old count shown after changing the interval | `background.js` | FIXED |
| 50 | 3 | security | Medium | A price such as 1e999 stops every round | `extract.js, lib/update.js` | FIXED |
| 51 | 3 | security | Medium | Large hostile data freezes or crashes the extension | `extract.js` | FIXED |
| 52 | 3 | security | Low | Slow pattern on a very long Maten text | `extract.js` | FIXED |
| 53 | review | bugs | Medium | Model names ending in a number lose their size | `extract.js` | FIXED |
| 54 | review | bugs | Medium | Link at the root of a site marked "Pagina weg" | `lib/check.js` | FIXED |
| 55 | review | bugs | Medium | Another variant stands in for a sold-out one without colours | `extract.js` | FIXED |
| 56 | review | bugs | Medium | Shops with a product per colour give no price | `extract.js` | FIXED |
| 57 | review | bugs | Medium | Currency on an outer AggregateOffer missed | `extract.js` | FIXED |
| 58 | review | bugs | Medium | Waiting room on another domain reported as another site | `lib/check.js` | FIXED |
| 59 | review | bugs | Medium | Price in heavily indented markup missed | `extract.js` | FIXED |
| 60 | review | bugs | Medium | 404 without text reported as unreachable | `lib/check.js` | FIXED |
| 61 | review | bugs | Medium | Old and new price side by side read as euros and cents | `extract.js` | FIXED |
| 62 | review | bugs | Medium | Some robot checks no longer recognised | `extract.js` | FIXED |
| 63 | review | bugs | Medium | "42-43 EU" read as 43 | `extract.js` | FIXED |
| 64 | 4 | bugs | Medium | Colour in the address lost when its size is not wanted | `extract.js` | FIXED |
| 65 | 4 | bugs | Medium | Price differences by size or width called a colour | `extract.js` | FIXED |
| 66 | 4 | bugs | Low | Sold out dropped when the data fits no product on the page | `extract.js` | WON'T FIX: needs three coincidences |
| 67 | 4 | bugs | Low | A single refused row shows no message | `background.js` | FIXED |
| 68 | 4 | security | Medium | A slow selector in Shops freezes the popup | `extract.js` | OPEN: needs write access to Deals, see proposals |
| 69 | 4 | security | Low | Deeply nested data exceeds the time limit | `extract.js` | FIXED |
| 70 | 4 | security | Low | Audit documents and README claimed slightly too much | `docs` | FIXED |

## Verified sound

- **Queue:** locks keep rounds from overlapping; a restarted worker goes on; every offer in a round is saved, set aside for 30 minutes, or left due.
- **Prices:** number formats, WooCommerce, Yoast and RankMath data, Shopify, PrestaShop, Shopware and Amazon pages in the tests. Large normal pages take under a quarter of a second.
- **Popup:** six languages, light and dark: no overflow, contrast of text at least 5.7 to 1, controls at least 3.2 to 1, everything reachable with the keyboard.
- **Token:** sent only to `api.notion.com`, not readable by websites, cleared at sign out.
- **Messages:** only this extension's own pages are heard; no external messaging, no web-accessible resources.
- **Shop pages:** no scripts run in a download; only a price, a status, a currency and a short colour name get through.
- **Repository:** no secrets in the files or the git history, no dependencies, no workflows.
