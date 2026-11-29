// The agent economy index: every ERC-8004 agent on Robinhood Chain, the USDG it paid and received, its reviews.
// It lives in the Durable Object's memory and is saved as a few dozen JSON blocks (not one row per fact), so the
// whole index costs a few thousand row writes a day and stays inside Cloudflare's free tier.
// History arrives once through /api/admin/ingest (ops/backfill.mjs); the alarm then tails the chain every minute
// through dRPC (100-block windows; the official RPC refuses log queries from Cloudflare).
import { IDENTITY, REPUTATION, USDG, decode, fetchCard, memoryText, short, usdgIn } from "../../core/agents.js";

const TAIL_RPC = "https://robinhood.drpc.org";
const HEAD_RPCS = ["https://robinhood.drpc.org", "https://rpc.mainnet.chain.robinhood.com", "https://robinhood-rpc.publicnode.com"];
const SPAN = 100;
const MAX_WINDOWS = 30;
const DAY = 86_400_000;
const KEEP_DAYS = 60;
const CHUNK = 500;

async function rpcAt(url, method, params) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json().catch(() => ({ error: { message: `HTTP ${r.status}` } }));
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}
async function head() {
  let last;
  for (const u of HEAD_RPCS) { try { return await rpcAt(u, "eth_getBlockByNumber", ["latest", false]); } catch (e) { last = e; } }
  throw last;
}

