// Check every payment proof already written in the reputation registry: read the cited transaction and keep the
// USDG transfers in it, then push them to the Worker. New reviews are checked by the Worker itself (alarm).
//   ADMIN_SECRET=… node ops/proofs.mjs      (needs .cache-backfill/reputation.json from ops/backfill.mjs)
import fs from "fs";
import { decode, usdgIn } from "../core/agents.js";

const RPC = "https://rpc.mainnet.chain.robinhood.com";
const BASE = (process.env.ENGRAM_URL || "https://engram.qubit-web.workers.dev").replace(/\/$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rep = JSON.parse(fs.readFileSync(new URL("../.cache-backfill/reputation.json", import.meta.url)));
const fb = decode(rep).fb.filter((f) => f.proof);
const txs = [...new Set(fb.map((f) => f.proof.tx))];
console.log(`${fb.length} reviews carry a payment proof, ${txs.length} distinct transactions`);
const cacheF = new URL("../.cache-backfill/receipts.json", import.meta.url);
const pv = fs.existsSync(cacheF) ? JSON.parse(fs.readFileSync(cacheF)) : {};
const todo = txs.filter((t) => !(t in pv));
for (let i = 0; i < todo.length; i += 20) {
  const part = todo.slice(i, i + 20);
  for (let k = 0; k < 10; k++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(part.map((tx, j) => ({ jsonrpc: "2.0", id: j, method: "eth_getTransactionReceipt", params: [tx] }))) }).then((r) => r.json()).catch(() => null);
    if (Array.isArray(r) && r.every((x) => !x.error)) { for (const x of r) pv[part[x.id]] = x.result ? usdgIn(x.result) : null; break; }
    await sleep(1500 * (k + 1));
  }
  if (i % 200 === 0) { console.log(`receipts ${i + part.length}/${todo.length}`); fs.writeFileSync(cacheF, JSON.stringify(pv)); }
}
fs.writeFileSync(cacheF, JSON.stringify(pv));
const rows = fb.map((f) => ({ ...f, pv: pv[f.proof.tx] ?? null }));
for (let i = 0; i < rows.length; i += 3000) {
  const r = await fetch(BASE + "/api/admin/ingest", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.ADMIN_SECRET}` }, body: JSON.stringify({ rows: { fb: rows.slice(i, i + 3000) } }) });
  console.log("push", i, r.status, (await r.text()).slice(0, 80));
}
