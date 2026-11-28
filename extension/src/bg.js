// Unforget background: holds your key, decrypts your notebook on this computer, talks to the API with ciphertext only.
import { derive, seal, open, relevant, contextBlock, normText, randomId, validKey, prettyKey, extractFacts } from "./core.js";
import { API } from "./config.js";

const get = (k) => chrome.storage.local.get(k);
const set = (o) => chrome.storage.local.set(o);
let keys = null;
async function k() {
  const { key } = await get("key");
  if (!key) return null;
  if (!keys || keys.key !== key) keys = { key, d: await derive(key) };
  return keys.d;
}
async function call(path, init = {}, app = "web") {
  const d = await k();
  if (!d) throw new Error("not linked");
  const r = await fetch(API + path, { ...init, headers: { "x-vault": d.vault, authorization: `Bearer ${d.auth}`, "x-app": app, "content-type": "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
async function pull(app) {
  const d = await k();
  const { mems = [], cursor = 0 } = await get(["mems", "cursor"]);
  const { items, now } = await call(`/api/items?since=${cursor}`, {}, app);
  const byId = new Map(mems.map((m) => [m.id, m]));
  for (const it of items) {
    if (it.deleted) { byId.delete(it.id); continue; }
    try { byId.set(it.id, { id: it.id, ...(await open(d.aes, it.blob)) }); } catch {}
  }
  const out = [...byId.values()];
  await set({ mems: out, cursor: now, pulledAt: Date.now() });
  return out;
}
async function mems(app, maxAge = 60_000) {
  const { mems = [], pulledAt = 0 } = await get(["mems", "pulledAt"]);
  if (Date.now() - pulledAt < maxAge) return mems;
  try { return await pull(app); } catch { return mems; }
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  (async () => {
    if (msg.t === "link") {
      if (!validKey(msg.key)) throw new Error("bad key");
      await set({ key: prettyKey(msg.key), mems: [], cursor: 0, pulledAt: 0 });
      keys = null;
      await call("/api/vault", { method: "POST", body: "{}" });
      const m = await pull("web");
      return { ok: true, count: m.length };
    }
    if (msg.t === "status") {
      const { key, mems = [], auto = true, saveFacts = true } = await get(["key", "mems", "auto", "saveFacts"]);
      return { linked: !!key, count: mems.length, auto, saveFacts };
    }
    if (msg.t === "settings") { await set(msg.patch); return { ok: true }; }
    if (msg.t === "unlink") { await chrome.storage.local.clear(); keys = null; return { ok: true }; }
    if (msg.t === "context") {
      const { key, auto = true } = await get(["key", "auto"]);
      if (!key || (!auto && !msg.force)) return { block: "" };
      const all = await mems(msg.app);
      const pick = relevant(all, msg.prompt || "", 8);
      if (pick.length) call("/api/read", { method: "POST", body: JSON.stringify({ n: pick.length }) }, msg.app).catch(() => {});
      return { block: contextBlock(pick), n: pick.length };
    }
    if (msg.t === "facts") {
      const { key, saveFacts = true } = await get(["key", "saveFacts"]);
      const facts = (msg.texts || []).flatMap((t) => (t.length < 1500 ? extractFacts(t) : []));
      if (!key || !saveFacts || !facts.length) return { saved: 0 };
      const d = await k();
      const all = await mems(msg.app, 5 * 60_000);
      const seen = new Set(all.map((m) => normText(m.text)));
      const fresh = facts.filter((f) => { const n = normText(f); if (!n || seen.has(n)) return false; seen.add(n); return true; }).slice(0, 10).map((text) => ({ id: randomId(8), text, src: msg.app, t: Date.now() }));
      if (!fresh.length) return { saved: 0 };
      const items = await Promise.all(fresh.map(async (m) => ({ id: m.id, blob: await seal(d.aes, { text: m.text, src: m.src, t: m.t }) })));
      await call("/api/items", { method: "PUT", body: JSON.stringify({ items }) }, msg.app);
      await set({ mems: [...all, ...fresh] });
      return { saved: fresh.length };
    }
    throw new Error("unknown message");
  })().then(reply, (e) => reply({ error: String(e.message || e) }));
  return true;
});
