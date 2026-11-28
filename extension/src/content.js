// Unforget inside ChatGPT, Claude and Gemini.
// 1. On the first message of a new chat, it adds a short "about me" block from your notebook (you can see and edit it).
// 2. It reads YOUR messages (never the AI's) for durable facts about you and saves new ones to your notebook.
// 3. A small button next to the composer adds the block by hand, or tells you to link the extension.
(() => {
  if (window.__unforget) return;
  window.__unforget = true;
  const host = location.hostname;
  const SITE = host.includes("claude.ai") ? {
    app: "claude", composer: 'div.ProseMirror[contenteditable="true"], [data-testid="chat-input"][contenteditable="true"], fieldset textarea', send: 'button[aria-label="Send message"], button[aria-label*="Send"]', user: '[data-testid="user-message"]',
  } : host.includes("gemini.google.com") ? {
    app: "gemini", composer: 'rich-textarea .ql-editor[contenteditable="true"], div.ql-editor[contenteditable="true"]', send: 'button.send-button, button[aria-label*="Send"]', user: "user-query .query-text, user-query",
  } : {
    app: "chatgpt", composer: '#prompt-textarea[contenteditable="true"], div#prompt-textarea, textarea#prompt-textarea, textarea[name="prompt"], form div.ProseMirror[contenteditable="true"]', send: 'button[data-testid="send-button"], #composer-submit-button, button[aria-label="Send message"], button[aria-label="Send prompt"]', user: '[data-message-author-role="user"]',
  };
  if (/localhost|127\.0\.0\.1/.test(host)) Object.assign(SITE, { app: "chatgpt" }); // test page

  const ask = (msg) => new Promise((res) => { try { chrome.runtime.sendMessage(msg, (r) => res(chrome.runtime.lastError ? { error: chrome.runtime.lastError.message } : r)); } catch (e) { res({ error: String(e) }); } });
  const $ = (s) => document.querySelector(s);
  const composer = () => $(SITE.composer);
  const textOf = (el) => (el ? ("value" in el && el.tagName === "TEXTAREA" ? el.value : el.innerText) : "").trim();
  const isNewChat = () => !document.querySelector(SITE.user);
  let injectedFor = null; // path of the chat we already filled
  let bypass = false;

  // ------------------------------------------------------------ putting text at the top of the composer
  function prepend(el, block) {
    el.focus();
    if (el.tagName === "TEXTAREA") {
      const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      proto.set.call(el, block + el.value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
    const sel = getSelection();
    const r = document.createRange();
    r.setStart(el, 0); r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r);
    const dt = new DataTransfer();
    dt.setData("text/plain", block);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
    if (!ev.defaultPrevented) document.execCommand("insertText", false, block);
    return textOf(el).includes(block.split("\n")[0].slice(0, 30));
  }
  function send() {
    const b = $(SITE.send);
    bypass = true;
    if (b && !b.disabled) b.click();
    else composer()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    setTimeout(() => (bypass = false), 400);
  }
  async function inject(force = false) {
    const el = composer();
    if (!el) return false;
    const prompt = textOf(el);
    if (prompt.startsWith("[About me")) return false;
    const r = await ask({ t: "context", prompt, app: SITE.app, force });
    if (!r?.block) { if (force) toast(r?.error === "not linked" || !status.linked ? "Link Unforget first: open unforget.fun/notebook" : "Nothing in your notebook yet"); return false; }
    const ok = prepend(el, r.block);
    if (ok) { injectedFor = location.pathname; toast(`Added ${r.n} ${r.n === 1 ? "thing" : "things"} about you`); }
    return ok;
  }

  // ------------------------------------------------------------ intercept the first send of a new chat
  async function maybeHold(e) {
    if (bypass || !status.linked || !status.auto) return;
    if (!isNewChat() || injectedFor === location.pathname) return;
    const el = composer();
    if (!el || !textOf(el) || textOf(el).startsWith("[About me")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    injectedFor = location.pathname;
    await inject(false);
    setTimeout(send, 90);
  }
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.altKey) return;
    const el = composer();
    if (!el || !(e.target === el || el.contains(e.target))) return;
    maybeHold(e);
  }, true);
  document.addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest(SITE.send);
    if (b) maybeHold(e);
  }, true);

  // ------------------------------------------------------------ learn from your own messages
  const seen = new WeakSet();
  let batch = [];
  let timer = null;
  function scan() {
    document.querySelectorAll(SITE.user).forEach((n) => {
      if (seen.has(n)) return;
      seen.add(n);
      let t = n.innerText || "";
      t = t.replace(/^\[About me[^\]]*\][\s\S]*?\n\n/, "");
      if (t.trim()) batch.push(t.trim());
    });
    if (batch.length && !timer) timer = setTimeout(flush, 2500);
  }
  async function flush() {
    timer = null;
    const texts = batch.splice(0, 30);
    if (!texts.length || !status.linked) return;
    const r = await ask({ t: "facts", texts, app: SITE.app });
    if (r?.saved) { status.count += r.saved; paint(); toast(`Saved ${r.saved} new ${r.saved === 1 ? "thing" : "things"} to your notebook`); }
  }
  let first = true;
  new MutationObserver(() => { if (first) { first = false; document.querySelectorAll(SITE.user).forEach((n) => seen.add(n)); } scan(); placeButton(); }).observe(document.body, { childList: true, subtree: true });

  // ------------------------------------------------------------ the little button + toast
  let status = { linked: false, count: 0, auto: true };
  const btn = document.createElement("button");
  btn.className = "unforget-btn";
  btn.type = "button";
  btn.title = "Unforget: add what your AI should know about you";
  btn.innerHTML = '<svg viewBox="0 0 15 7" width="22" height="10" shape-rendering="crispEdges"><g fill="#ff7657"><rect x="6.08" y="0.08" width="0.84" height="0.84"/><rect x="7.08" y="0.08" width="0.84" height="0.84"/><rect x="8.08" y="0.08" width="0.84" height="0.84"/><rect x="5.08" y="1.08" width="0.84" height="0.84"/><rect x="9.08" y="1.08" width="0.84" height="0.84"/><rect x="5.08" y="2.08" width="0.84" height="0.84"/><rect x="9.08" y="2.08" width="0.84" height="0.84"/><rect x="6.08" y="3.08" width="0.84" height="0.84"/><rect x="8.08" y="3.08" width="0.84" height="0.84"/><rect x="0.08" y="4.08" width="0.84" height="0.84"/><rect x="7.08" y="4.08" width="0.84" height="0.84"/><rect x="14.08" y="4.08" width="0.84" height="0.84"/><rect x="1.08" y="5.08" width="0.84" height="0.84"/><rect x="2.08" y="5.08" width="0.84" height="0.84"/><rect x="6.08" y="5.08" width="0.84" height="0.84"/><rect x="8.08" y="5.08" width="0.84" height="0.84"/><rect x="12.08" y="5.08" width="0.84" height="0.84"/><rect x="13.08" y="5.08" width="0.84" height="0.84"/><rect x="3.08" y="6.08" width="0.84" height="0.84"/><rect x="4.08" y="6.08" width="0.84" height="0.84"/><rect x="5.08" y="6.08" width="0.84" height="0.84"/><rect x="9.08" y="6.08" width="0.84" height="0.84"/><rect x="10.08" y="6.08" width="0.84" height="0.84"/><rect x="11.08" y="6.08" width="0.84" height="0.84"/></g></svg><span></span>';
  btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (!status.linked) window.open(LINK_URL, "_blank"); else inject(true); });
  function paint() { btn.querySelector("span").textContent = status.linked ? String(status.count) : "link"; btn.classList.toggle("off", !status.linked || !status.auto); }
  function placeButton() {
    const el = composer();
    if (!el) return;
    if (btn.isConnected && btn.dataset.for === location.pathname) return;
    btn.dataset.for = location.pathname;
    document.body.appendChild(btn);
    const pos = () => { const c = composer(); if (!c) return; const r = c.getBoundingClientRect(); btn.style.top = `${Math.max(8, r.top - 40 + scrollY)}px`; btn.style.left = `${r.left + 4}px`; };
    pos();
    clearInterval(placeButton.t); placeButton.t = setInterval(pos, 1000);
  }
  let toastEl = null;
  function toast(t) {
    toastEl?.remove();
    toastEl = document.createElement("div");
    toastEl.className = "unforget-toast";
    toastEl.textContent = t;
    document.body.appendChild(toastEl);
    setTimeout(() => toastEl?.remove(), 2600);
  }
  const LINK_URL = "__SITE__/notebook";
  ask({ t: "status" }).then((s) => { if (s && !s.error) status = s; paint(); placeButton(); });
  chrome.storage?.onChanged?.addListener(() => ask({ t: "status" }).then((s) => { if (s && !s.error) { status = s; paint(); } }));
})();
