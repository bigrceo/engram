#!/usr/bin/env node
// Unforget CLI + MCP server. One file, zero dependencies (Node 18+). Your key never leaves this machine:
// memories are decrypted here, ranked here, and only ciphertext travels.
//
//   UNFORGET_KEY=XXXX-… npx -y github:bigrceo/unforget mcp [--app cursor]
//   npx -y github:bigrceo/unforget recall "dinner ideas" | remember "I moved to Lyon" | list | forget <id> | verify | status
import { derive, seal, open, memory, relevant, contextBlock, normText, leafOf, rootOf, rootFromPath, memoFor, memoFromCalldata, newKey, prettyKey } from "../core/core.js";

const BASE = (process.env.UNFORGET_URL || "https://unforget.qubit-web.workers.dev").replace(/\/$/, "");
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const APP = flag("--app") || "mcp";
const cmd = args.shift() || "help";
const KEY = process.env.UNFORGET_KEY || "";
const VERSION = "0.1.0";

let keys = null;
const k = async () => {
  if (!KEY) throw new Error("Set UNFORGET_KEY (your key from unforget.fun/notebook).");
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

// ---------------------------------------------------------------- MCP over stdio (JSON-RPC, one message per line)
const TOOLS = [
  { name: "recall", description: "Recall what the user's Unforget notebook says that is relevant to a topic or question. Use it at the start of a task to personalise your answer (diet, job, people, preferences, projects).", inputSchema: { type: "object", properties: { query: { type: "string", description: "Topic or question" }, limit: { type: "number", description: "Max memories (default 8)" } }, required: ["query"] } },
  { name: "remember", description: "Save a durable fact about the user to their Unforget notebook (encrypted on this machine first). Use for facts that will still be true next month: preferences, people, job, goals. One short sentence in first person, e.g. \"I'm vegetarian\".", inputSchema: { type: "object", properties: { fact: { type: "string" } }, required: ["fact"] } },
  { name: "list_recent", description: "List the most recent memories in the user's notebook, newest first, with their ids.", inputSchema: { type: "object", properties: { limit: { type: "number" } } } },
  { name: "forget", description: "Remove a memory from the notebook by id (get ids from list_recent).", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
];
async function tool(name, a = {}) {
  if (name === "recall") {
    const mems = relevant(await all(true), String(a.query || ""), Math.min(25, Number(a.limit) || 8));
    return mems.length ? contextBlock(mems).trim() : "The notebook is empty.";
  }
  if (name === "remember") { const r = await remember(String(a.fact || "")); return r.dup ? `Already in the notebook: ${r.text}` : `Saved: ${r.text}`; }
  if (name === "list_recent") {
    const mems = (await all(true)).sort((x, y) => y.t - x.t).slice(0, Math.min(100, Number(a.limit) || 20));
    return mems.map((m) => `${m.id}  ${m.text}`).join("\n") || "The notebook is empty.";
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
    if (m.method === "initialize") return { protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "unforget", version: VERSION }, instructions: "The user's personal memory. Call recall at the start of a conversation or task to know who they are; call remember when they share a durable fact about themselves." };
    if (m.method === "tools/list") return { tools: TOOLS };
    if (m.method === "tools/call") {
      try { return { content: [{ type: "text", text: await tool(m.params.name, m.params.arguments || {}) }] }; }
      catch (e) { return { content: [{ type: "text", text: "Unforget: " + e.message }], isError: true }; }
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
  else if (cmd === "recall") out(await tool("recall", { query: args.join(" ") }));
  else if (cmd === "remember") out(await tool("remember", { fact: args.join(" ") }));
  else if (cmd === "list") out(await tool("list_recent", { limit: Number(args[0]) || 20 }));
  else if (cmd === "forget") out(await tool("forget", { id: args[0] }));
  else if (cmd === "verify") await verify(Number(args[0]) || 5);
  else if (cmd === "status") { const s = await fetch(BASE + "/api/stats").then((r) => r.json()); out(`  ${s.people} ${s.people === 1 ? "notebook" : "notebooks"} · ${s.memories} memories · ${s.savedToday} saved today · week ${s.week.id}: ${s.week.points} points by ${s.week.earners}`); if (KEY) { const me = await call("/api/me"); out(`  you: ${me.memories} memories · ${me.weekPoints} points this week (#${me.rank}) · wallet ${me.wallet || "not set"}`); } }
  else if (cmd === "key") { const nk = newKey(); const d = await derive(nk); const r = await fetch(BASE + "/api/vault", { method: "POST", headers: { "x-vault": d.vault, authorization: `Bearer ${d.auth}`, "content-type": "application/json" }, body: "{}" }); if (!r.ok) throw new Error("could not create the notebook"); out(`  New notebook. Your key (save it, we can't recover it):\n\n  ${prettyKey(nk)}\n\n  export UNFORGET_KEY=${prettyKey(nk)}`); }
  else out(`unforget ${VERSION}: your AI memory, from the terminal

  UNFORGET_KEY=…   your key (unforget.fun/notebook)       UNFORGET_URL   default ${BASE}

  mcp [--app cursor]   run the MCP server (Claude Desktop, Cursor, any MCP client)
  recall <question>    the memories relevant to a question
  remember <fact>      add a fact (encrypted here first)
  list [n]             latest memories with ids
  forget <id>          remove one
  verify [n]           rebuild the last n hourly seals and read them on Robinhood Chain
  status               network and personal numbers
  key                  create a new notebook and print its key`);
} catch (e) {
  console.error("unforget: " + (e.message || e));
  process.exit(1);
}