// ---------------------------------------------------------------- state (one per Durable Object instance)
let E = null;
const hourKey = (at) => { const d = new Date(at); return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}${String(d.getUTCHours()).padStart(2, "0")}`; };

async function load(env) {
  if (E) return E;
  env.DB.raw.exec("CREATE TABLE IF NOT EXISTS blobs (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  const rows = env.DB.raw.exec("SELECT k, v FROM blobs").toArray();
  const s = { agents: new Map(), addr: new Map(), pays: [], keys: new Set(), fb: new Map(), meta: { clock: null, tail: null }, dirty: new Set(), agg: null, aggAt: 0, payersOf: null };
  for (const { k, v } of rows) {
    const j = JSON.parse(v);
    if (k === "meta") s.meta = j;
    else if (k.startsWith("ag:")) for (const a of j) s.agents.set(a.id, a);
    else if (k.startsWith("fb:")) for (const [id, list] of j) s.fb.set(id, list);
    else if (k.startsWith("py:")) for (const p of j) { s.pays.push(p); s.keys.add(p.tx + ":" + p.li); }
  }
  s.pays.sort((a, b) => a.at - b.at);
  for (const a of s.agents.values()) indexAddr(s, a);
  E = s;
  return s;
}
function indexAddr(s, a) {
  if (a.owner) { const cur = s.addr.get(a.owner); if (!cur) s.addr.set(a.owner, { id: a.id, prio: 1 }); }
  if (a.wallet) { const cur = s.addr.get(a.wallet); if (!cur || cur.prio < 2) s.addr.set(a.wallet, { id: a.id, prio: 2 }); }
}

async function save(env) {
  const s = E;
  if (!s || !s.dirty.size) return 0;
  const put = env.DB.raw;
  const keys = [...s.dirty];
  s.dirty.clear();
  const byChunk = (prefix, pick) => { const out = new Map(); for (const k of keys) if (k.startsWith(prefix)) out.set(k, []); return out; };
  const ag = byChunk("ag:"), fb = byChunk("fb:"), py = byChunk("py:");
  if (ag.size) for (const a of s.agents.values()) { const k = "ag:" + Math.floor(a.id / CHUNK); if (ag.has(k)) ag.get(k).push(a); }
  if (fb.size) for (const [id, list] of s.fb) { const k = "fb:" + Math.floor(id / CHUNK); if (fb.has(k)) fb.get(k).push([id, list]); }
  if (py.size) for (const p of s.pays) { const k = "py:" + hourKey(p.at); if (py.has(k)) py.get(k).push(p); }
  let n = 0;
  for (const m of [ag, fb, py]) for (const [k, v] of m) { put.exec("INSERT INTO blobs (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v)); n++; }
  if (keys.includes("meta")) { put.exec("INSERT INTO blobs (k, v) VALUES ('meta', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", JSON.stringify(s.meta)); n++; }
  // drop payment hours older than the window
  const cutoff = hourKey(Date.now() - KEEP_DAYS * DAY);
  put.exec("DELETE FROM blobs WHERE k LIKE 'py:%' AND k < ?", "py:" + cutoff);
  return n;
}

const clockOf = (s) => s.meta.clock || { b: 125_000_000, t: Date.now(), bps: 9.6 };
const atOf = (c, block) => Math.round(c.t - ((c.b - block) / c.bps) * 1000);

/** Apply decoded rows (from the tail or the backfill). Returns the number of agents touched. */
export async function apply(env, rows, c) {
  const s = await load(env);
  c = c || clockOf(s);
  const touched = new Set();
  const dirtyAgent = (id) => { s.dirty.add("ag:" + Math.floor(id / CHUNK)); touched.add(id); };
  const get = (id) => { let a = s.agents.get(id); if (!a) { a = { id }; s.agents.set(id, a); } return a; };
  for (const r of rows.agents || []) {
    const a = get(r.id);
    a.owner = r.owner;
    if (!r.moved) { if (r.uri != null) a.uri = r.uri; a.rb = r.block; a.ra = r.at ?? atOf(c, r.block); }
    indexAddr(s, a); dirtyAgent(r.id);
  }
  for (const u of rows.uris || []) { const a = get(u.id); a.uri = u.uri; a.f = 0; dirtyAgent(u.id); }
  for (const w of rows.wallets || []) { const a = get(w.id); a.wallet = w.wallet || null; indexAddr(s, a); dirtyAgent(w.id); }
  for (const m of rows.meta || []) {
    const a = get(m.id);
    Object.assign(a, { name: m.name || null, description: m.description || null, image: m.image || null, services: m.services?.length ? m.services : undefined, x402: m.x402 ? 1 : 0, f: m.failed ? 2 : 1 });
    dirtyAgent(m.id);
  }
  for (const f of rows.fb || []) {
    const list = s.fb.get(f.agent) || [];
    const old = list.find((x) => x.c === f.client && x.i === f.idx);
    if (old) {
      // a re-read can bring the payment proof (and its on-chain check) to a review already known
      if (f.proof && (old.px !== f.proof.tx || (f.pv !== undefined && !old.pv))) { old.px = f.proof.tx; if (f.pv !== undefined) old.pv = f.pv; s.dirty.add("fb:" + Math.floor(f.agent / CHUNK)); touched.add(f.agent); }
      continue;
    }
    list.push({ c: f.client, i: f.idx, v: Math.max(-100, Math.min(100, f.value)), t1: f.tag1 || "", t2: f.tag2 || "", u: f.uri || "", b: f.block, at: f.at ?? atOf(c, f.block), tx: f.tx, ...(f.proof ? { px: f.proof.tx } : {}), ...(f.pv !== undefined ? { pv: f.pv } : {}) });
    s.fb.set(f.agent, list);
    s.dirty.add("fb:" + Math.floor(f.agent / CHUNK)); touched.add(f.agent);
  }
  for (const r of rows.revoked || []) {
    const x = (s.fb.get(r.agent) || []).find((y) => y.c === r.client && y.i === r.idx);
    if (x) { x.rv = 1; s.dirty.add("fb:" + Math.floor(r.agent / CHUNK)); touched.add(r.agent); }
  }
  const cutoff = Date.now() - KEEP_DAYS * DAY;
  let added = 0;
  for (const t of rows.transfers || []) {
    const key = t.tx + ":" + t.li;
    if (s.keys.has(key)) continue;
    const sa = s.addr.get(t.src)?.id ?? null, da = s.addr.get(t.dst)?.id ?? null;
    if (sa == null && da == null) continue;
    if (t.src === t.dst || (sa != null && sa === da) || !(t.amount > 0)) continue;
    const at = t.at ?? atOf(c, t.block);
    if (at < cutoff) continue;
    const p = { tx: t.tx, li: t.li, b: t.block, at, s: t.src, d: t.dst, sa, da, v: Math.round(t.amount * 1e6) / 1e6 };
    s.pays.push(p); s.keys.add(key); added++;
    s.dirty.add("py:" + hourKey(at));
    if (sa != null) touched.add(sa);
    if (da != null) touched.add(da);
  }
  if (added) s.pays.sort((a, b) => a.at - b.at);
  if (touched.size) s.agg = null;
  await save(env);
  return touched;
}
export async function recompute() { if (E) E.agg = null; }

// ---------------------------------------------------------------- summaries (in memory, rebuilt when stale)
function aggregates(s) {
  if (s.agg && Date.now() - s.aggAt < 5 * 60_000) return s.agg;
  const now = Date.now(), wk = now - 7 * DAY;
  const g = new Map();
  const payersOf = new Map();
  const ownerOf = (addr, agentId) => (agentId != null ? s.agents.get(agentId)?.owner || addr : addr);
  const row = (id) => { let x = g.get(id); if (!x) { x = { paid_in: 0, paid_out: 0, n_in: 0, n_out: 0, payers: new Set(), payees: new Set(), in7: 0, first_at: null, last_at: null, indep_in: 0, indep: new Set(), from: new Map() }; g.set(id, x); } return x; };
  for (const p of s.pays) {
    if (p.da != null) {
      const x = row(p.da), me = s.agents.get(p.da);
      x.paid_in += p.v; x.n_in++; x.payers.add(p.s); if (p.at > wk) x.in7 += p.v; x.first_at ??= p.at; x.last_at = p.at;
      x.from.set(p.s, (x.from.get(p.s) || 0) + p.v);
      // independent payer: not this agent's own owner, wallet or a sibling agent of the same owner
      if (ownerOf(p.s, p.sa) !== me?.owner && p.s !== me?.wallet && p.s !== me?.owner) { x.indep_in += p.v; x.indep.add(p.s); }
      let ps = payersOf.get(p.da); if (!ps) payersOf.set(p.da, (ps = new Set())); ps.add(p.s);
    }
    if (p.sa != null) { const x = row(p.sa); x.paid_out += p.v; x.n_out++; x.payees.add(p.d); x.first_at ??= p.at; x.last_at = p.at; }
  }
  for (const [id, list] of s.fb) {
    const x = row(id);
    const live = list.filter((r) => !r.rv);
    const ps = payersOf.get(id);
    const paid = ps ? live.filter((r) => ps.has(r.c)) : [];
    x.fb_n = live.length; x.fb_clients = new Set(live.map((r) => r.c)).size;
    x.fb_avg = live.length ? live.reduce((a, r) => a + r.v, 0) / live.length : null;
    x.fb_paid_n = paid.length; x.fb_paid_avg = paid.length ? paid.reduce((a, r) => a + r.v, 0) / paid.length : null;
  }
  // payment proofs: checked against the transaction itself; each payment can back one review only (first wins)
  const proofs = [];
  for (const [id, list] of s.fb) for (const r of list) if (r.px && !r.rv) proofs.push([id, r]);
  proofs.sort((a, b) => a[1].at - b[1].at);
  const used = new Set();
  for (const [id, r] of proofs) {
    const toAgent = (addr) => s.addr.get(addr)?.id === id || s.agents.get(id)?.wallet === addr || s.agents.get(id)?.owner === addr;
    const transfers = r.pv || s.pays.filter((p) => p.tx === r.px).map((p) => [p.s, p.d, p.v]);
    const hit = transfers.filter(([, to]) => toAgent(to));
    const x = row(id);
    let state = "unknown";
    if (used.has(r.px)) state = "reused";
    else if (hit.length) { state = hit.some(([from]) => from === r.c) ? "proven" : "linked"; used.add(r.px); }
    else if (r.pv) state = "invalid";
    r.state = state;
    if (state === "proven") x.fb_proven = (x.fb_proven || 0) + 1;
    if (state === "linked") x.fb_linked = (x.fb_linked || 0) + 1;
    if (state === "reused") x.fb_reused = (x.fb_reused || 0) + 1;
  }
  const owned = new Map();
  for (const a of s.agents.values()) owned.set(a.owner, (owned.get(a.owner) || 0) + 1);
  for (const [id, x] of g) {
    const a = s.agents.get(id);
    // circular money: share of what it received that came from addresses it also paid
    let circ = 0;
    for (const [addr, v] of x.from) if (x.payees.has(addr)) circ += v;
    x.circular = x.paid_in ? circ / x.paid_in : 0;
    x.indep_payers = x.indep.size;
    x.payers = x.payers.size; x.payees = x.payees.size;
    delete x.from; delete x.indep;
    x.fb_n ??= 0; x.fb_clients ??= 0; x.fb_paid_n ??= 0; x.fb_avg ??= null; x.fb_paid_avg ??= null; x.fb_proven ??= 0; x.fb_linked ??= 0; x.fb_reused ??= 0;
    x.parts = scoreParts(x, a, owned.get(a?.owner) || 0, now);
    x.score = x.parts.total;
    x.trust = x.score + Math.log10(1 + x.paid_in) / 10;
  }
  s.agg = g; s.aggAt = now; s.payersOf = payersOf;
  return g;
}

/**
 * The Engram Score, 0-100. Every point comes from the chain or from a live check, and the parts are public:
 *   money 30   USDG received from independent payers (not its own owner, wallet or sibling agents), log scale
 *   payers 20  how many independent wallets paid it
 *   reviews 25 reviews from clients who paid it first (full weight); other reviews count for 5 at most
 *   alive 15   its declared MCP / A2A / x402 / web endpoint answered (24 h: 15, ever: 7)
 *   record 10  age and a payment in the last 7 days
 * then cut for circular money (paid by the same wallets it pays), review farming and agent farms.
 */
export function scoreParts(x, a, ownerAgents, now = Date.now()) {
  const money = Math.min(30, 7.5 * Math.log10(1 + (x.indep_in || 0)));
  const payers = Math.min(20, 6 * Math.log2(1 + (x.indep_payers || 0)));
  const backed = (x.fb_paid_n || 0) + 0.25 * (x.fb_linked || 0);
  const backedAvg = x.fb_paid_n ? x.fb_paid_avg : x.fb_avg;
  const paidRev = backed ? ((Math.max(0, backedAvg) || 0) / 100) * Math.min(25, 8 * Math.log2(1 + backed)) : 0;
  const freeRev = x.fb_n ? ((Math.max(0, x.fb_avg) || 0) / 100) * Math.min(5, 1.5 * Math.log2(1 + (x.fb_clients || 0))) : 0;
  const reviews = Math.min(25, paidRev + freeRev);
  const lv = a?.lv;
  const alive = lv?.ok && now - lv.at < DAY ? 15 : lv?.okAt ? 7 : 0;
  const ageDays = a?.ra ? (now - a.ra) / DAY : 0;
  const record = Math.min(5, ageDays / 6) + (x.last_at && now - x.last_at < 7 * DAY ? 5 : 0);
  let total = money + payers + reviews + alive + record;
  const cuts = [];
  if (x.circular > 0.2) { total *= 1 - 0.6 * x.circular; cuts.push(`${Math.round(x.circular * 100)}% of its income comes from wallets it pays back`); }
  if (x.fb_n >= 10 && (x.fb_paid_n || 0) / x.fb_n < 0.1) { total -= 10; cuts.push("review farming: most reviewers never paid it"); }
  if (ownerAgents > 20) { total -= 5; cuts.push(`its owner runs ${ownerAgents} agents`); }
  const r = (n) => Math.round(n * 10) / 10;
  return { total: Math.max(0, Math.min(100, Math.round(total))), money: r(money), payers: r(payers), reviews: r(reviews), alive, record: r(record), cuts };
}

// ---------------------------------------------------------------- proofs: read the cited transaction
export async function receiptOf(tx) {
  for (const u of HEAD_RPCS) { try { const r = await rpcAt(u, "eth_getTransactionReceipt", [tx]); if (r) return r; } catch {} }
  return null;
}
async function checkProofs(env, limit) {
  const s = await load(env);
  const todo = [];
  for (const [id, list] of s.fb) for (const r of list) if (r.px && !r.pv && !r.pvf) todo.push([id, r]);
  todo.sort((a, b) => b[1].at - a[1].at);
  for (const [id, r] of todo.slice(0, limit)) {
    const rc = await receiptOf(r.px);
    if (rc) r.pv = usdgIn(rc); else r.pvf = 1;
    s.dirty.add("fb:" + Math.floor(id / CHUNK));
  }
  if (todo.length) { s.agg = null; await save(env); }
  return Math.min(limit, todo.length);
}

// ---------------------------------------------------------------- liveness: does the agent's endpoint answer?
async function probe(url, kind) {
  const t0 = Date.now();
  const sig = AbortSignal.timeout(5000);
  let r;
  if (kind === "mcp") r = await fetch(url, { method: "POST", signal: sig, headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "engram-liveness", version: "1" } } }) });
  else r = await fetch(url, { signal: sig, headers: { accept: "application/json, text/html" } });
  const ok = r.status < 400 || r.status === 402 || (kind === "mcp" && r.status === 401);
  await r.body?.cancel?.();
  return { ok, status: r.status, ms: Date.now() - t0 };
}
function endpointOf(a) {
  for (const sv of a.services || []) {
    const e = sv.endpoint || "";
    if (!/^https:\/\//.test(e)) continue;
    const n = (sv.name || "").toLowerCase();
    return { url: e, kind: n.includes("mcp") || /\/mcp\b/.test(e) ? "mcp" : n.includes("a2a") ? "a2a" : n.includes("x402") ? "x402" : "web" };
  }
  return null;
}
export async function checkAlive(env, limit) {
  const s = await load(env);
  const g = aggregates(s), now = Date.now();
  const due = [...s.agents.values()].filter((a) => {
    if (!endpointOf(a)) return false;
    const x = g.get(a.id), active = x && (x.n_in || x.n_out || x.fb_n);
    const last = a.lv?.at || 0;
    return now - last > (active ? 6 : 72) * 3600_000;
  }).sort((a, b) => (g.get(b.id)?.trust || 0) - (g.get(a.id)?.trust || 0)).slice(0, limit);
  for (const a of due) {
    const ep = endpointOf(a);
    let res;
    try { res = await probe(ep.url, ep.kind); } catch (e) { res = { ok: false, status: 0, ms: 5000 }; }
    a.lv = { ok: res.ok, at: now, kind: ep.kind, status: res.status, ms: res.ms, okAt: res.ok ? now : a.lv?.okAt || null };
    s.dirty.add("ag:" + Math.floor(a.id / CHUNK));
  }
  if (due.length) { s.agg = null; await save(env); }
  return due.length;
}

// ---------------------------------------------------------------- the payment graph (for the live map)
export async function graph(env) {
  const s = await load(env);
  const g = aggregates(s);
  const since = Date.now() - 7 * DAY;
  const edges = new Map();
  const nodeVol = new Map();
  for (let i = s.pays.length - 1; i >= 0 && s.pays[i].at > since; i--) {
    const p = s.pays[i];
    const a = p.sa != null ? "a" + p.sa : p.s, b = p.da != null ? "a" + p.da : p.d;
    const k = a + ">" + b;
    const e = edges.get(k) || { source: a, target: b, v: 0, n: 0, last: 0 };
    e.v += p.v; e.n++; e.last = Math.max(e.last, p.at); edges.set(k, e);
    nodeVol.set(a, (nodeVol.get(a) || 0) + p.v); nodeVol.set(b, (nodeVol.get(b) || 0) + p.v);
  }
  const keep = new Set([...nodeVol].sort((x, y) => y[1] - x[1]).slice(0, 160).map(([k]) => k));
  const nodes = [...keep].map((k) => {
    if (k.startsWith("a")) { const id = Number(k.slice(1)), a = s.agents.get(id), x = g.get(id); return { id: k, agent: id, name: a?.name || `Agent #${id}`, score: x?.score || 0, v: nodeVol.get(k) }; }
    return { id: k, agent: null, name: short(k), score: null, v: nodeVol.get(k) };
  });
  const links = [...edges.values()].filter((e) => keep.has(e.source) && keep.has(e.target)).sort((x, y) => y.v - x.v).slice(0, 500);
  return { nodes, links, since };
}

