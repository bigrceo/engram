// Links and small formatters for Hyperliquid and Elysium.
export const ELYSIUM = { id: 99901, rpc: "https://rpc.elysium.kinetiq.xyz" } as const;
export const addrUrl = (a: string) => `https://hypurrscan.io/address/${a}`;
export const short = (a: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export function ago(ms: number) {
  const s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
