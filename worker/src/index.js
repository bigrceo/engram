// Engram API: wallet memory for agents trading on Hyperliquid, from Elysium.
import { DurableObject } from "cloudflare:workers";
import { AGENTS, WALLETS, card, isAddr, live, short } from "./hl.js";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type,authorization,mcp-session-id,mcp-protocol-version", "access-control-max-age": "86400" };
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS, ...h } });

async function cached(ctx, key, ttl, make) {
  const c = caches.default; const k = new Request("https://cache.engram/" + key);
  const hit = await c.match(k); if (hit) return hit;
  const r = await make();
  if (r.ok) { const copy = new Response(r.clone().body, r); copy.headers.set("cache-control", `public, max-age=${ttl}`); ctx.waitUntil(c.put(k, copy)); }
  return r;
}

function badge(score) {
  const s = score == null ? "–" : String(score);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="28" viewBox="0 0 132 28"><rect width="132" height="28" rx="6" fill="#0e0e0e"/><rect x="84" width="48" height="28" rx="6" fill="#ff7657"/><rect x="84" width="8" height="28" fill="#ff7657"/><text x="12" y="18" fill="#f6f1ec" font-family="Inter,Arial,sans-serif" font-size="12" font-weight="600">engram</text><text x="108" y="18.5" text-anchor="middle" fill="#1c0904" font-family="Inter,Arial,sans-serif" font-size="13" font-weight="700">${s}</text></svg>`;
}

// MCP over streamable HTTP (JSON responses). One tool: recall.
const TOOLS = [{ name: "recall", description: "Memory of a wallet before you trade with it or copy it: Hyperliquid PnL, open positions, liquidations, win rate, Elysium activity and an Engram Score out of 100.", inputSchema: { type: "object", properties: { wallet: { type: "string", description: "0x address" } }, required: ["wallet"] } }];
async function mcp(req) {
  if (req.method !== "POST") return json({ error: "POST JSON-RPC" }, 405);
  const m = await req.json().catch(() => null);
  if (!m) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
  const ok = (result) => json({ jsonrpc: "2.0", id: m.id, result });
  if (m.method === "initialize") return ok({ protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "engram", version: "1.0.0" } });
  if (m.method?.startsWith("notifications/")) return new Response(null, { status: 202, headers: CORS });
  if (m.method === "tools/list") return ok({ tools: TOOLS });
  if (m.method === "tools/call") {
    const w = m.params?.arguments?.wallet;
    if (!isAddr(w)) return ok({ isError: true, content: [{ type: "text", text: "wallet must be a 0x address" }] });
    const c = await card(w);
    return ok({ content: [{ type: "text", text: c.memory }] });
  }
  if (m.method === "ping") return ok({});
  return json({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "unknown method" } });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url); const p = url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    try {
      if (p === "/mcp") return await mcp(req);
      let m;
      if ((m = /^\/api\/wallet\/(0x[0-9a-fA-F]{40})(\/memory)?$/.exec(p))) {
        const r = await cached(ctx, "w/" + m[1].toLowerCase(), 60, async () => json(await card(m[1])));
        if (!m[2]) return r;
        const c = await r.json();
        return new Response(c.memory, { headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
      }
      if (p === "/api/live") return await cached(ctx, "live", 10, async () => json(await live()));
      if (p === "/api/graph") return await cached(ctx, "graph", 20, async () => json((await live()).graph));
      if (p === "/api/agents") return await cached(ctx, "agents", 120, async () => {
        const list = await Promise.all([...AGENTS.map((a) => a.wallet), ...WALLETS].map((w) => card(w).catch(() => null)));
        return json({ agents: list.filter(Boolean).map((c) => ({ address: c.address, name: c.agent?.name || short(c.address), agent: c.agent, score: c.score, pnlAll: c.pnlAll, volume: c.volume, accountValue: c.accountValue, liquidations: c.liquidations.length, hype: c.elysium.hype, txs: c.elysium.txs, flags: c.flags })) });
      });
      if (p === "/api/stats") return json({ ticker: env.TICKER || "$ENGRAM", token: env.TOKEN || null, chain: 99901 });
      if ((m = /^\/badge\/(0x[0-9a-fA-F]{40})\.svg$/.exec(p))) { const c = await card(m[1]); return new Response(badge(c.score), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=300", ...CORS } }); }
      if (p.startsWith("/api/")) return json({ error: "not found" }, 404);
    } catch (e) { return json({ error: String(e.message || e) }, 502); }
    return env.ASSETS.fetch(req);
  },
};

// Kept so the existing Durable Object migration stays valid; holds nothing.
export class Store extends DurableObject { async fetch() { return new Response("ok"); } }