// ---------------------------------------------------------------- live tail (Durable Object alarm, every minute)
export async function tail(env) {
  const s = await load(env);
  const h = await head();
  const hb = Number(BigInt(h.number)), ht = Number(BigInt(h.timestamp)) * 1000;
  const old = s.meta.clock;
  let bps = old?.bps || 7.7;
  if (old && hb > old.b + 2000 && ht > old.t) bps = bps * 0.8 + Math.min(30, Math.max(2, (hb - old.b) / ((ht - old.t) / 1000))) * 0.2;
  const c = { b: hb, t: ht, bps };
  s.meta.clock = c;
  let from = s.meta.tail;
  if (from == null || hb - from > 2_000_000) from = hb - 2 * SPAN; // the backfill fills any gap
  let n = 0;
  const logs = [];
  while (from <= hb - 2 && n < MAX_WINDOWS) {
    const to = Math.min(hb - 2, from + SPAN - 1);
    logs.push(...(await rpcAt(TAIL_RPC, "eth_getLogs", [{ address: [USDG, IDENTITY, REPUTATION], fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16) }])));
    from = to + 1; n++;
  }
  s.meta.tail = from;
  s.dirty.add("meta");
  const touched = await apply(env, decode(logs), c);
  const cards = await fetchCards(env, 4);
  const probed = await checkAlive(env, 4).catch(() => 0);
  const checked = await checkProofs(env, 3).catch(() => 0);
  return { windows: n, logs: logs.length, touched: touched.size, cards, probed, checked, behind: hb - from };
}

