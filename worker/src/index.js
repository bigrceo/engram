// Engram API on Cloudflare Workers. State lives in one SQLite-backed Durable Object (its own quota, no shared D1).
// The server only ever stores ciphertext, hashes and counters. Keys and memories stay on your devices.
import { DurableObject } from "cloudflare:workers";
import { leafOf, levels, memoFor, memoFromCalldata, randomId, sha256hex } from "../../core/core.js";
import SCHEMA from "../schema.sql";
import { apply, tail, economy, list, resolve, profile, status, setTail, graph, checkPayment, paymentsFrom } from "./economy.js";
import { prepareReview } from "./review.js";
import { operate } from "./operator.js";

const RPCS = ["https://rpc.mainnet.chain.robinhood.com", "https://robinhood-rpc.publicnode.com"];
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const DAY = 86_400_000;
const CAP_MEM_DAY = 25;
const PTS = { memory: 1, day: 5, referral: 50, welcome: 25 };
const APPS = ["chatgpt", "claude", "gemini", "claude-desktop", "cursor", "mcp", "web", "chat", "api"];
const PRICE_USDG = "1000"; // 0.001 USDG per agent API call
const FREE_PER_DAY = 200; // free MCP/API calls per caller per day; beyond: x402

const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...h } });
const err = (m, s = 400) => json({ error: m }, s);
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "authorization,content-type,x-vault,x-app,x-payment", "access-control-expose-headers": "x-payment-response", "access-control-max-age": "86400" };

// ---------------------------------------------------------------- time (weeks run Monday 00:00 New York)
const nyFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23" });
function ny(ms) {
  const p = Object.fromEntries(nyFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
function nyMidnight(y, m, d) {
  let t = Date.UTC(y, m - 1, d, 5);
  if (ny(t).h === 1) t -= 3_600_000;
  return t;
}
const ymd = (n) => `${n.y}-${String(n.m).padStart(2, "0")}-${String(n.d).padStart(2, "0")}`;
export function weekStart(ms) {
  const n = ny(ms);
  const t = nyMidnight(n.y, n.m, n.d) - ((n.wd + 6) % 7) * DAY;
  const s = ny(t + 6 * 3_600_000);
  const e = ny(t + 7 * DAY + 6 * 3_600_000);
  return { id: ymd(s), start: t, end: nyMidnight(e.y, e.m, e.d) };
}
const dayId = (ms) => ymd(ny(ms));
const nyMidnightOf = (ms) => { const n = ny(ms); return nyMidnight(n.y, n.m, n.d); };

// ---------------------------------------------------------------- chain (plain JSON-RPC, falls back across endpoints)
async function rpc(method, params) {
  let last;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      if (r.status === 429 || r.status >= 500) { last = new Error(`${r.status} from ${new URL(url).host}`); continue; }
      const j = await r.json();
      if (j.error) { last = new Error(j.error.message || "rpc error"); if (/archive|rate|limit|too many/i.test(last.message)) continue; throw last; }
      return j.result;
    } catch (e) { last = e; }
  }
  throw last;
}
const pad = (h) => h.replace(/^0x/, "").padStart(64, "0");
const word = (n) => BigInt(n).toString(16).padStart(64, "0");

// ---------------------------------------------------------------- D1-style adapter over Durable Object SQLite
function adapter(storage) {
  const sql = storage.sql;
  const exec = (q, a) => {
    const c = sql.exec(q, ...a.map((x) => (x === undefined ? null : x instanceof Uint8Array ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x)));
    const rows = c.toArray();
    return { rows, changes: c.rowsWritten };
  };
  const stmt = (q, a = []) => ({
    q, a,
    bind: (...b) => stmt(q, b),
    first: async () => exec(q, a).rows[0] ?? null,
    all: async () => ({ results: exec(q, a).rows }),
    run: async () => ({ meta: { changes: exec(q, a).changes } }),
  });
  return { raw: sql, prepare: (q) => stmt(q), batch: async (ss) => storage.transactionSync(() => ss.map((s) => ({ meta: { changes: exec(s.q, s.a).changes } }))) };
}

const inc = (env, k, n = 1) => env.DB.prepare("INSERT INTO ctr (k, n) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET n = n + excluded.n").bind(k, n).run();
const ctr = async (env, k) => (await env.DB.prepare("SELECT n FROM ctr WHERE k = ?").bind(k).first())?.n ?? 0;

// ---------------------------------------------------------------- auth + points
async function auth(req, env) {
  const vault = req.headers.get("x-vault") || "";
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!/^[0-9a-f]{32}$/.test(vault) || !/^[0-9a-f]{64}$/.test(tok)) return null;
  const v = await env.DB.prepare("SELECT * FROM vaults WHERE id = ?").bind(vault).first();
  if (!v || v.auth_hash !== (await sha256hex(tok))) return null;
  return v;
}
const appOf = (req) => { const a = (req.headers.get("x-app") || "web").toLowerCase(); return APPS.includes(a) ? a : "web"; };

