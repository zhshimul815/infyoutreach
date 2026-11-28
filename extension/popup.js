/* infyOutreach Prospector popup: reads the active tab, extracts any emails
   visible on the page, and POSTs the prospect to the user's own instance. */
const $ = (id) => document.getElementById(id);

async function init() {
  const stored = await chrome.storage.local.get(["instance", "apikey", "list"]);
  if (stored.instance) $("instance").value = stored.instance;
  if (stored.apikey) $("apikey").value = stored.apikey;
  if (stored.list) $("list").value = stored.list;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) $("page").textContent = tab.title ? `${tab.title} — ${tab.url}` : tab.url;
}

async function extractEmails(tabId) {
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const text = document.body ? document.body.innerText : "";
        const found = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
        return [...new Set(found)].slice(0, 10);
      },
    });
    return result || [];
  } catch {
    return [];
  }
}

$("save").addEventListener("click", async () => {
  const instance = $("instance").value.trim().replace(/\/$/, "");
  const apikey = $("apikey").value.trim();
  const list = $("list").value.trim();
  const status = $("status");
  if (!instance || !apikey) {
    status.textContent = "Set your instance URL and API key first (Settings → API keys in infyOutreach).";
    return;
  }
  await chrome.storage.local.set({ instance, apikey, list });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) {
    status.textContent = "No active page to save.";
    return;
  }
  status.textContent = "Saving…";
  const emails = await extractEmails(tab.id);
  try {
    const res = await fetch(`${instance}/api/v1/prospects`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apikey}` },
      body: JSON.stringify({
        url: tab.url,
        title: tab.title || "",
        emails,
        email: emails[0],
        listName: list || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    status.textContent = data.email
      ? `Saved — contact ${data.email} added.`
      : "Saved as a link opportunity (no email found on the page).";
  } catch (e) {
    status.textContent = `Failed: ${e.message}`;
  }
});

init();
