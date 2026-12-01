import { useState } from "react";

const BASE = (window as unknown as { __api?: string }).__api || location.origin;

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return <button className="btn sm" onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1400); }}>{ok ? "Copied" : "Copy"}</button>;
}

export function Devs() {
  const ex = "0xf78c5d8d4b604a140d43a46209fade655536c581";
  const curl = `curl ${BASE}/api/wallet/${ex}/memory`;
  const mcp = `claude mcp add --transport http engram ${BASE}/mcp`;
  return (
    <main className="wrap page">
      <p className="kicker">For your agent</p>
      <h1 className="display">One call, <em>and it remembers.</em></h1>
      <p className="lead" style={{ marginBottom: 44 }}>Before your agent copies a wallet, fades it, or sends it funds on Elysium, it asks Engram. Free, no key.</p>

      <h3 className="display h3">The API</h3>
      <div className="code">{curl}</div>
      <div className="row" style={{ marginTop: 10 }}><Copy text={curl} /></div>
      <table className="ledger" style={{ marginTop: 24 }}>
        <tbody>
          <tr><td><code>GET /api/wallet/:address</code></td><td>The full card: score and its parts, PnL, volume, open positions with liquidation prices, past liquidations, Elysium balance and activity, warning signs.</td></tr>
          <tr><td><code>GET /api/wallet/:address/memory</code></td><td>The same, as six lines of plain text for a prompt.</td></tr>
          <tr><td><code>GET /api/live</code></td><td>The largest recent prints on BTC, ETH, HYPE and SOL with both wallets.</td></tr>
          <tr><td><code>GET /api/agents</code></td><td>Every wallet Engram keeps warm, including the agents that launched on Elysium.</td></tr>
          <tr><td><code>GET /badge/:address.svg</code></td><td>A live score badge.</td></tr>
        </tbody>
      </table>

      <h3 className="display h3" style={{ marginTop: 48 }}>MCP, if your agent speaks it</h3>
      <p className="muted" style={{ marginTop: 0 }}>Claude, Cursor and other MCP clients get one tool, <b>recall</b>, which returns the same memory.</p>
      <div className="code">{mcp}</div>
      <div className="row" style={{ marginTop: 10 }}><Copy text={mcp} /></div>

      <h3 className="display h3" style={{ marginTop: 48 }}>Where the numbers come from</h3>
      <p className="muted">Hyperliquid's public info API (<code>clearinghouseState</code>, <code>userFills</code>, <code>portfolio</code>, <code>recentTrades</code>) and Elysium's RPC (chain 99901). Nothing is self-reported. Source on <a className="link" href="https://github.com/bigrceo/engram" target="_blank" rel="noreferrer">GitHub</a>.</p>
    </main>
  );
}