async function fetchCards(env, limit) {
  const s = E;
  const agg = aggregates(s);
  // agents people deal with first, then the newest
  const todo = [...s.agents.values()].filter((a) => a.uri && !a.f).sort((a, b) => (agg.get(b.id)?.trust || 0) - (agg.get(a.id)?.trust || 0) || (b.rb || 0) - (a.rb || 0)).slice(0, limit);
  if (!todo.length) return 0;
  const meta = [];
  for (const a of todo) {
    const m = await fetchCard(a.uri).catch(() => null);
    meta.push(m ? { id: a.id, ...m } : { id: a.id, failed: true });
  }
  await apply(env, { meta }, s.meta.clock);
  return meta.length;
}

// ---------------------------------------------------------------- reads
const nameOf = (s, id) => (id == null ? null : s.agents.get(id)?.name || `Agent #${id}`);
function pub(a) {
  return { id: a.id, name: a.name || `Agent #${a.id}`, named: !!a.name, image: a.image || null, wallet: a.wallet || a.owner, owner: a.owner, x402: !!a.x402, description: a.description || "" };
}
const payOut = (s, p) => ({ tx: p.tx, at: p.at, amount: p.v, from: { agent: p.sa, name: nameOf(s, p.sa) || short(p.s), address: p.s }, to: { agent: p.da, name: nameOf(s, p.da) || short(p.d), address: p.d } });

