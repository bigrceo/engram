import { Fragment, useEffect, useState } from "react";
import { leafOf, rootOf, rootFromPath, memoFor, memoFromCalldata, sha256hex, open, derive } from "../../../core/core.js";
import { useVault } from "../ui";
import { api, live } from "../lib/vault";
import { ago, sealTx, txUrl, addrUrl, short } from "../lib/chain";

type Seal = { id: number; root: string; count: number; created_at: number; tx: string | null; block: number | null };
type Check = { leaves?: boolean; chain?: boolean | null; note?: string };

export function Verify() {
  const [seals, setSeals] = useState<Seal[] | null>(null);
  const [operator, setOperator] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<number, Check>>({});
  useEffect(() => { fetch("/api/seals?limit=48").then((r) => r.json()).then((j) => { setSeals(j.seals); setOperator(j.operator); }).catch(() => setSeals([])); }, []);

  async function check(s: Seal) {
    setChecks((c) => ({ ...c, [s.id]: { note: "Recomputing…" } }));
    const d = await fetch(`/api/seals/${s.id}`).then((r) => r.json());
    const root = await rootOf(d.leaves);
    const leaves = root === s.root && d.leaves.length === s.count;
    let chain: boolean | null = null, note = "";
    if (s.tx) {
      const t = await sealTx(s.tx);
      chain = t.from.toLowerCase() === (operator || "").toLowerCase() && memoFromCalldata(t.input) === memoFor(s.id, s.root, s.count);
      note = chain ? `Robinhood Chain block ${t.block} carries this exact root, sent by the Unforget wallet.` : "The transaction does not match.";
    } else note = "Waiting for the next on-chain write.";
    setChecks((c) => ({ ...c, [s.id]: { leaves, chain, note: (leaves ? `Your browser rebuilt the root from ${d.leaves.length} fingerprints: it matches. ` : "The root does NOT match the fingerprints. ") + note } }));
  }

  return (
    <main className="wrap page">
      <p className="kicker">Verify</p>
      <h1 className="display">Don't trust us. <em>Check.</em></h1>
      <p className="lead" style={{ marginBottom: 40 }}>Every write to any notebook leaves a fingerprint. Each hour, all the new fingerprints are folded into one root (a Merkle tree) and that root is written on Robinhood Chain by the Unforget wallet{operator ? <> <a className="link" href={addrUrl(operator)} target="_blank" rel="noreferrer">{short(operator)}</a></> : null}. If anyone, us included, changed or removed one memory later, the root would no longer match.</p>
      <Mine />
      <h3 className="display" style={{ margin: "56px 0 16px" }}>Hourly seals</h3>
      {seals === null ? <div className="spin" /> : !seals.length ? <p className="muted">The first seal is written at the top of the next hour.</p> : (
        <table className="ledger num">
          <thead><tr><th>Hour</th><th>Writes</th><th>Root</th><th>On chain</th><th></th></tr></thead>
          <tbody>{seals.map((s) => (
            <Fragment key={s.id}>
              <tr>
                <td>#{s.id} · {ago(s.created_at)}</td>
                <td>{s.count}</td>
                <td title={s.root}>{s.root.slice(0, 10)}…</td>
                <td>{s.tx ? <a href={txUrl(s.tx)} target="_blank" rel="noreferrer">block {s.block}</a> : <span className="muted">next write</span>}</td>
                <td><button className="link" onClick={() => check(s)}>Check</button></td>
              </tr>
              {checks[s.id] ? <tr><td colSpan={5} className={checks[s.id].leaves === false || checks[s.id].chain === false ? "err" : "ok"}>{checks[s.id].note}</td></tr> : null}
            </Fragment>
          ))}</tbody>
        </table>
      )}
      <h3 className="display" style={{ margin: "56px 0 12px" }}>How the fingerprint is made</h3>
      <div className="code">{`leaf = sha256("unforget-leaf-v1:" + vault + ":" + item + ":" + sha256(ciphertext) + ":" + time)
node = sha256(0x01 || left || right)        an odd last node moves up unchanged
memo = "UNFORGET root v1 <hour> <root> <count>"   calldata of a 0-ETH self-transaction`}</div>
      <p className="muted small" style={{ marginTop: 12 }}>The same code runs here, in the CLI (<code>npx -y github:bigrceo/unforget verify</code>) and on the server. It's in <a className="link" href="https://github.com/bigrceo/unforget/blob/main/core/core.js" target="_blank" rel="noreferrer">core/core.js</a>.</p>
    </main>
  );
}

function Mine() {
  const v = useVault();
  const mems = live().sort((a, b) => b.t - a.t).slice(0, 30);
  const [pick, setPick] = useState<string>("");
  const [out, setOut] = useState<string[] | null>(null);
  const [bad, setBad] = useState(false);
  if (!v.key || !mems.length) return null;
  async function run() {
    setOut(["Asking for the proof…"]); setBad(false);
    const lines: string[] = [];
    try {
      const p = await api<{ pending?: boolean; vault: string; item: string; h: string; at: number; leaf: string; path: [string, "L" | "R"][]; epoch: number; root: string; count: number; tx: string | null; operator: string }>(`/api/proof?item=${pick}`);
      if (p.pending) { setOut(["This memory was written in the current hour. Its seal comes at the top of the hour."]); return; }
      const { items } = await api<{ items: { id: string; blob: string }[] }>(`/api/items?since=0`);
      const blob = items.find((i) => i.id === pick)?.blob;
      const d = await derive(v.key!);
      if (blob) {
        const ok = (await sha256hex(blob)) === p.h;
        const text = (await open(d.aes, blob)).text;
        lines.push(ok ? `The scrambled copy on our server opens with your key and says: “${text}”.` : "The stored copy does not match its fingerprint.");
        if (!ok) setBad(true);
      }
      const leaf = await leafOf(p.vault, p.item, p.h, p.at);
      lines.push(leaf === p.leaf ? "Your browser rebuilt its fingerprint." : "Fingerprint mismatch.");
      const root = await rootFromPath(leaf, p.path);
      lines.push(root === p.root ? `It climbs ${p.path.length} steps to the root of hour #${p.epoch}.` : "The path does not reach the root.");
      if (root !== p.root || leaf !== p.leaf) setBad(true);
      if (p.tx) {
        const t = await sealTx(p.tx);
        const ok = t.from.toLowerCase() === p.operator.toLowerCase() && memoFromCalldata(t.input) === memoFor(p.epoch, p.root, p.count);
        lines.push(ok ? `That root is on Robinhood Chain, block ${t.block}.` : "The chain record does not match.");
        if (!ok) setBad(true);
      } else lines.push("That root goes on Robinhood Chain with the next on-chain write.");
      setOut(lines);
    } catch (e) { setOut([(e as Error).message]); setBad(true); }
  }
  return (
    <div className="panel">
      <h3 className="display" style={{ marginBottom: 10 }}>Check one of your memories</h3>
      <div className="row">
        <select className="field" style={{ flex: 1, minWidth: 0 }} value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Pick a memory…</option>
          {mems.map((m) => <option key={m.id} value={m.id}>{m.text.slice(0, 80)}</option>)}
        </select>
        <button className="btn" disabled={!pick} onClick={run}>Check it</button>
      </div>
      {out ? <ul className="feed" style={{ marginTop: 14 }}>{out.map((l, i) => <li key={i} className={bad ? "err" : ""}><span>{l}</span></li>)}</ul> : null}
    </div>
  );
}