async function credit(env, vault, kind, n, now) {
  const wk = weekStart(now).id;
  await env.DB.prepare("INSERT INTO points (vault, week, kind, n, at) VALUES (?, ?, ?, ?, ?)").bind(vault, wk, kind, n, now).run();
  const had = await env.DB.prepare("SELECT 1 FROM wk WHERE vault = ? AND week = ?").bind(vault, wk).first();
  await env.DB.prepare("INSERT INTO wk (vault, week, pts) VALUES (?, ?, ?) ON CONFLICT (vault, week) DO UPDATE SET pts = pts + excluded.pts").bind(vault, wk, n).run();
  await inc(env, "wpts:" + wk, n);
  if (!had) await inc(env, "earners:" + wk, 1);
}
async function touchDay(env, v, now) {
  const r = await env.DB.prepare("INSERT OR IGNORE INTO days (vault, day) VALUES (?, ?)").bind(v.id, dayId(now)).run();
  if (!r.meta.changes) return;
  await credit(env, v.id, "day", PTS.day, now);
  if (v.ref && !v.ref_paid) {
    const c = await env.DB.prepare("SELECT COUNT(*) n FROM days WHERE vault = ?").bind(v.id).first();
    if (c.n >= 3) {
      await env.DB.prepare("UPDATE vaults SET ref_paid = 1 WHERE id = ?").bind(v.id).run();
      await credit(env, v.ref, "referral", PTS.referral, now);
      await credit(env, v.id, "welcome", PTS.welcome, now);
    }
  }
}
async function logRead(env, v, app, n, now) {
  await env.DB.prepare("INSERT INTO reads (vault, app, n, at) VALUES (?, ?, ?, ?)").bind(v.id, app, n, now).run();
  const d = dayId(now);
  await inc(env, "reads:" + d, n);
  await inc(env, "readcalls:" + d, 1);
  await inc(env, `app:${d}:${app}`, 1);
}

// ---------------------------------------------------------------- handlers
async function createVault(req, env) {
  const vault = req.headers.get("x-vault") || "";
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!/^[0-9a-f]{32}$/.test(vault) || !/^[0-9a-f]{64}$/.test(tok)) return err("bad key");
  const h = await sha256hex(tok);
  const ex = await env.DB.prepare("SELECT auth_hash FROM vaults WHERE id = ?").bind(vault).first();
  if (ex) return ex.auth_hash === h ? json({ ok: true, existed: true }) : err("unauthorized", 401);
  const body = await req.json().catch(() => ({}));
  let ref = null;
  if (typeof body.ref === "string" && /^[a-z0-9]{4,12}$/.test(body.ref)) ref = (await env.DB.prepare("SELECT id FROM vaults WHERE code = ?").bind(body.ref).first())?.id ?? null;
  const code = randomId(3);
  await env.DB.prepare("INSERT INTO vaults (id, auth_hash, code, ref, agent, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(vault, h, code, ref, body.agent ? 1 : 0, Date.now()).run();
  await inc(env, "vaults", 1);
  return json({ ok: true, code });
}

async function getItems(req, env, v, url) {
  const app = appOf(req);
  if (JSON.parse(v.paused || "[]").includes(app)) return err(`${app} is paused in your notebook`, 403);
  const since = Number(url.searchParams.get("since") || 0);
  const { results } = await env.DB.prepare("SELECT id, blob, at, deleted FROM items WHERE vault = ? AND at > ? ORDER BY at ASC LIMIT 5000").bind(v.id, since).all();
  const now = Date.now();
  const live = results.filter((r) => !r.deleted).length;
  if (live) await logRead(env, v, app, live, now);
  await touchDay(env, v, now);
  return json({ items: results, now });
}

async function putItems(req, env, v) {
  const body = await req.json().catch(() => null);
  const items = Array.isArray(body?.items) ? body.items.slice(0, 500) : null;
  if (!items) return err("items[] required");
  const now = Date.now();
  const ids = items.map((x) => String(x.id));
  if (ids.some((id) => !/^[0-9a-f]{16}$/.test(id))) return err("bad item id");
  if (items.some((x) => typeof x.blob !== "string" || x.blob.length > 4000)) return err("item too large");
  const known = new Map();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const { results } = await env.DB.prepare(`SELECT id, deleted FROM items WHERE vault = ? AND id IN (${chunk.map(() => "?").join(",")})`).bind(v.id, ...chunk).all();
    results.forEach((r) => known.set(r.id, r.deleted));
  }
  const stmts = [];
  let fresh = 0, liveDelta = 0;
  for (const x of items) {
    const h = await sha256hex(x.blob);
    const del = x.deleted ? 1 : 0;
    stmts.push(env.DB.prepare("INSERT INTO items (vault, id, blob, h, at, deleted) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (vault, id) DO UPDATE SET blob = excluded.blob, h = excluded.h, at = excluded.at, deleted = excluded.deleted").bind(v.id, x.id, del ? "" : x.blob, h, now, del));
    stmts.push(env.DB.prepare("INSERT INTO writes (vault, item, h, at, leaf) VALUES (?, ?, ?, ?, ?)").bind(v.id, x.id, h, now, await leafOf(v.id, x.id, h, now)));
    const was = known.has(x.id) ? (known.get(x.id) ? "dead" : "live") : "none";
    if (was === "none" && !del) fresh++;
    if (was !== "live" && !del) liveDelta++;
    if (was === "live" && del) liveDelta--;
  }
  await env.DB.batch(stmts);
  await inc(env, "items", liveDelta);
  await inc(env, "saved:" + dayId(now), items.length);
  if (fresh) {
    const today = await env.DB.prepare("SELECT COALESCE(SUM(n),0) n FROM points WHERE vault = ? AND at > ? AND kind = 'memory'").bind(v.id, nyMidnightOf(now)).first();
    const room = Math.max(0, CAP_MEM_DAY - today.n);
    if (room) await credit(env, v.id, "memory", Math.min(room, fresh) * PTS.memory, now);
  }
  await touchDay(env, v, now);
  return json({ ok: true, saved: items.length, fresh, at: now });
}

