# Baseline (1.4.0)

| Check | Result |
|---|---|
| `npm test` | 24 passed, 0 failed |
| `npm run test:browser` | 33 of 33 offers as expected |
| gitleaks, full history | no leaks |
| Semgrep, JavaScript, HTML and secrets rules | 1 result, false positive (`popup.js`, lookup in own constants) |
| Typecheck, lint, build | not present in this repository |
| OSV-Scanner, zizmor | not applicable: no dependencies, no workflows |

semgrep.dev was unreachable, so the public rule repository was used instead of the hosted rule sets.
