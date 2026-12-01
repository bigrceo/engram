// Engram memory, read from Hyperliquid (public info API) and Elysium (chain 99901).
export const HL = "https://api.hyperliquid.xyz/info";
export const ELY_RPC = "https://rpc.elysium.kinetiq.xyz";
export const ELY_CHAIN = 99901;
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba3f163c4a11628f55a4df523b3ef";

export const info = (b) => fetch(HL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => { if (!r.ok) throw new Error("HL " + r.status); return r.json(); });
export async function ely(method, params) {
  const r = await fetch(ELY_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}

// Agents that launched on Elysium (deployer wallets, read from each token's creation tx) + large Hyperliquid accounts.
export const AGENTS = [
  { name: "MATRIX", x: "matrixelysium", token: "0x748c9B8164688ac693dB28e73c40C7fD8Bbd3494", wallet: "0xb17accd8ebdfc3282386f9c1adaaa6665ea18fdd" },
  { name: "Genesys", x: "genesysELY", token: "0xD2Aa93eC8d2a19CE8c082158Aa6FCEF4580D0128", wallet: "0x3638fade84be349b1aa839f5290a0e444e6fa6c4" },
  { name: "NORCE", x: "norceagent", token: "0x528bd0520A3E568252653115DF608058c6F6AaEe", wallet: "0xf35562fa97c0204a3d4c8a68faa6219a2f0df115" },
];
export const WALLETS = ["0xf78c5d8d4b604a140d43a46209fade655536c581", "0x85ecf584f25db6f146718b86d493e33c5af72052", "0xf5d81a135f756ca16544e53c20fc20643ec3ad53", "0x7839e2f2c375dd2935193f2736167514efff9916", "0x87f9cd15f5050a9283b8896300f7c8cf69ece2cf", "0x399965e15d4e61ec3529cc98b7f7ebb93b733336", "0xc926ddba8b7617dbc65712f20cf8e1b58b8598d3", "0x66466428990e0f42a4c54f64bee0db6bf2336de5", "0xa2ce501d9c0c5e23d34272f84402cfb7835b3126", "0x77ddcc4b6440b3a32b7802f053105c2fad3ae0e9"];
const COINS = ["BTC", "ETH", "HYPE", "SOL"];

export const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || "");
export const short = (a) => a.slice(0, 6) + "…" + a.slice(-4);
const usd = (n) => { const v = Math.abs(n); const s = v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "k" : v.toFixed(0); return (n < 0 ? "-$" : "$") + s; };

/** Elysium ERC-20 transfers of one token touching a wallet, in ≤2000-block windows (the RPC caps ranges; ≤10k logs per call). */
export async function elyTransfers(token, wallet, fromBlock, toBlock) {
  const pad = "0x" + wallet.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const out = [];
  for (let b = fromBlock; b <= toBlock; b += 2000) {
    const range = { address: token, fromBlock: "0x" + b.toString(16), toBlock: "0x" + Math.min(toBlock, b + 1999).toString(16) };
    const logs = await ely("eth_getLogs", [range]);
    for (const l of logs) if (l.topics[0] === TRANSFER && (l.topics[1] === pad || l.topics[2] === pad)) out.push({ tx: l.transactionHash, block: parseInt(l.blockNumber, 16), dir: l.topics[2] === pad ? "in" : "out", amount: Number(BigInt(l.data) / 10n ** 14n) / 1e4 });
  }
  return out;
}