async function me(env, v) {
  const now = Date.now();
  const wk = weekStart(now);
  const mine = (await env.DB.prepare("SELECT pts FROM wk WHERE vault = ? AND week = ?").bind(v.id, wk.id).first())?.pts ?? 0;
  const [all, days, items, reads, refs, above, payouts] = await Promise.all([
    env.DB.prepare("SELECT COALESCE(SUM(pts),0) n FROM wk WHERE vault = ?").bind(v.id).first(),
    env.DB.prepare("SELECT COUNT(*) n FROM days WHERE vault = ?").bind(v.id).first(),
    env.DB.prepare("SELECT COUNT(*) n FROM items WHERE vault = ? AND deleted = 0").bind(v.id).first(),
    env.DB.prepare("SELECT app, n, at FROM reads WHERE vault = ? ORDER BY at DESC LIMIT 60").bind(v.id).all(),
    env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(ref_paid),0) paid FROM vaults WHERE ref = ?").bind(v.id).first(),
    env.DB.prepare("SELECT COUNT(*) n FROM wk WHERE week = ? AND pts > ?").bind(wk.id, mine).first(),
    env.DB.prepare("SELECT week, amount, tx, at FROM payouts WHERE vault = ? ORDER BY at DESC LIMIT 20").bind(v.id).all(),
  ]);
  return json({ vault: v.id, code: v.code, wallet: v.wallet, paused: JSON.parse(v.paused || "[]"), week: wk.id, weekPoints: mine, allPoints: all.n, rank: above.n + 1, earners: await ctr(env, "earners:" + wk.id), days: days.n, memories: items.n, reads: reads.results, referrals: refs.n, referralsActive: refs.paid, payouts: payouts.results });
}

async function setMe(req, env, v) {
  const b = await req.json().catch(() => ({}));
  if (b.wallet !== undefined) {
    if (b.wallet !== null && !/^0x[0-9a-fA-F]{40}$/.test(b.wallet)) return err("That is not a Robinhood Chain address (0x…)");
    await env.DB.prepare("UPDATE vaults SET wallet = ? WHERE id = ?").bind(b.wallet ? b.wallet.toLowerCase() : null, v.id).run();
  }
  if (Array.isArray(b.paused)) await env.DB.prepare("UPDATE vaults SET paused = ? WHERE id = ?").bind(JSON.stringify(b.paused.filter((a) => APPS.includes(a))), v.id).run();
  return json({ ok: true });
}

async function stats(env) {
  const now = Date.now();
  const wk = weekStart(now);
  const d = dayId(now), y = dayId(now - DAY);
  const n = async (k) => ctr(env, k);
  const [seals, lastWrites, paidOut, apps] = await Promise.all([
    env.DB.prepare("SELECT id, root, count, created_at, tx, block FROM epochs ORDER BY id DESC LIMIT 12").all(),
    env.DB.prepare("SELECT at, vault FROM writes ORDER BY seq DESC LIMIT 12").all(),
    env.DB.prepare("SELECT week, COUNT(*) n, MAX(tx) tx FROM payouts GROUP BY week ORDER BY week DESC LIMIT 8").all(),
    env.DB.prepare("SELECT k, n FROM ctr WHERE k LIKE ?").bind(`app:${d}:%`).all(),
  ]);
  // "today" = since New York midnight, plus yesterday's share so the number doesn't drop to 0 at midnight
  const frac = (now - nyMidnightOf(now)) / DAY;
  const blend = async (k) => Math.round((await n(k + d)) + (await n(k + y)) * Math.max(0, 1 - frac));
  return {
    now, operator: env.OPERATOR || null, token: env.TOKEN || null, ticker: env.TICKER || "$ENGRAM", buy: env.BUY_URL || null, x: env.X_URL || "https://x.com/engramlayer",
    people: await n("vaults"), memories: await n("items"), savedToday: await blend("saved:"), readsToday: await blend("reads:"), readCallsToday: await blend("readcalls:"),
    apps: apps.results.map((r) => ({ app: r.k.split(":")[2], n: r.n })),
    week: { id: wk.id, start: wk.start, end: wk.end, points: await n("wpts:" + wk.id), earners: await n("earners:" + wk.id) },
    seals: seals.results, recent: lastWrites.results.map((w) => ({ at: w.at, who: w.vault.slice(0, 4) })), payouts: paidOut.results,
  };
}

