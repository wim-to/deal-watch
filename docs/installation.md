# Installation

For Chrome on a computer. Edge and Brave work the same way.

## 1. Make a Notion token

1. Open [notion.so/profile/integrations](https://www.notion.so/profile/integrations) and create an internal integration for your workspace. It only needs to read and update content.
2. Give it access to the database **Deals**: in the integration's access settings, or on the database under **•••** → **Connections**.
3. Copy the token.

Treat the token like a password: whoever has it can read and change that database.

## 2. Load the extension

1. On GitHub, click **Code** → **Download ZIP**, and extract it to a folder you keep. Chrome loads the extension from there every time.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder with `manifest.json`.
4. Pin **Deal Watch**, click it, paste the token and click **Connect to Notion**.

The first round starts within a minute. A list of 380 offers takes about 40 minutes at best the first time, and longer when many offers come from the same shop or need a tab. You can close the browser or the laptop at any moment; it continues where it was.

**How often** in the popup sets how often a price is reread. **Check now** works through everything that is due at once, also with the popup closed.

## 3. Schedule the discovery

Give your AI agent the [skill](../.claude/skills/deal-watch/SKILL.md) and ask it to set up Deal Watch. It asks how often to look for new offers and creates the recurring task.

## Updating

Replace the files in the folder and click the reload arrow on the extension's card in `chrome://extensions`.

## When something is wrong

- **A red "!" on the icon**: open the popup, it says what is wrong.
- **"Not found in Notion"**: the token has no access to that table, or a table or field was renamed. The names are in `lib/notion.js`.
- **An offer stays on "Selector nodig"**: the agent solves these; see the [skill](../.claude/skills/deal-watch/SKILL.md).
