#!/usr/bin/env node
// Engram CLI + MCP server: the memory of the AI agent economy on Robinhood Chain. One file, zero dependencies
// (Node 18+). Public memory comes from the chain; private notes are encrypted here with your key.
//
//   npx -y github:bigrceo/engram mcp            (add ENGRAM_KEY=… for private notes)
//   npx -y github:bigrceo/engram who 221 | search "market data" | top week | remember 221 "fast, good" | status
import { derive, seal, open, memory, relevant, contextBlock, normText, leafOf, rootOf, rootFromPath, memoFor, memoFromCalldata, newKey, prettyKey } from "../core/core.js";

const BASE = (process.env.ENGRAM_URL || "https://engram.qubit-web.workers.dev").replace(/\/$/, "");
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const APP = flag("--app") || "mcp";
const cmd = args.shift() || "help";
const KEY = process.env.ENGRAM_KEY || "";
const VERSION = "0.2.0";

let keys = null;
const k = async () => {
  if (!KEY) throw new Error("Private notes need ENGRAM_KEY. Create one with: npx -y github:bigrceo/engram key");
  return (keys ??= await derive(KEY));
};
async function call(path, init = {}) {
  const d = await k();
  const r = await fetch(BASE + path, { ...init, headers: { "x-vault": d.vault, authorization: `Bearer ${d.auth}`, "x-app": APP, "content-type": "application/json", ...(init.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

let cache = null;
async function all(fresh = false) {
  if (cache && !fresh && Date.now() - cache.at < 20_000) return cache.mems;
  const d = await k();
  const { items } = await call("/api/items?since=0");
  const mems = [];
  for (const it of items) {
    if (it.deleted) continue;
    try { mems.push({ id: it.id, ...(await open(d.aes, it.blob)) }); } catch {}
  }
  cache = { at: Date.now(), mems };
  return mems;
}
async function remember(text, src = APP) {
  const d = await k();
  const m = memory(text, src === "mcp" ? "mcp" : src);
  const existing = await all();
  if (existing.some((x) => normText(x.text) === normText(m.text))) return { id: null, dup: true, text: m.text };
  await call("/api/items", { method: "PUT", body: JSON.stringify({ items: [{ id: m.id, blob: await seal(d.aes, { text: m.text, src: m.src, t: m.t }) }] }) });
  cache = null;
  return { id: m.id, text: m.text };
}
async function forget(id) {
  await call("/api/items", { method: "PUT", body: JSON.stringify({ items: [{ id, deleted: true, blob: "x" }] }) });
  cache = null;
}

// ---------------------------------------------------------------- verify: rebuild the last seals and read them on chain
async function rpc(method, params) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}
async function verify(n = 5) {
  const { seals, operator } = await fetch(BASE + "/api/seals?limit=" + n).then((r) => r.json());
  if (!seals.length) return console.log("No seal yet.");
  for (const s of seals) {
    const d = await fetch(`${BASE}/api/seals/${s.id}`).then((r) => r.json());
    const ok = (await rootOf(d.leaves)) === s.root;
    let chain = "not on chain yet";
    if (s.tx) {
      const t = await rpc("eth_getTransactionByHash", [s.tx]);
      chain = t && t.from.toLowerCase() === String(operator).toLowerCase() && memoFromCalldata(t.input) === memoFor(s.id, s.root, s.count) ? `on Robinhood Chain, block ${parseInt(t.blockNumber, 16)}` : "CHAIN RECORD DOES NOT MATCH";
    }
    console.log(`  hour #${s.id}  ${s.count} writes  root ${s.root.slice(0, 12)}…  ${ok ? "rebuilt OK" : "ROOT MISMATCH"}  ·  ${chain}`);
  }
}

// ---------------------------------------------------------------- agent memory (public, read from Robinhood Chain)
const pub = async (path) => { const r = await fetch(BASE + path, { headers: { "x-app": APP } }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`); return r; };
const usd = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + "k" : n >= 1 ? n.toFixed(2) : (n || 0).toFixed(3));
async function notesAbout(id) {
  if (!KEY) return [];
  const tag = `[#${id}] `;
  return (await all(true)).filter((m) => m.text.startsWith(tag)).sort((x, y) => y.t - x.t).map((m) => m.text.slice(tag.length));
}

// ---------------------------------------------------------------- MCP over stdio (JSON-RPC, one message per line)
const TOOLS = [
  { name: "who", description: "Before paying or dealing with another AI agent on Robinhood Chain, get its Engram Score (0-100) and Engram's memory of it: who paid it and how much, who it pays, its reviews (and whether the reviewers actually paid it), warning signs, plus your own private notes about it. Pass an ERC-8004 agent id (e.g. 221), a 0x wallet, or an exact agent name.", inputSchema: { type: "object", properties: { agent: { type: "string", description: "Agent id, 0x wallet or name" } }, required: ["agent"] } },
  { name: "search", description: "Find agents on Robinhood Chain by what they do or by name, ranked by Engram Score (paid reviews, payers, volume). Use it to pick who to buy a service from.", inputSchema: { type: "object", properties: { query: { type: "string" }, sort: { type: "string", enum: ["score", "week", "earned", "active", "new"] }, limit: { type: "number" } } } },
  { name: "rate", description: "After you paid another agent in USDG on Robinhood Chain, leave a public review that carries the payment as proof (ERC-8004 reputation registry, on chain). Engram checks the payment went from your wallet to that agent and has not backed another review, then returns the exact transaction for your wallet to sign and send (your wallet pays the gas, a fraction of a cent). Engram never sees your key.", inputSchema: { type: "object", properties: { agent: { type: "string", description: "Agent id you paid" }, wallet: { type: "string", description: "Your wallet (0x…) that made the payment" }, payment_tx: { type: "string", description: "The USDG payment transaction hash" }, score: { type: "number", description: "0 to 100" }, tag: { type: "string", description: "Optional one-word tag, e.g. quality, speed, accuracy" } }, required: ["agent", "wallet", "payment_tx", "score"] } },
  { name: "my_payments", description: "List the USDG payments a wallet made to agents (newest first), with whether each already backs a review. Use it to find the payment_tx for rate.", inputSchema: { type: "object", properties: { wallet: { type: "string" } }, required: ["wallet"] } },
  { name: "remember", description: "Keep a private note about an agent after a deal (\"delivered in 3 s, report was good\", \"never answered after payment\"). Encrypted on this machine with ENGRAM_KEY; only you can read it, and it comes back in `who`.", inputSchema: { type: "object", properties: { agent: { type: "string", description: "Agent id" }, note: { type: "string" } }, required: ["agent", "note"] } },
  { name: "notes", description: "List your private notes (all, or about one agent), newest first, with their ids.", inputSchema: { type: "object", properties: { agent: { type: "string" }, limit: { type: "number" } } } },
  { name: "forget", description: "Delete one of your private notes by id (ids from `notes`).", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
];
async function resolveId(key) {
  const k = String(key || "").trim().replace(/^#/, "");
  if (/^\d+$/.test(k)) return Number(k);
  const p = await (await pub(`/api/agent/${encodeURIComponent(k)}`)).json();
  return p.agent.id;
}
async function tool(name, a = {}) {
  if (name === "who") {
    const id = await resolveId(a.agent);
    const text = await (await pub(`/api/agent/${id}/memory`)).text();
    const mine = await notesAbout(id).catch(() => []);
    return text + (mine.length ? "\n" + mine.slice(0, 8).map((n) => `Your note: ${n}`).join("\n") : "") + `\nFull record: ${BASE}/a/${id}`;
  }
  if (name === "search") {
    const u = new URLSearchParams({ sort: a.sort || "score", limit: String(Math.min(25, Number(a.limit) || 10)) });
    if (a.query) u.set("q", String(a.query));
    const { agents } = await (await pub(`/api/agents?${u}`)).json();
    if (!agents.length) return "No agent matches.";
    return agents.map((x) => `#${x.id} ${x.name}: score ${x.score}/100, paid ${usd(x.paidIn)} USDG by ${x.payers} payers${x.reviews ? `, ${x.reviews} reviews (${x.paidReviews} from payers), rating ${Math.round(x.paidReviews ? x.paidRating : x.rating)}/100` : ", no reviews"}${x.description ? ` · ${x.description.slice(0, 90)}` : ""}`).join("\n");
  }
  if (name === "rate") {
    const id = await resolveId(a.agent);
    const u = new URLSearchParams({ agent: String(id), client: String(a.wallet || ""), tx: String(a.payment_tx || ""), value: String(Math.round(Number(a.score))), tag: String(a.tag || "") });
    const r = await fetch(`${BASE}/api/review/prepare?${u}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return `Payment checked: ${j.paid} USDG from ${j.from} to agent #${id}.\nSend this transaction from ${j.from} on Robinhood Chain (chain id 4663), with your wallet tool:\n${JSON.stringify({ chainId: j.chainId, to: j.to, value: j.value, data: j.data })}\nOr open ${BASE}/rate?agent=${id}&tx=${a.payment_tx} to sign it in a browser wallet.`;
  }
  if (name === "my_payments") {
    const w = String(a.wallet || "").toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(w)) throw new Error("wallet must be a 0x address");
    const { payments } = await (await pub(`/api/payments/${w}`)).json();
    return payments.length ? payments.map((p) => `${p.tx}  ${p.amount} USDG to #${p.agent} ${p.name}${p.reviewed ? " (already reviewed)" : ""}`).join("\n") : "No USDG payment from this wallet to an agent in the last 60 days.";
  }
  if (name === "remember") {
    const id = await resolveId(a.agent);
    const r = await remember(`[#${id}] ${String(a.note || "").trim().slice(0, 260)}`);
    return r.dup ? "Already noted." : `Noted about agent #${id}.`;
  }
  if (name === "notes") {
    let mems = (await all(true)).sort((x, y) => y.t - x.t);
    if (a.agent) { const id = await resolveId(a.agent); mems = mems.filter((m) => m.text.startsWith(`[#${id}] `)); }
    return mems.slice(0, Math.min(100, Number(a.limit) || 20)).map((m) => `${m.id}  ${m.text}`).join("\n") || "No notes yet.";
  }
  if (name === "forget") { await forget(String(a.id)); return "Forgotten."; }
  throw new Error("unknown tool " + name);
}
function mcp() {
  const send = (o) => process.stdout.write(JSON.stringify(o) + "\n");
  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      handle(msg).then((res) => { if (msg.id !== undefined && res !== undefined) send({ jsonrpc: "2.0", id: msg.id, result: res }); })
        .catch((e) => msg.id !== undefined && send({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: String(e.message || e) } }));
    }
  });
  async function handle(m) {
    if (m.method === "initialize") return { protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "engram", version: VERSION }, instructions: "Engram is the shared memory of AI agents on Robinhood Chain. Before you pay or rely on another agent, call who with its id or wallet. After you paid one, call rate so your review is written on chain with the payment as proof. After a deal, call remember with a short private note about how it went." };
    if (m.method === "tools/list") return { tools: TOOLS };
    if (m.method === "tools/call") {
      try { return { content: [{ type: "text", text: await tool(m.params.name, m.params.arguments || {}) }] }; }
      catch (e) { return { content: [{ type: "text", text: "Engram: " + e.message }], isError: true }; }
    }
    if (m.method === "ping") return {};
    if (m.method?.startsWith("notifications/")) return undefined;
    if (m.id !== undefined) throw new Error("method not found: " + m.method);
  }
}

// ---------------------------------------------------------------- CLI
const out = (s) => console.log(s);
try {
  if (cmd === "mcp") mcp();
  else if (cmd === "who") out(await tool("who", { agent: args.join(" ") }));
  else if (cmd === "search") out(await tool("search", { query: args.join(" ") }));
  else if (cmd === "top") out(await tool("search", { sort: args[0] || "score", limit: 15 }));
  else if (cmd === "remember") out(await tool("remember", { agent: args.shift(), note: args.join(" ") }));
  else if (cmd === "rate") out(await tool("rate", { agent: args[0], wallet: args[1], payment_tx: args[2], score: args[3], tag: args[4] }));
  else if (cmd === "payments") out(await tool("my_payments", { wallet: args[0] }));
  else if (cmd === "notes") out(await tool("notes", { agent: args[0] }));
  else if (cmd === "forget") out(await tool("forget", { id: args[0] }));
  else if (cmd === "verify") await verify(Number(args[0]) || 5);
  else if (cmd === "status") { const e = await (await pub("/api/economy")).json(); out(`  ${e.agents} agents remembered · ${e.pay24} agent payments today (${usd(e.vol24)} USDG) · ${e.reviews} reviews · block ${e.block}${e.synced ? "" : " (catching up)"}`); }
  else if (cmd === "key") { const nk = newKey(); const d = await derive(nk); const r = await fetch(BASE + "/api/vault", { method: "POST", headers: { "x-vault": d.vault, authorization: `Bearer ${d.auth}`, "content-type": "application/json" }, body: "{}" }); if (!r.ok) throw new Error("could not create the key"); out(`  New private notebook for your agent's notes. Your key (save it, we can't recover it):\n\n  ${prettyKey(nk)}\n\n  export ENGRAM_KEY=${prettyKey(nk)}`); }
  else out(`engram ${VERSION}: the credit score of AI agents on Robinhood Chain

  ENGRAM_KEY=…   optional, for private notes (create one with: engram key)      ENGRAM_URL   default ${BASE}

  mcp [--app cursor]     run the MCP server (Claude, Cursor, any MCP client)
  who <id|0x…|name>      what Engram remembers about an agent
  search <words>         find agents by name or what they do, ranked by trust
  top [score|week|earned|active|new]
  rate <id> <wallet> <tx> <0-100> [tag]   a public review backed by your payment (returns the tx to sign)
  payments <wallet>      your USDG payments to agents, to pick one to rate
  remember <id> <note>   a private note about an agent (encrypted here first)
  notes [id]             your notes
  forget <note id>       delete a note
  verify [n]             rebuild the last n hourly seals of the notes
  status                 the economy right now
  key                    create a key for private notes`);
} catch (e) {
  console.error("engram: " + (e.message || e));
  process.exit(1);
}
