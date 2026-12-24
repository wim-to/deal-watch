# Inventory

## Screens

One popup, 360 px wide, also used as the options page. States: connect, connect with an error, no checks yet, checking, up to date, error. Six languages, light and dark.

## Orders to the worker

All go through `chrome.runtime.onMessage` in `background.js`, which accepts only this extension's own pages: `connect`, `checkNow`, `setEvery`, `enable`, `signOut`. The offscreen page takes HTML to parse from the worker only. There is no external messaging and there are no web-accessible resources.

## Stored data

| Where | What |
|---|---|
| `storage.local`, trusted contexts only | Notion token, table references, switch, interval, last 30 checks, count, last problem |
| `storage.session` | shop rules, running state, shops at rest, skipped offers, open tabs |
| Notion | Aanbiedingen (written), Producten and Shops (read) |

Environment variables: none.

## Outbound requests

| To | With |
|---|---|
| `api.notion.com/v1` | the token |
| the address in `Link`, as a download | no cookies |
| the same address in a tab, when the download is not enough | cookies, as a normal visit |

## Untrusted input

Shop pages (HTML, JSON-LD, microdata, addresses after redirects, content type and size), Notion rows (links, selectors, sizes, titles), Notion error texts, the pasted token, and, for the agent, page text and Notion text.