export async function economy(env) {
  const s = await load(env);
  const g = aggregates(s);
  const now = Date.now(), d1 = now - DAY, wk = now - 7 * DAY;
  let pay24 = 0, vol24 = 0;
  for (let i = s.pays.length - 1; i >= 0 && s.pays[i].at > d1; i--) { pay24++; vol24 += s.pays[i].v; }
  let active7 = 0, named = 0, reviews = 0;
  for (const [, x] of g) if (x.last_at && x.last_at > wk) active7++;
  for (const a of s.agents.values()) if (a.name) named++;
  const allFb = [];
  for (const [id, list] of s.fb) for (const r of list) if (!r.rv) { reviews++; allFb.push([id, r]); }
  allFb.sort((a, b) => b[1].at - a[1].at);
  const rank = (key, n) => [...g].filter(([id, x]) => x[key] > 0 && s.agents.has(id)).sort((a, b) => b[1][key] - a[1][key]).slice(0, n);
  const c = clockOf(s);
  return {
    now, block: c.b, synced: s.meta.tail != null && c.b - s.meta.tail < 3000,
    agents: s.agents.size, named, active7, pay24, vol24, reviews,
    recent: s.pays.slice(-40).reverse().map((p) => payOut(s, p)),
    earners: rank("in7", 12).map(([id, x]) => ({ ...pub(s.agents.get(id)), score: x.score, in7: x.in7, paidIn: x.paid_in, payers: x.payers, rating: x.fb_avg, reviews: x.fb_n })),
    trusted: rank("trust", 12).map(([id, x]) => ({ ...pub(s.agents.get(id)), score: x.score, trust: x.trust, paidIn: x.paid_in, payers: x.payers, paidReviews: x.fb_paid_n, paidRating: x.fb_paid_avg, rating: x.fb_avg, reviews: x.fb_n })),
    reviewsRecent: allFb.slice(0, 12).map(([id, r]) => ({ agent: id, name: nameOf(s, id), client: r.c, value: r.v, tag: r.t1, at: r.at, tx: r.tx, paid: !!s.payersOf?.get(id)?.has(r.c), proofState: r.px ? r.state || "unknown" : null })),
    proofs: [...g.values()].reduce((a, x) => ({ proven: a.proven + (x.fb_proven || 0), linked: a.linked + (x.fb_linked || 0), reused: a.reused + (x.fb_reused || 0) }), { proven: 0, linked: 0, reused: 0 }),
    newest: [...s.agents.values()].sort((a, b) => (b.rb || 0) - (a.rb || 0)).slice(0, 8).map((a) => ({ ...pub(a), at: a.ra })),
  };
}

