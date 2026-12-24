# Threat model

**Worth protecting:** the Notion token, the sites the user is logged in to, the home network, the correctness of prices in Notion, and the agent's access.

| Attacker | Boundary | Outcome of the audit |
|---|---|---|
| Malicious or careless shop page | page to `extract.js` | Text only, no scripts in a download, isolated world in a tab. Amount of text, size and time are bounded (S5, S6) |
| | redirect | Another site is reported, not read (S3) |
| | price and colour to Notion | Number checked against the known price; colour reduced to 30 plain characters (S7) |
| | page text to the agent | Boundaries in the skill (S2) |
| Malicious Notion row | link | Public https only; downloads without cookies (S1, S4) |
| | selector | Reaches only `querySelectorAll` and `getAttribute`; only a price or a status comes back |
| | link in the popup | https only (S9) |
| Other website or extension | messages | Refused: sender id and page are checked |
| Compromised dependency | | None: no dependencies |

## Accepted

Whoever can write in Deals can make a tab with the user's cookies open a page, and learn a price-like number or a yes or no from it. Public names can lead to private addresses, and a redirect is seen only after it was followed. See [Technical decisions](../decisions.md).
