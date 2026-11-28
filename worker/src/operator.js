// The Engram operator, run by the Durable Object's hourly alarm. No GitHub Actions, no server of ours.
//  1. sign every new seal root with the operator key (free, always on: anyone can check the signature)
//  2. if the wallet has gas: write pending roots on Robinhood Chain, settle x402 USDG authorizations
import { createPublicClient, createWalletClient, defineChain, fallback, formatEther, http, parseAbi, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { memoFor } from "../../core/core.js";

export const RPCS = ["https://rpc.mainnet.chain.robinhood.com", "https://robinhood-rpc.publicnode.com"];
const robinhood = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: RPCS } } });
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const ERC20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function authorizationState(address,bytes32) view returns (bool)"]);
const transport = fallback(["https://robinhood.drpc.org", ...RPCS].map((u) => http(u, { retryCount: 1, timeout: 15_000 })));

function client(env) {
  if (!env.OPERATOR_KEY) return null;
  const account = privateKeyToAccount(env.OPERATOR_KEY);
  if (env.OPERATOR && account.address.toLowerCase() !== env.OPERATOR.toLowerCase()) throw new Error("OPERATOR_KEY does not match OPERATOR");
  return { account, pc: createPublicClient({ chain: robinhood, transport }), wc: createWalletClient({ account, chain: robinhood, transport }) };
}

export const kvGet = async (env, k) => { const r = await env.DB.prepare("SELECT v FROM kv WHERE k = ?").bind(k).first(); return r ? JSON.parse(r.v) : null; };
export const kvSet = (env, k, v) => env.DB.prepare("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v)).run();

/** Sign seal roots that have no signature yet (EIP-191 personal_sign of the memo). */
export async function signSeals(env) {
  const c = client(env);
  if (!c) return 0;
  const { results } = await env.DB.prepare("SELECT id, root, count FROM epochs WHERE sig IS NULL ORDER BY id ASC LIMIT 500").all();
  for (const e of results) {
    const sig = await c.account.signMessage({ message: memoFor(e.id, e.root, e.count) });
    await env.DB.prepare("UPDATE epochs SET sig = ? WHERE id = ?").bind(sig, e.id).run();
  }
  return results.length;
}

/** One pass of the operator. Returns a status object (also stored for /api/stats). */
export async function operate(env, now = Date.now()) {
  const c = client(env);
  const st = { at: now, signed: 0, anchored: 0, settled: 0, eth: null, gas: false, notes: [] };
  if (!c) { st.notes.push("no operator key"); await kvSet(env, "ops", st); return st; }
  st.signed = await signSeals(env);
  try {
    const [bal, gasPrice] = await Promise.all([c.pc.getBalance({ address: c.account.address }), c.pc.getGasPrice()]);
    st.eth = Number(formatEther(bal));
    // Enough for a few small transactions (a memo self-transfer is ~25k gas; L2 fees add a margin).
    st.gas = bal > gasPrice * 400_000n && bal > 0n;
    if (st.gas) {
      st.anchored = await anchor(env, c);
      st.settled = await settle(env, c);
    }
  } catch (e) {
    st.notes.push(String(e.shortMessage || e.message || e).slice(0, 160));
  }
  await kvSet(env, "ops", st);
  return st;
}

async function anchor(env, c) {
  const { results } = await env.DB.prepare("SELECT id, root, count FROM epochs WHERE tx IS NULL ORDER BY id ASC LIMIT 6").all();
  let n = 0;
  for (const e of results) {
    const hash = await c.wc.sendTransaction({ to: c.account.address, value: 0n, data: stringToHex(memoFor(e.id, e.root, e.count)) });
    const rc = await c.pc.waitForTransactionReceipt({ hash, timeout: 90_000 });
    if (rc.status !== "success") break;
    await env.DB.prepare("UPDATE epochs SET tx = ?, block = ?, anchored_at = ? WHERE id = ?").bind(hash.toLowerCase(), Number(rc.blockNumber), Date.now(), e.id).run();
    n++;
  }
  return n;
}

async function settle(env, c) {
  const { results } = await env.DB.prepare("SELECT nonce, payer, auth FROM x402 WHERE tx IS NULL ORDER BY at ASC LIMIT 20").all();
  let n = 0;
  for (const r of results) {
    const a = JSON.parse(r.auth);
    try {
      const used = await c.pc.readContract({ address: USDG, abi: ERC20, functionName: "authorizationState", args: [r.payer, r.nonce] });
      let tx = "settled";
      if (!used) {
        if (Number(a.validBefore) < Date.now() / 1000 + 20) { await env.DB.prepare("UPDATE x402 SET tx = 'expired' WHERE nonce = ?").bind(r.nonce).run(); continue; }
        tx = await c.wc.sendTransaction({ to: USDG, data: a.data });
        await c.pc.waitForTransactionReceipt({ hash: tx, timeout: 90_000 });
      }
      await env.DB.prepare("UPDATE x402 SET tx = ? WHERE nonce = ?").bind(tx, r.nonce).run();
      n++;
    } catch { /* bad or revoked authorization: retried next hour, then it expires */ }
  }
  return n;
}
