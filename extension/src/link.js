// Runs on the Unforget website only: lets the notebook page hand its key to this extension when you click "Connect".
document.documentElement.dataset.unforgetExt = "1";
const say = (data) => window.postMessage({ unforget: data.unforget, ...data }, location.origin);
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin || !e.data || typeof e.data !== "object") return;
  if (e.data.unforget === "ping") say({ unforget: "ext-ready" });
  if (e.data.unforget === "link" && typeof e.data.key === "string") {
    chrome.runtime.sendMessage({ t: "link", key: e.data.key }, (r) => say({ unforget: r?.ok ? "ext-linked" : "ext-error", count: r?.count, error: r?.error }));
  }
});
say({ unforget: "ext-ready" });
