# infyOutreach Prospector (browser extension)

Save the page you're looking at as an outreach prospect in your own
infyOutreach instance — the manual, human way to build a prospect list while
you browse (no scraping, no bulk harvesting).

## Install (unpacked)

1. Open `chrome://extensions` (or the equivalent in Brave/Edge/Arc).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this `extension/` folder.

## Use

1. In infyOutreach, go to **Settings → API keys** and create a key.
2. Click the extension icon, paste your instance URL and the API key, and
   optionally a list name.
3. On any page, click **Save this page**. The extension sends the page URL,
   title, and any email addresses visible on the page to
   `POST /api/v1/prospects`. If an email is found it becomes a contact (checked
   against the suppression list and verified like any import); the page is
   recorded as a link opportunity when a project is chosen in the API call.

Your instance URL and key are stored only in the browser's local extension
storage.