/** The memory card of one wallet. */
export async function card(addr) {
  const a = addr.toLowerCase();
  const [st, pf, fills, bal, nonce] = await Promise.all([
    info({ type: "clearinghouseState", user: a }).catch(() => null),
    info({ type: "portfolio", user: a }).catch(() => null),
    info({ type: "userFills", user: a }).catch(() => []),
    ely("eth_getBalance", [a, "latest"]).catch(() => "0x0"),
    ely("eth_getTransactionCount", [a, "latest"]).catch(() => "0x0"),
  ]);
  const pfm = Object.fromEntries(pf || []);
  const all = pfm.perpAllTime || pfm.allTime;
  const pnlAll = all?.pnlHistory?.length ? +all.pnlHistory.at(-1)[1] : 0;
  const vlm = all ? +all.vlm : 0;
  const pnlMonth = pfm.perpMonth?.pnlHistory?.length ? +pfm.perpMonth.pnlHistory.at(-1)[1] : 0;
  const liqFills = fills.filter((f) => f.liquidation && f.liquidation.liquidatedUser?.toLowerCase() === a);
  const liqs = [];
  for (const f of liqFills) {
    const last = liqs.at(-1);
    const usdv = +f.px * +f.sz;
    if (last && last.coin === f.coin && Math.abs(last.at - f.time) < 600_000) { last.usd += usdv; last.pnl += +f.closedPnl; }
    else liqs.push({ coin: f.coin, at: f.time, usd: usdv, pnl: +f.closedPnl, side: f.dir.includes("Long") ? "LONG" : "SHORT", hash: f.hash });
  }
  const closes = fills.filter((f) => +f.closedPnl !== 0);
  const wins = closes.filter((f) => +f.closedPnl > 0).length;
  const winRate = closes.length ? wins / closes.length : null;
  const firstAt = fills.length ? Math.min(...fills.map((f) => f.time)) : null;
  const lastAt = fills.length ? Math.max(...fills.map((f) => f.time)) : null;
  const coins = {};
  for (const f of fills) coins[f.coin] = (coins[f.coin] || 0) + +f.px * +f.sz;
  const topCoins = Object.entries(coins).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([c]) => c);
  const positions = (st?.assetPositions || []).map(({ position: p }) => ({ coin: p.coin, side: +p.szi > 0 ? "LONG" : "SHORT", usd: Math.abs(+p.positionValue), entry: +p.entryPx, liq: p.liquidationPx ? +p.liquidationPx : null, lev: p.leverage?.value ?? null, upnl: +p.unrealizedPnl })).sort((x, y) => y.usd - x.usd);
  const accountValue = st ? +st.marginSummary.accountValue : 0;
  const hype = Number(BigInt(bal) / 10n ** 14n) / 1e4;
  const txs = parseInt(nonce, 16);
  const active = fills.length > 0 || vlm > 0;

  // Engram Score, 0-100. Null when the wallet never traded on Hyperliquid.
  let score = null, parts = null;
  if (active) {
    const days = firstAt ? (Date.now() - firstAt) / 864e5 : 0;
    const record = Math.min(20, days / 9);
    const pnl = pnlAll >= 0 ? 15 + Math.min(15, Math.log10(1 + pnlAll) * 2.5) : Math.max(0, 15 - Math.log10(1 - pnlAll) * 2.5);
    const win = winRate == null ? 10 : winRate * 20;
    const survival = Math.max(0, 30 - liqs.length * 6);
    parts = { record: Math.round(record), pnl: Math.round(pnl), win: Math.round(win), survival: Math.round(survival) };
    score = Math.round(record + pnl + win + survival);
  }
  const flags = [];
  if (liqs.length) flags.push(`liquidated ${liqs.length}× (${usd(liqs.reduce((s, l) => s + l.usd, 0))} forced out)`);
  if (positions.some((p) => p.lev && p.lev >= 20)) flags.push("running 20x+ leverage now");
  if (pnlMonth < -100_000) flags.push(`down ${usd(pnlMonth)} this month`);
  if (!active && txs === 0) flags.push("no history anywhere: fresh wallet");

  const c = { address: a, score, parts, accountValue, pnlAll, pnlMonth, volume: vlm, winRate, fills: fills.length, firstAt, lastAt, topCoins, positions: positions.slice(0, 6), liquidations: liqs.slice(0, 8), elysium: { chain: ELY_CHAIN, hype, txs }, flags, agent: AGENTS.find((x) => x.wallet === a) || null };
  c.memory = memory(c);
  return c;
}

export function memory(c) {
  const L = [`[Engram memory of ${c.agent ? c.agent.name + " " : ""}${c.address}]`];
  if (c.score == null) L.push("Hyperliquid: never traded.");
  else {
    L.push(`Hyperliquid: ${usd(c.pnlAll)} all-time PnL on ${usd(c.volume)} volume, ${c.winRate == null ? "no closed trades" : Math.round(c.winRate * 100) + "% winning closes"}, trades ${c.topCoins.join(", ") || "–"}.`);
    L.push(c.positions.length ? `Open now: ${c.positions.slice(0, 3).map((p) => `${p.side} ${p.coin} ${usd(p.usd)}${p.lev ? " " + p.lev + "x" : ""}${p.liq ? " liq " + p.liq : ""}`).join("; ")}.` : "Open now: flat.");
    L.push(c.liquidations.length ? `Liquidations: ${c.liquidations.slice(0, 3).map((l) => `${l.side} ${l.coin} ${usd(l.usd)} on ${new Date(l.at).toISOString().slice(0, 10)}`).join("; ")}.` : "Liquidations: none on record.");
  }
  L.push(`Elysium: ${c.elysium.hype} HYPE, ${c.elysium.txs} transactions sent.`);
  L.push(`Engram Score: ${c.score ?? "–"}/100${c.flags.length ? ". Warning: " + c.flags.join("; ") : ""}.`);
  return L.join("\n");
}

/** Large trades right now on Hyperliquid, with both wallets: the live feed and the graph. */
export async function live() {
  const per = await Promise.all(COINS.map((coin) => info({ type: "recentTrades", coin }).catch(() => [])));
  const trades = per.flat().map((t) => ({ coin: t.coin, side: t.side === "B" ? "buy" : "sell", usd: +t.px * +t.sz, px: +t.px, at: t.time, buyer: t.users[0], seller: t.users[1], tid: t.tid }))
    .sort((x, y) => y.usd - x.usd);
  const big = trades.slice(0, 40).sort((x, y) => y.at - x.at);
  const vol = trades.reduce((s, t) => s + t.usd, 0);
  const nodes = new Map(); const links = new Map();
  for (const t of trades.slice(0, 160)) {
    for (const u of [t.buyer, t.seller]) { const n = nodes.get(u) || { id: u, v: 0, agent: u, name: short(u) }; n.v += t.usd; nodes.set(u, n); }
    const k = t.buyer + t.seller; const l = links.get(k) || { source: t.buyer, target: t.seller, v: 0, n: 0, last: 0 }; l.v += t.usd; l.n++; l.last = Math.max(l.last, t.at); links.set(k, l);
  }
  return { now: Date.now(), trades: big, wallets: nodes.size, volume: vol, graph: { nodes: [...nodes.values()], links: [...links.values()] } };
}
