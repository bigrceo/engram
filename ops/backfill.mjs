// One-time history for the agent economy index: every ERC-8004 agent on Robinhood Chain, its card, its reviews,
// and the USDG it paid or received over the last DAYS days. Reads the official RPC from this machine, caches what
// it read in .cache-backfill/ (a re-run pushes the same snapshot without re-reading), then pushes rows to the
// Worker (/api/admin/ingest). After that the Worker tails the chain on its own.
//   ADMIN_SECRET=… [ENGRAM_URL=…] [DAYS=30] [ONLY_CACHE=1] node ops/backfill.mjs
import fs from "fs";
import { IDENTITY, REPUTATION, USDG, T, decode, fetchCard } from "../core/agents.js";

const RPC = process.env.RPC || "https://rpc.mainnet.chain.robinhood.com";
const BASE = (process.env.ENGRAM_URL || "https://engram.qubit-web.workers.dev").replace(/\/$/, "");
const ADMIN = process.env.ADMIN_SECRET;
const DAYS = Number(process.env.DAYS || 30);
const ONLY_CACHE = !!process.env.ONLY_CACHE;
if (!ADMIN && !ONLY_CACHE) throw new Error("ADMIN_SECRET is required");
const CACHE = new URL("../.cache-backfill/", import.meta.url);
fs.mkdirSync(CACHE, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function cached(name, make) {
  const f = new URL(name, CACHE);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  const v = await make();
  fs.writeFileSync(f, JSON.stringify(v));
  return v;
}

async function rpc(method, params, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const j = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json()).catch((e) => ({ error: { message: e.message } }));
    if (!j.error) return j.result;
    if (/exceeds limit|spans|allowed/i.test(j.error.message)) { const e = new Error(j.error.message); e.split = true; throw e; }
    if (j.error.code === -32602 || /selectors|invalid/i.test(j.error.message)) throw new Error(j.error.message);
    await sleep(Math.min(30_000, 1500 * (i + 1)));
  }
  throw new Error(`${method} failed`);
}
const hex = (n) => "0x" + n.toString(16);
async function logsRange(filter, from, to, span) {
  const out = [];
  for (let lo = from; lo <= to; lo += span) {
    const hi = Math.min(to, lo + span - 1);
    try { out.push(...(await rpc("eth_getLogs", [{ ...filter, fromBlock: hex(lo), toBlock: hex(hi) }]))); }
    catch (e) { if (!e.split || span <= 1000) throw e; out.push(...(await logsRange(filter, lo, hi, Math.ceil(span / 8)))); }
  }
  return out;
}
async function post(path, body) {
  if (ONLY_CACHE) return { status: null };
  for (let i = 0; i < 6; i++) {
    const r = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${ADMIN}` }, body: JSON.stringify(body) }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok) return r.json();
    log("push retry", r.status, (await r.text()).slice(0, 160));
    await sleep(3000 * (i + 1));
  }
  throw new Error("push failed");
}

// ---- block clock (cached with the rest, so a re-run pushes the same snapshot)
const { head, headT, bps } = await cached("clock.json", async () => {
  const h = await rpc("eth_getBlockByNumber", ["latest", false]);
  const head = Number(BigInt(h.number)), headT = Number(BigInt(h.timestamp)) * 1000;
  const past = await rpc("eth_getBlockByNumber", [hex(head - 2_000_000), false]);
  return { head, headT, bps: 2_000_000 / ((headT - Number(BigInt(past.timestamp)) * 1000) / 1000) };
});
const clock = { b: head, t: headT, bps };
const atOf = (b) => Math.round(headT - ((head - b) / bps) * 1000);
log(`head ${head}, ${bps.toFixed(2)} blocks/s${ONLY_CACHE ? " (cache only, nothing pushed)" : ""}`);

// ---- registries (full history, address-filtered: big windows)
const reg = await cached("identity.json", () => logsRange({ address: IDENTITY }, 0, head, 9_000_000));
const rep = await cached("reputation.json", () => logsRange({ address: REPUTATION }, 0, head, 9_000_000));
const rows = decode([...reg, ...rep].sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex))));
for (const k of ["agents", "uris", "wallets", "fb"]) for (const r of rows[k]) r.at = atOf(r.block);
log(`${new Set(rows.agents.map((a) => a.id)).size} agents, ${rows.wallets.length} wallet links, ${rows.fb.length} reviews, ${rows.revoked.length} revoked`);

// ---- agent cards (name, description, image) from the latest URI of each agent
const lastUri = new Map();
for (const a of rows.agents) if (a.uri) lastUri.set(a.id, a.uri);
for (const u of rows.uris) lastUri.set(u.id, u.uri);
const meta = await cached("cards.json", async () => {
  const out = [], ids = [...lastUri.keys()];
  let k = 0;
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (k < ids.length) {
      const id = ids[k++];
      const m = await fetchCard(lastUri.get(id)).catch(() => null);
      out.push(m ? { id, ...m } : { id, failed: true });
    }
  }));
  return out;
});
log(`${meta.filter((m) => !m.failed).length} of ${meta.length} agent cards read`);

// ---- USDG payments touching an agent address, last DAYS days (100k-block windows, 900 addresses per filter: the RPC caps selectors at ~1000)
const addrs = new Set();
for (const a of rows.agents) addrs.add(a.owner);
for (const w of rows.wallets) if (w.wallet) addrs.add(w.wallet);
const topics = [...addrs].map((a) => "0x" + a.slice(2).padStart(64, "0"));
const batches = [];
for (let i = 0; i < topics.length; i += 900) batches.push(topics.slice(i, i + 900));
const start = Math.max(0, head - Math.round(DAYS * 86400 * bps));
const windows = [];
for (let lo = start; lo <= head; lo += 100_000) windows.push([lo, Math.min(head, lo + 99_999)]);
log(`${addrs.size} agent addresses, ${windows.length} windows × ${batches.length * 2} filters`);
const transfers = process.env.SKIP_USDG ? [] : await cached(`usdg-${DAYS}d.json`, async () => {
  let w = 0, done = 0;
  const seen = new Map();
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (w < windows.length) {
      const [lo, hi] = windows[w++];
      for (const b of batches) for (const dir of ["out", "in"]) {
        const tp = dir === "out" ? [T.transfer, b] : [T.transfer, null, b];
        const got = await logsRange({ address: USDG, topics: tp }, lo, hi, 100_000);
        for (const t of decode(got).transfers) { const key = t.tx + ":" + t.li; if (!seen.has(key)) { t.at = atOf(t.block); seen.set(key, t); } }
      }
      if (++done % 5 === 0) log(`windows ${done}/${windows.length}, ${seen.size} payments`);
    }
  }));
  return [...seen.values()].sort((a, b) => a.block - b.block || a.li - b.li);
});
log(`${transfers.length} USDG payments touching agent addresses`);

// ---- push (identities first, so the Worker knows every agent address before payments arrive)
for (let i = 0; i < rows.agents.length; i += 8000) await post("/api/admin/ingest", { clock, rows: { agents: rows.agents.slice(i, i + 8000), uris: i ? [] : rows.uris } });
await post("/api/admin/ingest", { clock, rows: { wallets: rows.wallets } });
for (let i = 0; i < meta.length; i += 4000) await post("/api/admin/ingest", { clock, rows: { meta: meta.slice(i, i + 4000) } });
for (let i = 0; i < rows.fb.length; i += 6000) await post("/api/admin/ingest", { clock, rows: { fb: rows.fb.slice(i, i + 6000) } });
await post("/api/admin/ingest", { clock, rows: { revoked: rows.revoked } });
log("identities, cards and reviews pushed");
for (let i = 0; i < transfers.length; i += 6000) {
  await post("/api/admin/ingest", { clock, rows: { transfers: transfers.slice(i, i + 6000) } });
  log(`payments ${Math.min(transfers.length, i + 6000)}/${transfers.length}`);
}
if (!process.env.NO_TAIL) await post("/api/admin/ingest", { clock, tail: head - 200, rows: {} });
log("pushed; the Worker tails from block", head - 200, JSON.stringify((await post("/api/admin/recompute", {})).status));
