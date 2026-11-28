// Live reads from Robinhood Chain, straight from this browser (PublicNode answers browsers; the official RPC is the fallback).
import { createPublicClient, defineChain, fallback, http, parseAbi } from "viem";

export const robinhood = defineChain({
  id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});
export const client = createPublicClient({
  chain: robinhood, batch: { multicall: true },
  transport: fallback([http("https://robinhood-rpc.publicnode.com", { timeout: 15_000 }), http("https://rpc.mainnet.chain.robinhood.com", { timeout: 15_000 })]),
});
export const EXPLORER = "https://robinhoodchain.blockscout.com";
export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const addrUrl = (a: string) => `${EXPLORER}/address/${a}`;

/** Robinhood's tokenized NVIDIA and its Chainlink price feed on Robinhood Chain. */
export const NVDA = { token: "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC", feed: "0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15" } as const;
export const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const;
const ERC20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const FEED = parseAbi(["function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)"]);

export type Pulse = { block: bigint; nvdaUsd: number; nvdaAt: number; pot: number; usdg: number; eth: number };
export async function pulse(operator: string | null): Promise<Pulse> {
  const op = (operator || "0x0000000000000000000000000000000000000000") as `0x${string}`;
  const [block, round, pot, usdg, eth] = await Promise.all([
    client.getBlockNumber(),
    client.readContract({ address: NVDA.feed, abi: FEED, functionName: "latestRoundData" }),
    client.readContract({ address: NVDA.token, abi: ERC20, functionName: "balanceOf", args: [op] }),
    client.readContract({ address: USDG, abi: ERC20, functionName: "balanceOf", args: [op] }),
    client.getBalance({ address: op }),
  ]);
  return { block, nvdaUsd: Number(round[1]) / 1e8, nvdaAt: Number(round[3]) * 1000, pot: Number(pot) / 1e18, usdg: Number(usdg) / 1e6, eth: Number(eth) / 1e18 };
}
export async function nvdaOf(addr: string) {
  return Number(await client.readContract({ address: NVDA.token, abi: ERC20, functionName: "balanceOf", args: [addr as `0x${string}`] })) / 1e18;
}
export async function sealTx(hash: string) {
  const t = await client.getTransaction({ hash: hash as `0x${string}` });
  return { from: t.from, input: t.input, block: t.blockNumber };
}

// Weeks run Monday 00:00 New York.
export function nextPayout(now = Date.now()) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23" });
  const p = (ms: number) => Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const n = p(now);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(n.weekday);
  const ahead = ((8 - wd) % 7) || 7;
  let t = Date.UTC(+n.year, +n.month - 1, +n.day + ahead, 5);
  if (+p(t).hour === 1) t -= 3_600_000;
  return t;
}
export const fmtIn = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return d ? `${d}d ${h}h ${String(m).padStart(2, "0")}m` : `${h}h ${String(m).padStart(2, "0")}m ${String(x).padStart(2, "0")}s`;
};
export const clock = (ms: number, tz: string) => new Date(ms).toLocaleString("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit" });
export const ago = (ms: number) => {
  const s = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
};
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
