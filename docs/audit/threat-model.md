# Threat model

**Worth protecting:** the Notion token, the sites the user is logged in to, the home network, the correctness of prices in Notion, and the agent's access.

| Attacker | Boundary | Outcome of the audit |
|---|---|---|
| Malicious or careless shop page | page to `extract.js` | Text only, no scripts in a download, isolated world in a tab. Size, text and time are bounded |
| | redirect | Another site is reported, not read |
| | price and colour to Notion | Number checked against the known price; colour reduced to 30 plain characters |
| | page text to the agent | Boundaries in the skill |
| Malicious Notion row | link | Public https only; downloads without cookies |
| | selector | Reaches only `querySelectorAll` and `getAttribute`; only a price or a status comes back. A slow one can freeze the popup, see the report |
| | link in the popup | https only |
| Other website or extension | messages | Refused: sender id and page are checked |
| Compromised dependency | | None: no dependencies |

## Accepted

Whoever can write in Deals can make a tab with the user's cookies open a page, and learn a price-like number or a yes or no from it. Public names can lead to private addresses, and a redirect is seen only after it was followed. See [Technical decisions](../decisions.md).
