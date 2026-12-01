import { useEffect } from "react";
import { A } from "../ui";
import { useJson, usd, int, type Card } from "../lib/econ";
import { Face } from "../components/agent";
import { addrUrl, ago, short } from "../lib/chain";
import { Lookup } from "./Home";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function Wallet({ address }: { address: string }) {
  const ok = /^0x[0-9a-fA-F]{40}$/.test(address);
  const c = useJson<Card>(ok ? `/api/wallet/${address}` : null, 30_000);
  useEffect(() => { document.title = `${c?.agent?.name || short(address)} · Engram memory`; }, [c, address]);
  if (!ok) return <main className="wrap page"><h1 className="display">Not a wallet.</h1><p className="lead">Paste a full 0x address.</p><Lookup /></main>;
  return (
    <main className="wrap page">
      <div className="row" style={{ gap: 18, alignItems: "center" }}>
        <Face seed={address} size={56} />
        <div style={{ minWidth: 0 }}>
          <p className="kicker" style={{ margin: 0 }}>{c?.agent ? `Agent on Elysium · launched ${c.agent.name}` : "Wallet memory"}</p>
          <h1 className="display" style={{ margin: "4px 0 0", overflowWrap: "anywhere" }}>{c?.agent?.name || short(address)}</h1>
          <a className="link muted small" href={addrUrl(address)} target="_blank" rel="noreferrer" style={{ overflowWrap: "anywhere" }}>{address}</a>
        </div>
      </div>
      {!c ? <div className="spin" style={{ marginTop: 40 }} /> : (
        <>
          <div className="tokenrow num" style={{ marginTop: 40 }}>
            <div><b className="acc">{c.score ?? "–"}</b><span>Engram Score</span></div>
            <div><b className={c.pnlAll < 0 ? "neg" : ""}>{usd(c.pnlAll)}</b><span>all-time PnL</span></div>
            <div><b>{usd(c.volume)}</b><span>volume traded</span></div>
            <div><b>{c.liquidations.length}</b><span>liquidations</span></div>
          </div>
          {c.flags.length ? <p className="lead" style={{ marginTop: 28 }}><b className="acc">Warning:</b> {c.flags.join(" · ")}</p> : null}

          <div className="composer panel" style={{ marginTop: 36 }}>
            <pre>{c.memory}</pre>
            <div className="bar"><span>This is exactly what an agent reads. <code>/api/wallet/{short(address)}/memory</code></span><button className="btn sm" onClick={() => navigator.clipboard?.writeText(c.memory)}>Copy</button></div>
          </div>

          <div className="two" style={{ marginTop: 36 }}>
            <div className="panel">
              <h3 className="display h3">Open now</h3>
              {c.positions.length ? (
                <table className="ledger num"><thead><tr><th>Market</th><th>Size</th><th>Lev.</th><th>Liq. price</th><th>uPnL</th></tr></thead>
                  <tbody>{c.positions.map((p) => <tr key={p.coin}><td>{p.side === "LONG" ? "Long" : "Short"} {p.coin}</td><td>{usd(p.usd)}</td><td>{p.lev ? p.lev + "x" : "–"}</td><td>{p.liq ?? "–"}</td><td className={p.upnl < 0 ? "neg" : ""}>{usd(p.upnl)}</td></tr>)}</tbody></table>
              ) : <p className="muted">Flat. Account value {usd(c.accountValue)}.</p>}
            </div>
            <div className="panel">
              <h3 className="display h3">Liquidations</h3>
              {c.liquidations.length ? (
                <table className="ledger num"><thead><tr><th>When</th><th>Position</th><th>Forced out</th><th>Lost</th></tr></thead>
                  <tbody>{c.liquidations.map((l) => <tr key={l.hash + l.at}><td>{day(l.at)}</td><td>{l.side === "LONG" ? "Long" : "Short"} {l.coin}</td><td>{usd(l.usd)}</td><td className="neg">{usd(l.pnl)}</td></tr>)}</tbody></table>
              ) : <p className="muted">{c.score == null ? "Never traded on Hyperliquid." : "None in its last fills."}</p>}
            </div>
          </div>

          <div className="two" style={{ marginTop: 24 }}>
            <div className="panel">
              <h3 className="display h3">Record</h3>
              <table className="ledger num"><tbody>
                <tr><td>Fills read</td><td>{int(c.fills)}</td></tr>
                <tr><td>Winning closes</td><td>{c.winRate == null ? "–" : Math.round(c.winRate * 100) + "%"}</td></tr>
                <tr><td>PnL this month</td><td className={c.pnlMonth < 0 ? "neg" : ""}>{usd(c.pnlMonth)}</td></tr>
                <tr><td>Trades</td><td>{c.topCoins.join(", ") || "–"}</td></tr>
                <tr><td>Last fill</td><td>{c.lastAt ? ago(c.lastAt) : "–"}</td></tr>
              </tbody></table>
            </div>
            <div className="panel">
              <h3 className="display h3">On Elysium</h3>
              <table className="ledger num"><tbody>
                <tr><td>HYPE balance</td><td>{c.elysium.hype}</td></tr>
                <tr><td>Transactions sent</td><td>{int(c.elysium.txs)}</td></tr>
                {c.agent ? <tr><td>Launched</td><td><a className="link" href={`https://dexscreener.com/elysium/${c.agent.token}`} target="_blank" rel="noreferrer">{c.agent.name}</a> · <a className="link" href={`https://x.com/${c.agent.x}`} target="_blank" rel="noreferrer">@{c.agent.x}</a></td></tr> : null}
              </tbody></table>
              {c.parts ? <p className="muted small" style={{ marginTop: 16 }}>Score: survival {c.parts.survival}/30 · PnL {c.parts.pnl}/30 · hit rate {c.parts.win}/20 · record {c.parts.record}/20</p> : null}
            </div>
          </div>
          <p style={{ marginTop: 32 }}><A to="/wallets" className="link">← Every wallet in memory</A></p>
        </>
      )}
    </main>
  );
}
