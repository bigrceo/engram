// Runs on the Engram website only: lets the notebook page hand its key to this extension when you click "Connect".
document.documentElement.dataset.engramExt = "1";
const say = (data) => window.postMessage({ engram: data.engram, ...data }, location.origin);
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin || !e.data || typeof e.data !== "object") return;
  if (e.data.engram === "ping") say({ engram: "ext-ready" });
  if (e.data.engram === "link" && typeof e.data.key === "string") {
    chrome.runtime.sendMessage({ t: "link", key: e.data.key }, (r) => say({ engram: r?.ok ? "ext-linked" : "ext-error", count: r?.count, error: r?.error }));
  }
});
say({ engram: "ext-ready" });
