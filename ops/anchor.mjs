// Hourly: write each pending seal root on Robinhood Chain (0-ETH self-transaction, memo as calldata), report the tx
// (the Worker re-checks it on chain before accepting), then settle signed x402 USDG authorizations.
import { stringToHex, formatEther } from "viem";
import { pc, wallet, BASE, USDG } from "./chain.mjs";

const { account, wc } = wallet();
const bal = await pc.getBalance({ address: account.address });
console.log(`operator ${account.address} · ${formatEther(bal)} ETH`);
const { pending } = await fetch(`${BASE}/api/seals/pending`).then((r) => r.json());
for (const s of pending) {
  try {
    const hash = await wc.sendTransaction({ to: account.address, value: 0n, data: stringToHex(s.memo) });
    await pc.waitForTransactionReceipt({ hash });
    const r = await fetch(`${BASE}/api/seals/${s.id}/anchor`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx: hash }) }).then((r) => r.json());
    console.log(`seal #${s.id} (${s.count} writes) → ${hash} ${r.ok ? "accepted" : r.error}`);
  } catch (e) {
    console.log(`seal #${s.id} not anchored: ${e.shortMessage || e.message}`);
    break;
  }
}
const x = await fetch(`${BASE}/api/x402/pending`).then((r) => r.json());
for (const a of x.pending || []) {
  try {
    const used = await pc.readContract({ address: USDG, abi: [{ type: "function", name: "authorizationState", stateMutability: "view", inputs: [{ type: "address" }, { type: "bytes32" }], outputs: [{ type: "bool" }] }], functionName: "authorizationState", args: [a.from, a.nonce] });
    let hash = null;
    if (!used) { hash = await wc.sendTransaction({ to: USDG, data: a.data }); await pc.waitForTransactionReceipt({ hash }); }
    await fetch(`${BASE}/api/x402/${a.nonce}/settled`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tx: hash }) });
    console.log(`x402 ${a.nonce.slice(0, 10)}… settled ${hash || "(already)"}`);
  } catch (e) { console.log(`x402 ${a.nonce.slice(0, 10)}… failed: ${e.shortMessage || e.message}`); }
}
