# Installation

For Chrome on a computer. Edge and Brave work the same way.

## 1. Make a Notion token

1. Open [notion.so/profile/integrations](https://www.notion.so/profile/integrations) and create an internal integration for your workspace. It needs to read, update and insert content.
2. Give it access to the databases **Deals** and **Shops**: in the integration's access settings, or on each database under **•••** → **Connections**.
3. Copy the token.

Treat the token like a password: whoever has it can read and change those databases.

## 2. Load the extension

1. On GitHub, click **Code** → **Download ZIP**, and extract it to a folder you keep. Chrome loads the extension from there every time.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder with `manifest.json`.
4. Pin **Deal Watch**, click it, paste the token and click **Connect to Notion**.

The first round starts within a minute. About 90 offers an hour is the most it checks, so a list of 380 takes four to five hours or more the first time, depending on how many offers come from the same shop.

## Updating

Replace the files in the folder and click the reload arrow on the extension's card in `chrome://extensions`.

## When something is wrong

- **A red "!" on the icon**: open the popup, it says what is wrong.
- **"Not found in Notion"**: the token has no access to that table, or a table or field was renamed. The names are in `lib/notion.js`.
- **An offer stays on "Selector nodig"**: the agent solves these; see the [skill](../.claude/skills/deal-watch/SKILL.md).
