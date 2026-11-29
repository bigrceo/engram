// The agent economy, as the site reads it: one shared poller, plus small formatters.
import { useEffect, useState } from "react";

export type AgentLite = { id: number; name: string; named: boolean; image: string | null; wallet: string; owner: string; x402: boolean; description: string };
export type Payment = { tx: string; at: number; amount: number; from: { agent: number | null; name: string; address: string }; to: { agent: number | null; name: string; address: string } };
export type Economy = {
  now: number; block: number; synced: boolean; agents: number; named: number; active7: number; pay24: number; vol24: number; reviews: number;
  recent: Payment[];
  earners: (AgentLite & { score: number; in7: number; paidIn: number; payers: number; rating: number | null; reviews: number })[];
  trusted: (AgentLite & { score: number; trust: number; paidIn: number; payers: number; paidReviews: number; paidRating: number | null; rating: number | null; reviews: number })[];
  reviewsRecent: { agent: number; name: string; client: string; value: number; tag: string; at: number; tx: string; paid: boolean; proofState: string | null }[];
  proofs?: { proven: number; linked: number; reused: number };
  newest: (AgentLite & { at: number })[];
};
export type Listed = AgentLite & { score: number; alive: boolean | null; at: number; paidIn: number; paidOut: number; in7: number; payers: number; payees: number; reviews: number; rating: number | null; paidReviews: number; paidRating: number | null; lastAt: number | null; trust: number };
export type Profile = {
  agent: AgentLite & { live: { ok: boolean; at: number; kind: string; status: number; ms: number; okAt: number | null } | null; uri: string; services: { name: string; endpoint: string }[]; reg_at: number; reg_block: number; ownerAgents: number };
  agg: { score?: number; parts?: { total: number; money: number; payers: number; reviews: number; alive: number; record: number; cuts: string[] }; circular?: number; indep_payers?: number; paid_in?: number; paid_out?: number; n_in?: number; n_out?: number; payers?: number; payees?: number; in7?: number; fb_n?: number; fb_clients?: number; fb_avg?: number | null; fb_paid_n?: number; fb_paid_avg?: number | null; first_at?: number; last_at?: number; trust?: number };
  payers: { address: string; agent: number | null; name: string | null; amount: number; n: number; last: number }[];
  payees: { address: string; agent: number | null; name: string | null; amount: number; n: number; last: number }[];
  payments: { tx: string; at: number; amount: number; dir: "in" | "out"; other: { agent: number | null; name: string | null; address: string } }[];
  reviews: { client: string; idx: number; value: number; tag1: string; tag2: string; uri: string; at: number; tx: string; revoked: boolean; client_agent: number | null; client_name: string | null; paid: boolean; proof: string | null; proofState: string | null }[];
  reviewsGiven: number; flags: string[]; memory: string;
};

let cache: Economy | null = null;
const subs = new Set<(e: Economy) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
const poll = () => { if (document.hidden) return; fetch("/api/economy").then((r) => r.json()).then((j) => { if (j && !j.error) { cache = j; subs.forEach((f) => f(j)); } }).catch(() => {}); };
export function useEconomy() {
  const [e, set] = useState<Economy | null>(cache);
  useEffect(() => {
    subs.add(set);
    if (!timer) { poll(); timer = setInterval(poll, 12_000); document.addEventListener("visibilitychange", () => !document.hidden && poll()); }
    else if (cache) set(cache);
    return () => { subs.delete(set); };
  }, []);
  return e;
}

export const usdg = (n: number | null | undefined) => {
  const v = n || 0;
  return (v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e4 ? (v / 1e3).toFixed(1) + "k" : v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(3) : v > 0 ? v.toPrecision(2) : "0");
};
export const int = (n: number | null | undefined) => (n || 0).toLocaleString("en-US");
export const rating = (n: number | null | undefined) => (n == null ? "–" : Math.round(n).toString());

/** A small pixel avatar drawn from the agent id, for agents that publish no image. */
export function pixels(id: number) {
  let x = (id * 2654435761) >>> 0;
  const rnd = () => ((x = (x ^ (x << 13)) >>> 0), (x = (x ^ (x >>> 17)) >>> 0), (x = (x ^ (x << 5)) >>> 0), x / 4294967296);
  const cells: [number, number][] = [];
  for (let y = 0; y < 5; y++) for (let c = 0; c < 3; c++) if (rnd() < 0.5) { cells.push([c, y]); if (c < 2) cells.push([4 - c, y]); }
  return cells;
}