// ---------------------------------------------------------------- seals
async function sealHour(env) {
  const out = [];
  for (let round = 0; round < 4; round++) {
    const { results } = await env.DB.prepare("SELECT seq, leaf FROM writes WHERE epoch IS NULL ORDER BY seq ASC LIMIT 1024").all();
    if (!results.length) break;
    const lv = await levels(results.map((r) => r.leaf));
    const root = lv[lv.length - 1][0];
    const e = await env.DB.prepare("INSERT INTO epochs (root, count, first_seq, last_seq, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id").bind(root, results.length, results[0].seq, results[results.length - 1].seq, Date.now()).first();
    await env.DB.batch(results.map((r, i) => env.DB.prepare("UPDATE writes SET epoch = ?, idx = ? WHERE seq = ? AND epoch IS NULL").bind(e.id, i, r.seq)));
    out.push({ epoch: e.id, root, count: results.length });
    if (results.length < 1024) break;
  }
  return out;
}
async function sealDetail(env, id) {
  const e = await env.DB.prepare("SELECT * FROM epochs WHERE id = ?").bind(id).first();
  if (!e) return err("no such seal", 404);
  const { results } = await env.DB.prepare("SELECT leaf FROM writes WHERE epoch = ? ORDER BY idx ASC").bind(id).all();
  return json({ ...e, memo: memoFor(e.id, e.root, e.count), leaves: results.map((r) => r.leaf), operator: env.OPERATOR || null }, 200, { "cache-control": "public, max-age=60" });
}
async function reportAnchor(req, env, id) {
  const { tx } = await req.json().catch(() => ({}));
  if (!/^0x[0-9a-f]{64}$/i.test(tx || "")) return err("tx hash required");
  const e = await env.DB.prepare("SELECT * FROM epochs WHERE id = ?").bind(id).first();
  if (!e) return err("no such seal", 404);
  if (e.tx) return json({ ok: true, tx: e.tx });
  const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [tx]), rpc("eth_getTransactionReceipt", [tx])]);
  if (!t || !rc || rc.status !== "0x1") return err("transaction not found or failed");
  if (!env.OPERATOR || t.from.toLowerCase() !== env.OPERATOR.toLowerCase()) return err("not sent by the Engram operator");
  if (memoFromCalldata(t.input) !== memoFor(e.id, e.root, e.count)) return err("memo does not match this seal");
  await env.DB.prepare("UPDATE epochs SET tx = ?, block = ?, anchored_at = ? WHERE id = ?").bind(tx.toLowerCase(), parseInt(rc.blockNumber, 16), Date.now(), id).run();
  return json({ ok: true });
}
async function proof(env, v, item) {
  const w = await env.DB.prepare("SELECT seq, h, at, leaf, epoch, idx FROM writes WHERE vault = ? AND item = ? ORDER BY seq DESC LIMIT 1").bind(v.id, item).first();
  if (!w) return err("unknown item", 404);
  if (w.epoch == null) return json({ pending: true, leaf: w.leaf });
  const e = await env.DB.prepare("SELECT * FROM epochs WHERE id = ?").bind(w.epoch).first();
  const { results } = await env.DB.prepare("SELECT leaf FROM writes WHERE epoch = ? ORDER BY idx ASC").bind(w.epoch).all();
  const lv = await levels(results.map((r) => r.leaf));
  const path = [];
  let i = w.idx;
  for (let d = 0; d < lv.length - 1; d++) { const s = i % 2 ? i - 1 : i + 1; if (s < lv[d].length) path.push([lv[d][s], i % 2 ? "L" : "R"]); i = Math.floor(i / 2); }
  return json({ vault: v.id, item, h: w.h, at: w.at, leaf: w.leaf, index: w.idx, path, epoch: e.id, root: e.root, count: e.count, memo: memoFor(e.id, e.root, e.count), tx: e.tx, operator: env.OPERATOR || null });
}

