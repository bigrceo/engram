// What the site reads from the Engram API: wallet memory cards and the live Hyperliquid tape.
import { useEffect, useState } from "react";
import SNAP from "../snapshot.json";
/** Answers baked in at build time: every page renders with real data on the first frame, then refreshes live. */
export const snap = <T,>(url: string | null): T | null => (url ? ((SNAP as Record<string, unknown>)[url] as T) ?? null : null);

export type Position = { coin: string; side: "LONG" | "SHORT"; usd: number; entry: number; liq: number | null; lev: number | null; upnl: number };
export type Liq = { coin: string; at: number; usd: number; pnl: number; side: string; hash: string };
export type Card = {
  address: string; score: number | null; parts: { record: number; pnl: number; win: number; survival: number } | null;
  accountValue: number; pnlAll: number; pnlMonth: number; volume: number; winRate: number | null; fills: number; firstAt: number | null; lastAt: number | null;
  topCoins: string[]; positions: Position[]; liquidations: Liq[]; elysium: { chain: number; hype: number; txs: number }; flags: string[];
  agent: { name: string; x: string; token: string; wallet: string } | null; memory: string;
};
export type Row = { address: string; name: string; agent: Card["agent"]; score: number | null; pnlAll: number; volume: number; accountValue: number; liquidations: number; hype: number; txs: number; flags: string[] };
export type Trade = { coin: string; side: string; usd: number; px: number; at: number; buyer: string; seller: string; tid: number };
export type Live = { now: number; trades: Trade[]; wallets: number; volume: number; graph?: { nodes: { id: string; v: number }[] } };

export function useJson<T>(url: string | null, every = 0) {
  const [d, set] = useState<T | null>(() => snap<T>(url));
  useEffect(() => {
    if (!url) return;
    const s0 = snap<T>(url); if (s0) set(s0);
    let on = true;
    const f = () => !document.hidden && fetch(url).then((r) => r.json()).then((j) => on && !j.error && set(j)).catch(() => {});
    f();
    const t = every ? setInterval(f, every) : null;
    return () => { on = false; if (t) clearInterval(t); };
  }, [url, every]);
  return d;
}

export const usd = (n: number | null | undefined) => {
  const v = Math.abs(n || 0);
  const s = v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e4 ? (v / 1e3).toFixed(1) + "k" : v >= 1 ? v.toFixed(0) : v.toFixed(2);
  return ((n || 0) < 0 ? "-$" : "$") + s;
};
export const int = (n: number | null | undefined) => (n || 0).toLocaleString("en-US");

/** A small pixel avatar drawn from the wallet, so every wallet has a face. */
export function pixels(seed: string) {
  let x = parseInt(seed.slice(2, 10) || "1", 16) >>> 0 || 1;
  const rnd = () => ((x = (x ^ (x << 13)) >>> 0), (x = (x ^ (x >>> 17)) >>> 0), (x = (x ^ (x << 5)) >>> 0), x / 4294967296);
  const cells: [number, number][] = [];
  for (let y = 0; y < 5; y++) for (let c = 0; c < 3; c++) if (rnd() < 0.5) { cells.push([c, y]); if (c < 2) cells.push([4 - c, y]); }
  return cells;
}
