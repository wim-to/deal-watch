# Audit scope

Audited: Deal Watch 1.4.0 (commit b298c40), all five areas. Fixes are in 1.5.0.

**In scope:** the source in this repository, its git history, and the extension running in a local Chromium against a stand-in for Notion and stand-in shops with invented data.

**Out of scope:** `api.notion.com` with a real token, and every real webshop in the user's list. Also load testing, getting past robot checks, and anything destructive outside the test browser. Six real shop pages, saved earlier, were read offline to compare results.

The repository has no server, no cloud project, no dependencies and no CI workflows.