// ---------------------------------------------------------------- share cards
async function postCard(req, env) {
  const ip = await sha256hex("ip:" + (req.headers.get("cf-connecting-ip") || "?"));
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM cards WHERE ip = ? AND created_at > ?").bind(ip, Date.now() - DAY).first();
  if (n.n >= 30) return err("Too many cards today", 429);
  const b = await req.json().catch(() => null);
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(b?.png || "");
  if (!m || m[2].length > 900_000) return err("png required (max ~650 KB)");
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  const id = randomId(5);
  await env.DB.prepare("INSERT INTO cards (id, png, title, sub, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, bytes, String(b.title || "").slice(0, 90), String(b.sub || "").slice(0, 200), ip, Date.now()).run();
  await inc(env, "cards", 1);
  return json({ id, url: `/c/${id}` });
}

// ---------------------------------------------------------------- x402 (agent API, USDG by signature)
function requirements(env, resource, description) {
  return { x402Version: 1, error: "X-PAYMENT header is required", accepts: [{ scheme: "exact", network: "robinhood", chainId: 4663, maxAmountRequired: PRICE_USDG, resource, description, mimeType: "application/json", payTo: env.OPERATOR, maxTimeoutSeconds: 300, asset: USDG, extra: { name: "Global Dollar", version: "1" } }] };
}
async function x402(req, env, url, description) {
  if (!env.OPERATOR) return { res: err("payments are not configured", 503) };
  const head = req.headers.get("x-payment");
  const resource = url.origin + url.pathname;
  const no = (e) => ({ res: json({ ...requirements(env, resource, description), error: e }, 402) });
  if (!head) return { res: json(requirements(env, resource, description), 402) };
  let p;
  try { p = JSON.parse(atob(head)); } catch { return no("X-PAYMENT is not base64 JSON"); }
  const a = p?.payload?.authorization, sig = p?.payload?.signature;
  if (!a || !/^0x[0-9a-f]{130}$/i.test(sig || "") || !/^0x[0-9a-f]{64}$/i.test(a.nonce || "")) return no("bad payload");
  if (String(a.to).toLowerCase() !== env.OPERATOR.toLowerCase() || BigInt(a.value) < BigInt(PRICE_USDG)) return no("wrong payee or amount");
  const now = Math.floor(Date.now() / 1000);
  if (Number(a.validBefore) < now + 30 || Number(a.validAfter) > now) return no("authorization expired");
  if (await env.DB.prepare("SELECT 1 FROM x402 WHERE nonce = ?").bind(a.nonce.toLowerCase()).first()) return no("nonce already used");
  const s = sig.replace(/^0x/, "");
  const v = parseInt(s.slice(128, 130), 16);
  const data = "0xe3ee160e" + pad(a.from) + pad(a.to) + word(a.value) + word(a.validAfter) + word(a.validBefore) + pad(a.nonce) + word(v < 27 ? v + 27 : v) + s.slice(0, 64) + s.slice(64, 128);
  try { await rpc("eth_call", [{ from: env.OPERATOR, to: USDG, data }, "latest"]); }
  catch (e) { return no("payment rejected by Robinhood Chain: " + String(e.message).slice(0, 120)); }
  await env.DB.prepare("INSERT INTO x402 (nonce, payer, value, auth, resource, at) VALUES (?, ?, ?, ?, ?, ?)").bind(a.nonce.toLowerCase(), a.from.toLowerCase(), String(a.value), JSON.stringify({ ...a, signature: sig, data }), url.pathname, Date.now()).run();
  await inc(env, "x402", 1);
  return { receipt: btoa(JSON.stringify({ success: true, network: "robinhood", payer: a.from, settlement: "batched", nonce: a.nonce })) };
}

// ---------------------------------------------------------------- the store (one Durable Object)
let statsMemo = { at: 0, body: null };
let econMemo = { at: 0, body: null };
const nextSeal = () => { const h = 3_600_000; return Math.floor(Date.now() / h) * h + h + 120_000; };
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(SCHEMA);
    try { ctx.storage.sql.exec("ALTER TABLE epochs ADD COLUMN sig TEXT"); } catch {}
    this.db = adapter(ctx.storage);
    // One alarm drives everything: tail the chain every minute, seal + sign + anchor once an hour (no account cron).
    ctx.blockConcurrencyWhile(async () => { if ((await ctx.storage.getAlarm()) == null) await ctx.storage.setAlarm(Date.now() + 5_000); });
  }
  async alarm() {
    const env = { ...this.env, DB: this.db };
    try {
      const r = await tail(env);
      await this.ctx.storage.put("lastTail", { at: Date.now(), ...r });
    } catch (e) { await this.ctx.storage.put("lastTail", { at: Date.now(), error: String(e.message || e).slice(0, 200) }); }
    try {
      const due = (await this.ctx.storage.get("sealDue")) ?? nextSeal();
      if (Date.now() >= due) {
        await this.ctx.storage.put("sealDue", nextSeal());
        await sealHour(env);
        await operate(env).catch(() => {});
      } else await this.ctx.storage.put("sealDue", due);
    } finally { await this.ctx.storage.setAlarm(Date.now() + 60_000); }
  }
  async fetch(req) {
    const url = new URL(req.url);
    const env = { ...this.env, DB: this.db };
    try {
      if (url.pathname === "/internal/seal") return json({ sealed: await sealHour(env) });
      if (url.pathname === "/internal/card-meta") return json(await env.DB.prepare("SELECT title, sub FROM cards WHERE id = ?").bind(url.searchParams.get("id")).first());
      if (url.pathname === "/internal/card-png") {
        const c = await env.DB.prepare("SELECT png FROM cards WHERE id = ?").bind(url.searchParams.get("id")).first();
        return c ? new Response(new Uint8Array(c.png), { headers: { "content-type": "image/png" } }) : new Response("not found", { status: 404 });
      }
      if (url.pathname === "/api/stats") {
        if (Date.now() - statsMemo.at > 8000) statsMemo = { at: Date.now(), body: await stats(env) };
        return json(statsMemo.body);
      }
      if (url.pathname === "/api/graph") return json(await graph(env));
      if (url.pathname === "/internal/quota") {
        // in memory only (no storage writes): a soft daily limit per caller
        const day = new Date().toISOString().slice(0, 10), k = day + ":" + (url.searchParams.get("who") || "?");
        if (!this.quota || this.quota.day !== day) this.quota = { day, m: new Map() };
        const n = (this.quota.m.get(k) || 0) + 1;
        this.quota.m.set(k, n);
        return json({ used: n, limit: FREE_PER_DAY });
      }
      if (url.pathname === "/internal/x402") return json({ paid: await ctr(env, "x402") });
      if (url.pathname === "/api/economy") {
        if (Date.now() - econMemo.at > 10_000) econMemo = { at: Date.now(), body: { ...(await economy(env)), tail: (await this.ctx.storage.get("lastTail")) || null } };
        return json(econMemo.body);
      }
      if (url.pathname === "/api/admin/ingest" || url.pathname === "/api/admin/tail" || url.pathname === "/api/admin/recompute") {
        if (!env.ADMIN_SECRET || req.headers.get("authorization") !== `Bearer ${env.ADMIN_SECRET}`) return err("unauthorized", 401);
        if (url.pathname === "/api/admin/tail") return json(await tail(env));
        if (url.pathname === "/api/admin/recompute") return json({ done: 0, last: null, status: await status(env) });
        const b = await req.json();
        if (b.tail != null) await setTail(env, b.tail, b.clock);
        const touched = await apply(env, b.rows || {}, b.clock || null);
        econMemo.at = 0;
        return json({ ok: true, touched: touched.size });
      }
      return await route(req, env, url, url.pathname);
    } catch (e) {
      return err(String(e?.message || e).slice(0, 200), 500);
    }
  }
}

// ---------------------------------------------------------------- payouts, read from the chain (no state needed)
const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
let payoutCache = { at: 0, body: null };
async function chainPayouts(env) {
  if (Date.now() - payoutCache.at < 60_000 && payoutCache.body) return json(payoutCache.body, 200, { "cache-control": "public, max-age=60" });
  if (!env.OPERATOR) return json({ transfers: [] });
  try { return await chainPayoutsLive(env); }
  catch (e) {
    // The public RPCs throttle log queries; fall back to the payout ledger (every row carries its tx hash, checkable on chain).
    const { payouts = [] } = await (await store(env).fetch("https://do/api/payouts")).json().catch(() => ({}));
    const body = { transfers: payouts.filter((x) => x.tx).map((x) => ({ tx: x.tx, to: x.wallet, amount: Number(x.amount), at: x.at, block: null })), source: "ledger", note: String(e.message || e).slice(0, 80) };
    payoutCache = { at: Date.now() - 45_000, body };
    return json(body);
  }
}
async function chainPayoutsLive(env) {
  const head = parseInt(await rpc("eth_blockNumber", []), 16);
  let from = Number(env.FROM_BLOCK || head - 8_000_000);
  const logs = [];
  while (from <= head) {
    const to = Math.min(head, from + 8_900_000);
    logs.push(...(await rpc("eth_getLogs", [{ fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16), address: NVDA, topics: [TRANSFER, "0x" + pad(env.OPERATOR.toLowerCase())] }])));
    from = to + 1;
  }
  const transfers = logs.reverse().slice(0, 200).map((l) => ({ tx: l.transactionHash, block: parseInt(l.blockNumber, 16), to: "0x" + l.topics[2].slice(26), amount: Number(BigInt(l.data)) / 1e18, at: null }));
  const blocks = [...new Set(transfers.slice(0, 30).map((t) => t.block))];
  const times = Object.fromEntries(await Promise.all(blocks.map(async (b) => [b, parseInt((await rpc("eth_getBlockByNumber", ["0x" + b.toString(16), false])).timestamp, 16) * 1000])));
  transfers.forEach((t) => (t.at = times[t.block] ?? null));
  payoutCache = { at: Date.now(), body: { transfers, head, operator: env.OPERATOR } };
  return json(payoutCache.body, 200, { "cache-control": "public, max-age=60" });
}

