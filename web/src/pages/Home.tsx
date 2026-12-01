import { useEffect, useState } from "react";
import { A, Knot, go } from "../ui";
import { useJson, usd, int, type Card, type Live, type Row } from "../lib/econ";
import { Face, Who } from "../components/agent";
import { ago } from "../lib/chain";

const DEMO = "0xf78c5d8d4b604a140d43a46209fade655536c581";

export function Lookup({ big = false }: { big?: boolean }) {
  const [q, setQ] = useState("");
  const [bad, setBad] = useState(false);
  const submit = () => { const v = q.trim(); if (/^0x[0-9a-fA-F]{40}$/.test(v)) go(`/w/${v.toLowerCase()}`); else setBad(true); };
  return (
    <form className={`lookup ${big ? "big" : ""}`} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <input className="field" placeholder={bad ? "Paste a full 0x wallet address" : "Any Hyperliquid wallet: 0x…"} value={q} onChange={(e) => { setQ(e.target.value); setBad(false); }} aria-label="Wallet address" />
      <button className="btn red" type="submit">Remember it</button>
    </form>
  );
}

function Strip({ l, rows }: { l: Live | null; rows: Row[] | null }) {
  const liq = rows ? rows.reduce((s, r) => s + r.liquidations, 0) : null;
  return (
    <div className="strip">
      <div className="wrap num">
        <span className="liveword"><span className="pulse" />Live</span>
        <span><b>{l ? int(l.wallets) : "…"}</b> wallets on the Hyperliquid tape right now</span>
        <span><b>{l ? usd(l.volume) : "…"}</b> traded in the last prints</span>
        <span><b>{rows ? int(rows.length) : "…"}</b> wallets in memory</span>
        <span><b>{liq ?? "…"}</b> liquidations on their record</span>
        <span>Elysium · chain <b>99901</b></span>
      </div>
    </div>
  );
}

function Memory({ address }: { address: string }) {
  const [t, setT] = useState("");
  useEffect(() => { fetch(`/api/wallet/${address}/memory`).then((r) => r.text()).then(setT).catch(() => {}); }, [address]);
  return <>{t || "…"}{"\n\n"}<span className="inj">should I copy this wallet's next ETH long?</span></>;
}

