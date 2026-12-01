// Bakes the API answers into the bundle at build time, so the site renders with real data instantly; live refresh follows.
import { AGENTS, WALLETS, card, live, short } from "../worker/src/hl.js";
import { readFileSync, writeFileSync } from "node:fs";
const ws = [...AGENTS.map((a) => a.wallet), ...WALLETS];
let l = await live();
for (let i = 0; i < 5 && !l.trades.length; i++) { await new Promise((r) => setTimeout(r, 3000)); l = await live(); }
if (!l.trades.length) { try { const old = JSON.parse(readFileSync(new URL("./src/snapshot.json", import.meta.url), "utf8")); l = old["/api/live"]; } catch {} }
const cards = [];
for (const w of ws) { for (let i = 0; i < 3; i++) { try { cards.push(await card(w)); break; } catch { await new Promise((r) => setTimeout(r, 1500)); } } }
const snap = { at: Date.now(), "/api/live": l, "/api/graph": l.graph,
  "/api/agents": { agents: cards.map((c) => ({ address: c.address, name: c.agent?.name || short(c.address), agent: c.agent, score: c.score, pnlAll: c.pnlAll, volume: c.volume, accountValue: c.accountValue, liquidations: c.liquidations.length, hype: c.elysium.hype, txs: c.elysium.txs, flags: c.flags })) } };
for (const c of cards) { snap[`/api/wallet/${c.address}`] = c; }
writeFileSync(new URL("./src/snapshot.json", import.meta.url), JSON.stringify(snap));
console.log("snapshot", cards.length, "wallets");