// ---------------------------------------------------------------- worker entry
const store = (env) => env.STORE.get(env.STORE.idFromName("main"));
const memo = new Map(); // per-isolate memo for public reads, so a busy home page doesn't hammer the store
async function cached(key, ttl, make) {
  const m = memo.get(key);
  if (m && Date.now() - m.at < ttl) return new Response(m.body, { status: m.status, headers: m.headers });
  const r = await make();
  const body = await r.text();
  if (r.status === 200) memo.set(key, { at: Date.now(), body, status: r.status, headers: [...r.headers] });
  return new Response(body, { status: r.status, headers: r.headers });
}
// An embeddable badge: "engram score 87". Agents put it on their site, linked to their page.
function badgeSvg(score, name) {
  const v = score == null ? "–" : String(score), col = score == null ? "#6f665e" : score >= 70 ? "#ff7657" : score >= 40 ? "#ffb3a1" : "#a39a90";
  const w = 156 + v.length * 9;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="28" role="img" aria-label="Engram Score ${v}"><title>${esc(name)}: Engram Score ${v}/100</title><rect width="${w}" height="28" rx="7" fill="#050505"/><rect x="0.5" y="0.5" width="${w - 1}" height="27" rx="6.5" fill="none" stroke="#2a2420"/><g fill="#ff7657"><rect x="10" y="9" width="3" height="3"/><rect x="13" y="12" width="3" height="3"/><rect x="16" y="15" width="3" height="3"/><rect x="19" y="12" width="3" height="3"/><rect x="22" y="9" width="3" height="3"/></g><text x="32" y="18.5" font-family="Geist,Inter,Helvetica,Arial,sans-serif" font-size="12" font-weight="600" fill="#f6f1ec">Engram Score</text><text x="${w - 12}" y="18.5" text-anchor="end" font-family="Geist,Inter,Helvetica,Arial,sans-serif" font-size="13" font-weight="700" fill="${col}">${v}/100</text></svg>`;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const withCors = (r) => { r = new Response(r.body, r); for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v); return r; };
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    try {
      let m;
      if ((m = /^\/c\/([0-9a-f]{10})\.png$/.exec(p))) {
        return cached("png:" + m[1], 3600_000, async () => { const r = await store(env).fetch(`https://do/internal/card-png?id=${m[1]}`); return new Response(r.body, { status: r.status, headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" } }); });
      }
      if ((m = /^\/c\/([0-9a-f]{10})$/.exec(p))) {
        const c = await (await store(env).fetch(`https://do/internal/card-meta?id=${m[1]}`)).json().catch(() => null);
        const page = await env.ASSETS.fetch(new Request(new URL("/index.html", req.url)));
        if (!c) return page;
        const title = c.title ? `${c.title} · Engram` : "What my AI knows about me · Engram";
        return new HTMLRewriter()
          .on('meta[property="og:image"], meta[name="twitter:image"]', { element: (e) => e.setAttribute("content", `${url.origin}/c/${m[1]}.png`) })
          .on('meta[property="og:title"], meta[name="twitter:title"]', { element: (e) => e.setAttribute("content", title) })
          .on('meta[property="og:description"], meta[name="twitter:description"]', { element: (e) => e.setAttribute("content", c.sub || "Your AI finally remembers you. And pays you in stock.") })
          .on("title", { element: (e) => e.setInnerContent(esc(title)) })
          .transform(new Response(page.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } }));
      }
      if ((m = /^\/badge\/(\d{1,7})\.svg$/.exec(p))) {
        return cached("badge:" + m[1], 300_000, async () => {
          const pr = await (await store(env).fetch(new Request(new URL("/api/agent/" + m[1], req.url)))).json().catch(() => null);
          const sc = pr?.agg?.score ?? null;
          return new Response(badgeSvg(sc, pr?.agent?.name || `Agent #${m[1]}`), { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
        });
      }
      if ((m = /^\/a\/([^/]{1,64})$/.exec(p))) {
        const page = await env.ASSETS.fetch(new Request(new URL("/index.html", req.url)));
        const pr = await (await cached("/api/agent/" + m[1], 60_000, () => store(env).fetch(new Request(new URL("/api/agent/" + m[1], req.url))))).json().catch(() => null);
        if (!pr?.agent) return page;
        const g = pr.agg || {};
        const title = `${pr.agent.name} · Engram`;
        const desc = `Paid ${(g.paid_in || 0).toFixed(2)} USDG by ${g.payers || 0} payers · ${g.fb_n || 0} reviews (${g.fb_paid_n || 0} from clients who paid it). The memory of agent #${pr.agent.id} on Robinhood Chain.`;
        return new HTMLRewriter()
          .on('meta[property="og:title"], meta[name="twitter:title"]', { element: (e) => e.setAttribute("content", title) })
          .on('meta[property="og:description"], meta[name="twitter:description"], meta[name="description"]', { element: (e) => e.setAttribute("content", desc) })
          .on("title", { element: (e) => e.setInnerContent(esc(title)) })
          .transform(new Response(page.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=120" } }));
      }
      if (!p.startsWith("/api/")) return env.ASSETS.fetch(req);
      if (p === "/api/token") {
        const r = await cached("token", 60_000, async () => {
          let burned = 0;
          if (env.TOKEN) {
            try { const b = await rpc("eth_call", [{ to: env.TOKEN, data: "0x70a08231" + "000000000000000000000000000000000000000000000000000000000000dead" }, "latest"]); burned = Number(BigInt(b)) / 1e18; } catch {}
          }
          const x = await (await store(env).fetch("https://do/internal/x402")).json().catch(() => ({ paid: 0 }));
          return json({ token: env.TOKEN || null, ticker: env.TICKER || "$ENGRAM", burned, paidCalls: x.paid || 0, freePerDay: FREE_PER_DAY, pricePerCall: Number(PRICE_USDG) / 1e6 }, 200, { "cache-control": "public, max-age=60" });
        });
        return withCors(r);
      }
      // Free daily quota for the MCP / API (pages of this site don't count). Beyond it: pay per call over x402.
      if (req.method === "GET" && /^\/api\/(agent\/|agents$|payments\/|review\/prepare$)/.test(p) && req.headers.get("sec-fetch-site") !== "same-origin") {
        const who = await sha256hex("q:" + (req.headers.get("cf-connecting-ip") || "?"));
        const q = await (await store(env).fetch(`https://do/internal/quota?who=${who.slice(0, 24)}`)).json().catch(() => ({ used: 0, limit: FREE_PER_DAY }));
        if (q.used > q.limit) {
          const m2 = /^\/api\/agent\/([^/]+)/.exec(p);
          return withCors(json({ error: `Free quota of ${q.limit} calls a day used. Pay per call (0.001 USDG over x402) at ${url.origin}/api/v1/agent/${m2 ? m2[1] : ":id"}, or come back tomorrow.`, quota: q, paid: `${url.origin}/api/v1/agent/${m2 ? m2[1] : ":id"}` }, 402));
        }
      }
      let r;
      if (p === "/api/chain/payouts") r = await chainPayouts(env);
      else if (req.method === "GET" && p === "/api/graph") r = await cached(p, 60_000, () => store(env).fetch(req));
      else if (req.method === "GET" && (p === "/api/economy" || p === "/api/agents" || /^\/api\/agent\/[^/]+(\/memory)?$/.test(p)))
        r = await cached(p + url.search, p === "/api/economy" ? 10_000 : 20_000, () => store(env).fetch(req));
      else if (req.method === "GET" && (p === "/api/stats" || p === "/api/seals" || p === "/api/leaderboard" || p === "/api/payouts" || /^\/api\/seals\/\d+$/.test(p)))
        r = await cached(p + url.search, p === "/api/stats" ? 8000 : 30_000, () => store(env).fetch(req));
      else r = await store(env).fetch(req);
      r = new Response(r.body, r);
      for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v);
      return r;
    } catch (e) {
      return new Response(JSON.stringify({ error: String(e?.message || e).slice(0, 200) }), { status: 500, headers: { "content-type": "application/json", ...CORS } });
    }
  },
  async scheduled(_ev, env, ctx) {
    ctx.waitUntil(store(env).fetch("https://do/internal/seal"));
  },

};