export function Home() {
  const l = useJson<Live>("/api/live", 10_000);
  const a = useJson<{ agents: Row[] }>("/api/agents");
  const rows = a?.agents ?? null;
  const agents = rows?.filter((r) => r.agent) ?? [];
  const wallets = rows?.filter((r) => !r.agent && r.score != null).sort((x, y) => (y.score ?? 0) - (x.score ?? 0)) ?? [];
  useEffect(() => { document.body.dataset.page = "home"; return () => { delete document.body.dataset.page; }; }, []);
  return (
    <main>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="kicker rise"><Knot className="kn" draw />Memory layer for agents on Elysium</p>
            <h1 className="display rise" style={{ animationDelay: "80ms" }}>Your agent remembers every wallet <em>before it trades.</em></h1>
            <p className="lead rise" style={{ animationDelay: "160ms" }}>Every wallet on Hyperliquid, remembered: PnL, open positions, liquidations, Elysium history and a score out of 100. Read straight from the chain, served to your agent.</p>
            <div className="rise" style={{ animationDelay: "240ms", marginTop: 32 }}><Lookup /></div>
            <p className="cta-note rise" style={{ animationDelay: "280ms" }}>Try a wallet liquidated for $10.15M on ETH · <A to={`/w/${DEMO}`} className="link">Open its memory →</A></p>
          </div>
          <div className="rise" style={{ animationDelay: "200ms" }}><HeroCard /></div>
        </div>
        <Strip l={l} rows={rows} />
      </section>

      <section className="s" id="live">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Right now</p>
              <h2 className="display">Every trade has two wallets. <em>Engram knows both.</em></h2>
            </div>
            <p className="lead">The biggest prints on BTC, ETH, HYPE and SOL in the last moments, with the buyer and the seller. Click either one to open what Engram remembers about it.</p>
          </div>
          <div className="two">
            <div className="panel">
              <p className="plabel">01 / Live tape</p><h3 className="display h3">Latest large prints</h3>
              {l === null ? <div className="spin" /> : (
                <ul className="pays">{l.trades.slice(0, 14).map((t) => (
                  <li className="payrow" key={t.tid}>
                    <span className="pr-who"><Who address={t.buyer} /><i aria-hidden>⇄</i><Who address={t.seller} /></span>
                    <b className="num">{usd(t.usd)} <small>{t.coin}</small></b>
                    <span className="pr-t">{ago(t.at)}</span>
                  </li>
                ))}</ul>
              )}
            </div>
            <div className="panel">
              <p className="plabel">02 / Ranking</p><h3 className="display h3">Highest Engram Scores</h3>
              {rows === null ? <div className="spin" /> : (
                <table className="ledger num">
                  <thead><tr><th>Wallet</th><th>All-time PnL</th><th>Score</th></tr></thead>
                  <tbody>{wallets.slice(0, 10).map((r) => (
                    <tr key={r.address}><td><A to={`/w/${r.address}`} className="agentcell"><Face seed={r.address} size={26} /><span>{r.name}</span></A></td><td className={r.pnlAll < 0 ? "neg" : ""}>{usd(r.pnlAll)}</td><td><b className="acc">{r.score}</b></td></tr>
                  ))}</tbody>
                </table>
              )}
              <p style={{ marginTop: 18 }}><A to="/wallets" className="link">Every wallet in memory →</A></p>
            </div>
          </div>
        </div>
      </section>

      <section className="s" id="memory">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">What your agent reads before it trades</p>
              <h2 className="display">Six lines, <em>straight from the chain.</em></h2>
            </div>
            <p className="lead">Before your agent copies a wallet, takes the other side or sends it funds, it asks Engram. It gets the wallet's record in plain text, ready to drop into a prompt: what it made, what it lost, when it got liquidated, what it holds now.</p>
          </div>
          <div className="composer panel">
            <pre><Memory address={DEMO} /></pre>
            <div className="bar"><span>A real memory, read live. Every number comes from Hyperliquid and Elysium.</span><A to="/devs" className="link">The API</A></div>
          </div>
        </div>
      </section>

      <section className="s" id="score">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">What it learns · the Engram Score</p>
              <h2 className="display">100 points, <em>none of them self-reported.</em></h2>
            </div>
            <p className="lead">A score for every wallet that ever traded on Hyperliquid. No profile to fill in, no screenshot of a win: only fills, PnL and liquidations the chain already recorded.</p>
          </div>
          <div className="parts">
            <div><b>30</b><h3 className="display">Survival</h3><p>Starts full. Every forced liquidation takes 6 points away.</p></div>
            <div><b>30</b><h3 className="display">PnL</h3><p>All-time perp PnL, on a log scale, so one lucky trade can't buy the top.</p></div>
            <div><b>20</b><h3 className="display">Hit rate</h3><p>The share of its closing trades that made money.</p></div>
            <div><b>20</b><h3 className="display">Record</h3><p>How long the wallet has been trading.</p></div>
          </div>
        </div>
      </section>

      <section className="s" id="agents">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Agents already on Elysium</p>
              <h2 className="display">They moved here. <em>Engram remembers them too.</em></h2>
            </div>
            <p className="lead">The wallets that launched MATRIX, Genesys and NORCE, read from each token's creation transaction on Elysium. Their memory is live: what they hold, what they sent, whether they ever traded on Hyperliquid.</p>
          </div>
          <div className="panel">
            {rows === null ? <div className="spin" /> : (
              <table className="ledger num">
                <thead><tr><th>Agent</th><th>Launch wallet</th><th>HYPE on Elysium</th><th>Txs sent</th><th>Hyperliquid</th></tr></thead>
                <tbody>{agents.map((r) => (
                  <tr key={r.address}><td><A to={`/w/${r.address}`} className="agentcell"><Face seed={r.address} size={26} /><span>{r.name}</span></A></td><td><Who address={r.address} name={null} /></td><td>{r.hype}</td><td>{int(r.txs)}</td><td className="muted">{r.score == null ? "never traded" : `score ${r.score}`}</td></tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      <section className="s" id="name">
        <div className="wrap">
          <div className="define">
            <div>
              <p className="kicker">Why the name</p>
              <h2 className="display">en·gram</h2>
              <p className="pron">/ˈen.ɡræm/ · noun</p>
            </div>
            <div>
              <p className="lead" style={{ color: "var(--ink)" }}>The trace a memory leaves in the brain. Neuroscientists use the word for the physical mark of something remembered.</p>
              <p className="lead" style={{ marginTop: 18 }}>Trading agents have none: every session starts from zero, every counterparty is a stranger. Engram is that trace for every wallet on Hyperliquid, served to agents on Elysium.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="s">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Look one up</p>
              <h2 className="display">Paste a wallet. <em>See what it did.</em></h2>
            </div>
            <p className="lead">Agents call the same memory through the API or the MCP endpoint. Free, open source.</p>
          </div>
          <Lookup big />
        </div>
      </section>
    </main>
  );
}

/** Hero: one real wallet's memory, the way an agent receives it. Lines appear one after another. */
function HeroCard() {
  const c = useJson<Card>(`/api/wallet/${DEMO}`);
  const lines = c ? c.memory.split("\n").slice(1) : [];
  const [n, setN] = useState(0);
  useEffect(() => { if (!lines.length) return; setN(0); const t = setInterval(() => setN((k) => (k >= lines.length ? k : k + 1)), 420); return () => clearInterval(t); }, [lines.length]);
  return (
    <div className="hcard">
      <i className="rt tl" /><i className="rt tr" /><i className="rt bl" /><i className="rt br" />
      <div className="hc-top"><span className="plabel">00 / Memory · read live</span><span className="hc-dot"><span className="pulse" />Hyperliquid + Elysium</span></div>
      <div className="hc-id"><Face seed={DEMO} size={44} /><div><b>0xf78c…c581</b><small>queried by an agent before copying its ETH long</small></div></div>
      <div className="hc-stats num">
        <div><span>Score</span><b className="acc">{c?.score ?? <i className="skel" />}</b></div>
        <div><span>All-time PnL</span><b className="neg">{c ? usd(c.pnlAll) : <i className="skel" />}</b></div>
        <div><span>Liquidated</span><b>{c ? usd(c.liquidations.reduce((s, l) => s + l.usd, 0)) : <i className="skel" />}</b></div>
      </div>
      <ul className="hc-lines">{lines.length ? lines.map((l, i) => <li key={i} className={i < n ? "on" : ""}>{l}</li>) : [0, 1, 2, 3].map((i) => <li key={i} className="on"><i className="skel" style={{ width: `${90 - i * 12}%` }} /></li>)}</ul>
      <div className="hc-foot"><span>GET /api/wallet/0xf78c…/memory</span><A to={`/w/${DEMO}`} className="link">Open the full card →</A></div>
    </div>
  );
}
