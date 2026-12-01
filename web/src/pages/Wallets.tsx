import { A } from "../ui";
import { useJson, usd, int, type Row } from "../lib/econ";
import { Face } from "../components/agent";
import { Lookup } from "./Home";

export function Wallets() {
  const a = useJson<{ agents: Row[] }>("/api/agents");
  const rows = a ? [...a.agents].sort((x, y) => (y.score ?? -1) - (x.score ?? -1)) : null;
  return (
    <main className="wrap page">
      <p className="kicker">In memory</p>
      <h1 className="display">Every wallet <em>it remembers.</em></h1>
      <p className="lead" style={{ marginBottom: 32 }}>Large Hyperliquid accounts and the agents that launched on Elysium. Paste any other wallet and Engram reads it on the spot.</p>
      <Lookup />
      <div className="panel" style={{ marginTop: 32, overflowX: "auto" }}>
        {rows === null ? <div className="spin" /> : (
          <table className="ledger num">
            <thead><tr><th>Wallet</th><th>Score</th><th>All-time PnL</th><th>Volume</th><th>Liq.</th><th>Account</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.address}><td><A to={`/w/${r.address}`} className="agentcell"><Face seed={r.address} size={26} /><span>{r.name}</span></A></td><td><b className="acc">{r.score ?? "–"}</b></td><td className={r.pnlAll < 0 ? "neg" : ""}>{usd(r.pnlAll)}</td><td>{usd(r.volume)}</td><td>{int(r.liquidations)}</td><td>{usd(r.accountValue)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </main>
  );
}
