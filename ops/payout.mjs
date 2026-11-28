// Weekly NVDA split. Reads last week's points (Monday 00:00 New York), applies the 1.5× holder bonus when TOKEN is
// set, splits the NVDA held by the operator wallet pro rata, and sends it. DRY RUN unless PAYOUT=go.
//   UNFORGET_URL=… OPERATOR_KEY=… [TOKEN=0x…] [WEEK=2026-11-23] [SHARE=1] PAYOUT=go node payout.mjs
import { parseAbi, formatUnits } from "viem";
import { pc, wallet, BASE, NVDA } from "./chain.mjs";

const ERC20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"]);
const { account, wc } = wallet();
const lastMonday = () => { const d = new Date(Date.now() - 7 * 86400e3); const f = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }); let t = d; while (new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(t) !== "Mon") t = new Date(t - 86400e3); return f.format(t); };
const week = process.env.WEEK || lastMonday();
const { rows } = await fetch(`${BASE}/api/leaderboard?week=${week}`).then((r) => r.json());
const pot = await pc.readContract({ address: NVDA, abi: ERC20, functionName: "balanceOf", args: [account.address] });
const share = BigInt(Math.round(Number(process.env.SHARE || 1) * 1e6));
const budget = (pot * share) / 1_000_000n;
// One wallet can hold several notebooks: merge by wallet. Notebooks without a wallet roll over.
const byWallet = new Map();
for (const r of rows) if (r.wallet) byWallet.set(r.wallet, (byWallet.get(r.wallet) || 0) + r.points);
if (process.env.TOKEN) {
  for (const [w, p] of byWallet) {
    const held = await pc.readContract({ address: process.env.TOKEN, abi: ERC20, functionName: "balanceOf", args: [w] }).catch(() => 0n);
    if (held > 0n) byWallet.set(w, p * 1.5);
  }
}
const total = [...byWallet.values()].reduce((a, b) => a + b, 0);
console.log(`week ${week} · ${rows.length} notebooks · ${byWallet.size} wallets · ${total} points · pot ${formatUnits(pot, 18)} NVDA · paying ${formatUnits(budget, 18)}`);
if (!total || budget === 0n) process.exit(0);
const plan = [...byWallet].map(([w, p]) => ({ w, p, amt: (budget * BigInt(Math.round(p * 1000))) / BigInt(Math.round(total * 1000)) })).filter((x) => x.amt > 0n).sort((a, b) => b.p - a.p);
for (const x of plan) console.log(`  ${x.w}  ${x.p} pts  ${formatUnits(x.amt, 18)} NVDA`);
if (process.env.PAYOUT !== "go") { console.log("dry run (set PAYOUT=go to send)"); process.exit(0); }
for (const x of plan) {
  const hash = await wc.writeContract({ address: NVDA, abi: ERC20, functionName: "transfer", args: [x.w, x.amt] });
  await pc.waitForTransactionReceipt({ hash });
  console.log(`  sent ${formatUnits(x.amt, 18)} NVDA → ${x.w}  ${hash}`);
  await fetch(`${BASE}/api/payouts/record`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.ADMIN_SECRET}` }, body: JSON.stringify({ week, rows: [{ wallet: x.w, points: x.p, amount: formatUnits(x.amt, 18), tx: hash }] }) }).catch(() => {});
}