export async function list(env, url) {
  const s = await load(env);
  const g = aggregates(s);
  const sort = url.searchParams.get("sort") || "trusted";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 60);
  const limit = Math.min(100, Number(url.searchParams.get("limit") || 50)), offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
  let rows = [...s.agents.values()];
  if (/^\d{1,7}$/.test(q)) rows = rows.filter((a) => a.id === Number(q));
  else if (/^0x[0-9a-f]{40}$/.test(q)) rows = rows.filter((a) => a.wallet === q || a.owner === q);
  else if (q) rows = rows.filter((a) => (a.name || "").toLowerCase().includes(q) || (a.description || "").toLowerCase().includes(q));
  const key = { earned: (a) => g.get(a.id)?.paid_in || 0, week: (a) => g.get(a.id)?.in7 || 0, trusted: (a) => g.get(a.id)?.trust || 0, score: (a) => g.get(a.id)?.trust || 0, active: (a) => g.get(a.id)?.last_at || 0, new: (a) => a.rb || 0 }[sort] || ((a) => g.get(a.id)?.trust || 0);
  rows.sort((a, b) => key(b) - key(a) || (b.name ? 1 : 0) - (a.name ? 1 : 0) || b.id - a.id);
  return {
    total: rows.length,
    agents: rows.slice(offset, offset + limit).map((a) => {
      const x = g.get(a.id) || {};
      return { ...pub(a), at: a.ra, score: x.score || 0, alive: a.lv ? !!a.lv.ok : null, paidIn: x.paid_in || 0, paidOut: x.paid_out || 0, in7: x.in7 || 0, payers: x.payers || 0, payees: x.payees || 0, reviews: x.fb_n || 0, rating: x.fb_avg ?? null, paidReviews: x.fb_paid_n || 0, paidRating: x.fb_paid_avg ?? null, lastAt: x.last_at || null, trust: x.trust || 0 };
    }),
  };
}