async function route(req, env, url, p) {
  const M = req.method;
  if (p === "/api/agents") return json(await list(env, url));
  let pm;
  if ((pm = /^\/api\/payments\/(0x[0-9a-fA-F]{40})$/.exec(p))) return json(await paymentsFrom(env, pm[1].toLowerCase()));
  if (p === "/api/review/prepare") {
    const q = M === "POST" ? await req.json().catch(() => ({})) : Object.fromEntries(url.searchParams);
    const agentId = Number(String(q.agent || "").replace(/^#/, "")), client = String(q.client || "").toLowerCase(), tx = String(q.tx || "").toLowerCase(), value = Number(q.value);
    if (!Number.isInteger(agentId) || !/^0x[0-9a-f]{40}$/.test(client) || !/^0x[0-9a-f]{64}$/.test(tx)) return err("agent (id), client (your wallet) and tx (the payment) are required");
    if (!Number.isInteger(value) || value < 0 || value > 100) return err("value must be a whole number from 0 to 100");
    const c = await checkPayment(env, agentId, client, tx);
    if (c.error) return err(c.error);
    return json(await prepareReview({ agentId, client, tx, value, tag: String(q.tag || "").slice(0, 32), to: c.to, amount: c.amount }));
  }
  let am;
  if ((am = /^\/api\/agent\/([^/]{1,64})(\/memory)?$/.exec(p))) {
    const id = await resolve(env, decodeURIComponent(am[1]));
    const pr = id == null ? null : await profile(env, id);
    if (!pr) return err("No agent with that id, wallet or name on Robinhood Chain", 404);
    if (am[2]) return new Response(pr.memory, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    return json(pr);
  }
  if ((am = /^\/api\/v1\/agent\/([^/]{1,64})$/.exec(p))) {
    const pay = await x402(req, env, url, "Agent memory on Robinhood Chain (Engram)");
    if (pay.res) return pay.res;
    const id = await resolve(env, decodeURIComponent(am[1]));
    const pr = id == null ? null : await profile(env, id);
    const r = pr ? json(pr) : err("unknown agent", 404);
    r.headers.set("x-payment-response", pay.receipt);
    return r;
  }
  if (p === "/api/vault" && M === "POST") return createVault(req, env);
  if (p === "/api/card" && M === "POST") return postCard(req, env);
  if (p === "/api/seals") {
    const { results } = await env.DB.prepare("SELECT id, root, count, created_at, tx, block FROM epochs ORDER BY id DESC LIMIT ?").bind(Math.min(200, Number(url.searchParams.get("limit") || 48))).all();
    return json({ seals: results, operator: env.OPERATOR || null });
  }
  if (p === "/api/seals/pending") {
    const { results } = await env.DB.prepare("SELECT id, root, count FROM epochs WHERE tx IS NULL ORDER BY id ASC LIMIT 20").all();
    return json({ pending: results.map((e) => ({ ...e, memo: memoFor(e.id, e.root, e.count) })), operator: env.OPERATOR || null });
  }
  let m;
  if ((m = /^\/api\/seals\/(\d+)$/.exec(p))) return sealDetail(env, Number(m[1]));
  if ((m = /^\/api\/seals\/(\d+)\/anchor$/.exec(p)) && M === "POST") return reportAnchor(req, env, Number(m[1]));
  if (p === "/api/seal-now" && M === "POST") {
    if (!env.ADMIN_SECRET || req.headers.get("authorization") !== `Bearer ${env.ADMIN_SECRET}`) return err("unauthorized", 401);
    return json({ sealed: await sealHour(env) });
  }
  if (p === "/api/x402/pending") {
    const { results } = await env.DB.prepare("SELECT nonce, auth FROM x402 WHERE tx IS NULL ORDER BY at ASC LIMIT 50").all();
    return json({ pending: results.map((r) => ({ nonce: r.nonce, ...JSON.parse(r.auth) })) });
  }
  if ((m = /^\/api\/x402\/(0x[0-9a-f]{64})\/settled$/.exec(p)) && M === "POST") {
    const { tx } = await req.json().catch(() => ({}));
    const row = await env.DB.prepare("SELECT payer FROM x402 WHERE nonce = ?").bind(m[1]).first();
    if (!row) return err("unknown", 404);
    const used = await rpc("eth_call", [{ to: USDG, data: "0xe94a0102" + pad(row.payer) + pad(m[1]) }, "latest"]);
    if (BigInt(used) !== 1n) return err("not settled on-chain yet");
    await env.DB.prepare("UPDATE x402 SET tx = ? WHERE nonce = ?").bind(/^0x[0-9a-f]{64}$/i.test(tx || "") ? tx : "settled", m[1]).run();
    return json({ ok: true });
  }
  if (p === "/api/payouts/record" && M === "POST") {
    if (!env.ADMIN_SECRET || req.headers.get("authorization") !== `Bearer ${env.ADMIN_SECRET}`) return err("unauthorized", 401);
    const b = await req.json().catch(() => ({}));
    for (const r of b.rows || []) await env.DB.prepare("INSERT INTO payouts (week, vault, wallet, points, amount, tx, at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(String(b.week), String(r.vault || ""), String(r.wallet).toLowerCase(), Math.round(Number(r.points) || 0), String(r.amount), String(r.tx), Date.now()).run();
    return json({ ok: true });
  }
  if (p === "/api/payouts") {
    const { results } = await env.DB.prepare("SELECT week, wallet, points, amount, tx, at FROM payouts ORDER BY at DESC LIMIT 100").all();
    return json({ payouts: results });
  }
  if (p === "/api/leaderboard") {
    const wk = url.searchParams.get("week") || weekStart(Date.now()).id;
    const { results } = await env.DB.prepare("SELECT w.vault, w.pts points, v.wallet FROM wk w JOIN vaults v ON v.id = w.vault WHERE w.week = ? ORDER BY w.pts DESC LIMIT 1000").bind(wk).all();
    return json({ week: wk, rows: results.map((r) => ({ who: r.vault.slice(0, 6), points: r.points, wallet: r.wallet })) });
  }
  if (p === "/api/v1/memories") {
    const pay = await x402(req, env, url, M === "PUT" ? "Store encrypted memories (Engram)" : "Read encrypted memories (Engram)");
    if (pay.res) return pay.res;
    let v = await auth(req, env);
    if (!v) {
      const c = await createVault(new Request(req.url, { method: "POST", headers: req.headers, body: JSON.stringify({ agent: true }) }), env);
      if (c.status !== 200) return c;
      v = await auth(req, env);
    }
    const r = M === "PUT" ? await putItems(req, env, v) : await getItems(new Request(req.url, { headers: new Headers({ ...Object.fromEntries(req.headers), "x-app": "api" }) }), env, v, url);
    r.headers.set("x-payment-response", pay.receipt);
    return r;
  }

  const v = await auth(req, env);
  if (!v) return err("unauthorized", 401);
  if (p === "/api/items" && M === "GET") return getItems(req, env, v, url);
  if (p === "/api/items" && M === "PUT") return putItems(req, env, v);
  if (p === "/api/me" && M === "GET") return me(env, v);
  if (p === "/api/me" && M === "POST") return setMe(req, env, v);
  if (p === "/api/read" && M === "POST") {
    const app = appOf(req);
    if (JSON.parse(v.paused || "[]").includes(app)) return err(`${app} is paused in your notebook`, 403);
    const { n } = await req.json().catch(() => ({}));
    await logRead(env, v, app, Math.max(1, Math.min(100, Number(n) || 1)), Date.now());
    await touchDay(env, v, Date.now());
    return json({ ok: true });
  }
  if (p === "/api/proof") return proof(env, v, url.searchParams.get("item") || "");
  return err("not found", 404);
}
