# Deal Watch

A Chrome extension that rereads the prices of the offers in a Notion database and writes changes back, so an AI agent only has to find new offers and report.

## Documentation
| | |
|---|---|
| [Installation](docs/installation.md) | Notion token, loading the extension, updating |
| [Architecture](docs/architecture.md) | How a price gets from a shop to Notion |
| [Technical decisions](docs/decisions.md) | Trade-offs and what was rejected |
| [Android test app](android/README.md) | Tries out whether a phone can do the checks instead |
| [Agent skill](.claude/skills/deal-watch/SKILL.md) | What the agent does in its recurring round, how to set it up, and the meaning of every Notion field |

## What it does

- Every minute it takes up to ten offers from Notion, each from another shop, that are due. You choose how often a price is reread, from every 6 hours to every week.
- It reads the price from the data shops publish for search engines, from the standard layout of Amazon, WooCommerce, Magento, PrestaShop, Shopify and Shopware, or with a CSS selector the agent saved for that shop.
- For shoes it follows the wanted sizes: a pair that is sold out in your size counts as sold out, where the shop says so.
- It never guesses. Several prices, another currency or an unlikely jump are left for the agent to look at.
- The popup shows the last checks and what is left, pauses checking and works through the list at once, in English, Dutch, French, German, Spanish and Italian.

It works while Chrome is open. Some shops only show their price in a real page; for those a tab opens in a collapsed tab group and closes by itself.

## Development

Plain JavaScript, no build step and no dependencies.

```bash
npm test
```

The whole extension in Chromium, against a stand-in for Notion and over twenty kinds of shops (needs Playwright and openssl):

```bash
npm run test:browser
```

## Privacy

No server and no analytics. The extension talks to Notion and to the shops in your own list, first without cookies, and in a tab as a normal visit when that isn't enough. The Notion token stays in this browser's local storage and is not readable by websites. Access to all https sites is needed because the agent keeps adding new shops; the extension only opens addresses in your list, and where those redirect to.