export async function resolve(env, key) {
  const s = await load(env);
  key = String(key || "").trim().toLowerCase().replace(/^#/, "");
  if (/^\d{1,7}$/.test(key)) return s.agents.has(Number(key)) ? Number(key) : null;
  if (/^0x[0-9a-f]{40}$/.test(key)) return s.addr.get(key)?.id ?? null;
  if (key.length >= 2) {
    const g = aggregates(s);
    let best = null;
    for (const a of s.agents.values()) if ((a.name || "").toLowerCase() === key && (!best || (g.get(a.id)?.trust || 0) > (g.get(best.id)?.trust || 0))) best = a;
    return best?.id ?? null;
  }
  return null;
}

export async function profile(env, id) {
  const s = await load(env);
  const a = s.agents.get(id);
  if (!a) return null;
  const g = aggregates(s).get(id) || {};
  const mine = s.pays.filter((p) => p.sa === id || p.da === id);
  const group = (dir) => {
    const m = new Map();
    for (const p of mine) {
      if (dir === "in" ? p.da !== id : p.sa !== id) continue;
      const addr = dir === "in" ? p.s : p.d, ag = dir === "in" ? p.sa : p.da;
      const x = m.get(addr) || { address: addr, agent: ag, name: nameOf(s, ag), amount: 0, n: 0, last: 0 };
      x.amount += p.v; x.n++; x.last = Math.max(x.last, p.at); m.set(addr, x);
    }
    return [...m.values()].sort((x, y) => y.amount - x.amount).slice(0, 12);
  };
  const payersSet = s.payersOf?.get(id) || new Set();
  const reviews = [...(s.fb.get(id) || [])].sort((x, y) => y.at - x.at).slice(0, 40).map((r) => {
    const ca = s.addr.get(r.c)?.id ?? null;
    return { client: r.c, idx: r.i, value: r.v, tag1: r.t1, tag2: r.t2, uri: r.u, at: r.at, tx: r.tx, revoked: !!r.rv, client_agent: ca, client_name: nameOf(s, ca), paid: payersSet.has(r.c), proof: r.px || null, proofState: r.px ? r.state || "unknown" : null };
  });
  let ownerAgents = 0;
  for (const b of s.agents.values()) if (b.owner === a.owner) ownerAgents++;
  let given = 0;
  for (const list of s.fb.values()) for (const r of list) if (r.c === a.wallet || r.c === a.owner) given++;
  const flags = [...(g.parts?.cuts || [])];
  if (!a.name) flags.push("it publishes no name or description");
  if (a.lv && !a.lv.ok) flags.push(`its ${a.lv.kind === "mcp" ? "MCP server" : "endpoint"} did not answer the last check`);
  if (!g.parts) g.parts = scoreParts({}, a, ownerAgents);
  if (g.score == null) g.score = g.parts.total;
  const p = {
    agent: { ...pub(a), live: a.lv || null, uri: a.uri || null, services: a.services || [], reg_at: a.ra, reg_block: a.rb, ownerAgents },
    agg: g,
    payers: group("in"), payees: group("out"),
    payments: mine.slice(-60).reverse().map((x) => ({ tx: x.tx, at: x.at, amount: x.v, dir: x.da === id ? "in" : "out", other: x.da === id ? { agent: x.sa, name: nameOf(s, x.sa), address: x.s } : { agent: x.da, name: nameOf(s, x.da), address: x.d } })),
    reviews, reviewsGiven: given, flags,
  };
  p.memory = memoryText(p);
  return p;
}

export async function status(env) {
  const s = await load(env);
  aggregates(s);
  const states = {};
  for (const list of s.fb.values()) for (const r of list) if (r.px) states[r.state || "none"] = (states[r.state || "none"] || 0) + 1;
  return { states, agents: s.agents.size, pays: s.pays.length, reviews: [...s.fb.values()].reduce((a, l) => a + l.length, 0), tail: s.meta.tail, clock: s.meta.clock };
}

/** Hand over from the backfill to the live tail. */
export async function setTail(env, block, clock) {
  const s = await load(env);
  s.meta.tail = block;
  if (clock) s.meta.clock = clock;
  s.dirty.add("meta");
  await save(env);
}

/** What a review needs before it is written: the payment really went from this client to this agent, and is unused. */
export async function checkPayment(env, agentId, client, tx) {
  const s = await load(env);
  const a = s.agents.get(agentId);
  if (!a) return { error: "No agent with that id on Robinhood Chain" };
  if (a.owner === client) return { error: "An agent's owner cannot review it (the registry refuses)" };
  const rc = await receiptOf(tx);
  if (!rc) return { error: "Transaction not found on Robinhood Chain" };
  const hit = usdgIn(rc).find(([from, to]) => from === client && (to === a.wallet || to === a.owner || s.addr.get(to)?.id === agentId));
  if (!hit) return { error: "That transaction has no USDG payment from this wallet to this agent" };
  for (const list of s.fb.values()) if (list.some((r) => r.px === tx && !r.rv)) return { error: "That payment already backs a review" };
  return { agent: a, amount: hit[2], to: hit[1] };
}

/** The USDG payments a wallet made to agents, newest first (to rate one of them). */
export async function paymentsFrom(env, address) {
  const s = await load(env);
  aggregates(s);
  const used = new Set();
  for (const list of s.fb.values()) for (const r of list) if (r.px && !r.rv) used.add(r.px);
  const out = [];
  for (let i = s.pays.length - 1; i >= 0 && out.length < 50; i--) {
    const p = s.pays[i];
    if (p.s !== address || p.da == null) continue;
    out.push({ tx: p.tx, at: p.at, amount: p.v, agent: p.da, name: nameOf(s, p.da), reviewed: used.has(p.tx) });
  }
  return { payments: out };
}
