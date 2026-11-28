// Shared wallet + client for the ops scripts. OPERATOR_KEY comes from the environment (GitHub secret or .secrets/operator.env).
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
export const robinhood = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } }, contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } } });
export const BASE = (process.env.UNFORGET_URL || "https://unforget.qubit-web.workers.dev").replace(/\/$/, "");
export const pc = createPublicClient({ chain: robinhood, transport: http() });
export function wallet() {
  const k = process.env.OPERATOR_KEY;
  if (!k) throw new Error("OPERATOR_KEY is not set");
  const account = privateKeyToAccount(k);
  return { account, wc: createWalletClient({ account, chain: robinhood, transport: http() }) };
}
export const NVDA = "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC";
export const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
