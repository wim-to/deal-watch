# Audit report, Deal Watch 1.5.0

Rounds were repeated until two in a row found nothing High or Critical.

| Round | Critical | High |
|---|---|---|
| 1 | 0 | 6 |
| 2 | 0 | 1 |
| 3 | 0 | 0 |
| 4 | 0 | 0 |

| Severity | Fixed | Open | Won't fix |
|---|---|---|---|
| Critical | 0 | 0 | 0 |
| High | 7 | 0 | 0 |
| Medium | 34 | 4 | 0 |
| Low | 21 | 1 | 3 |

Every finding with its status: [findings.md](findings.md).

## What was wrong

The serious problems: one bad page or row could stop all checking, "Check now" gave up at the first hiccup, a price could come from another product, shoes were called sold out by mistake, sold-out products in standard Magento shops were saved as OK, and downloads carried the cookies of sites the user is logged in to.

## Proposals

These change what the user notices or add a permission, so they need a decision.

1. **Say when stock is unknown.** A shop that gives a price and nothing about stock now gets a plain "OK". A note in `Controledetail` would be more honest, and would appear on many offers.
2. **Block redirects to private addresses and downloads from tabs** with Chrome's `declarativeNetRequest`. Needs an extra permission.
3. **Refuse slow selectors from Shops**, for example long ones or those with `~` and `:has()`. Some shops may need one of those.

## Residual risks

- Prices are read from pages that are all built differently, so some will be missed or wrong. The extension reports doubt instead of guessing.
- Whoever can write in Deals can make a tab with the user's cookies open a page and learn a price-like number or a yes or no from it, or slow the extension down with a selector. Give access only to people and agents you trust.
- A redirect is seen only after it was followed, and a public name can lead to a private address.
- The skill's boundaries are instructions to the agent, not a technical barrier.
- Not checked: real shops and Notion with a real token.

## Gate

| Check | 1.4.0 | 1.5.0 |
|---|---|---|
| `npm test` | 24 of 24 | 45 of 45 |
| `npm run test:browser` | 33 of 33 offers | 49 of 49 offers |
| Extension at Chrome's popup limit (600 px) | 612 to 720 px with an error | 600 px at most |
| gitleaks | no leaks | no leaks |
| Semgrep | 1 false positive | same false positive |
