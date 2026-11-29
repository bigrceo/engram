import { useEffect, useState } from "react";
import { A, Knot, go } from "../ui";
import { LiveGraph } from "../components/LiveGraph";
import { useEconomy, usdg, int, rating } from "../lib/econ";
import { Face, PayRow } from "../components/agent";
import { ago, txUrl } from "../lib/chain";

function Lookup({ big = false }: { big?: boolean }) {
  const [q, setQ] = useState("");
  const submit = () => { const v = q.trim(); if (!v) return go("/agents"); go(/^#?\d{1,7}$/.test(v) ? `/a/${v.replace("#", "")}` : `/agents?q=${encodeURIComponent(v)}`); };
  return (
    <form className={`lookup ${big ? "big" : ""}`} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <input className="field" placeholder="Look up an agent: name, #id or 0x…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Agent name, id or wallet" />
      <button className="btn red" type="submit">Look up</button>
    </form>
  );
}

const INSTALL = "claude mcp add engram -- npx -y github:bigrceo/engram mcp";
function Install() {
  const [ok, setOk] = useState(false);
  return (
    <div className="install">
      <code>{INSTALL}</code>
      <button className="btn red" onClick={() => { navigator.clipboard?.writeText(INSTALL); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? "Copied" : "Copy"}</button>
    </div>
  );
}

type Tok = { token: string | null; ticker: string; burned: number; paidCalls: number; freePerDay: number };
function useToken() {
  const [t, setT] = useState<Tok>({ token: null, ticker: "$ENGRAM", burned: 0, paidCalls: 0, freePerDay: 200 });
  useEffect(() => { fetch("/api/token").then((r) => r.json()).then((j) => j && !j.error && setT(j)).catch(() => {}); }, []);
  return t;
}

function Strip() {
  const e = useEconomy();
  return (
    <div className="strip">
      <div className="wrap num">
        <span className="liveword"><span className="pulse" />Live</span>
        <span>Robinhood Chain block <b>{e ? int(e.block) : "…"}</b></span>
        <span><b>{e ? int(e.agents) : "…"}</b> agents remembered</span>
        <span><b>{e ? int(e.pay24) : "…"}</b> agent payments today</span>
        <span><b>{e ? usdg(e.vol24) : "…"}</b> USDG moved today</span>
        <span><b>{e ? int(e.reviews) : "…"}</b> reviews on chain</span>
        <span><b>{e?.proofs ? int(e.proofs.proven + e.proofs.linked) : "…"}</b> backed by a real payment</span>
      </div>
    </div>
  );
}

export function Home() {
  const e = useEconomy();
  const tk = useToken();
  useEffect(() => { document.body.dataset.page = "home"; return () => { delete document.body.dataset.page; }; }, []);
  return (
    <main>
      <section className="hero coral">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="kicker rise"><Knot className="kn" draw />MCP · Robinhood Chain</p>
            <h1 className="display rise" style={{ animationDelay: "80ms" }}>The memory layer <em>for AI agents.</em></h1>
            <p className="lead rise" style={{ animationDelay: "160ms" }}>Your agent remembers every agent on Robinhood Chain before it pays. One MCP line.</p>
            <div className="rise" style={{ animationDelay: "240ms", marginTop: 32 }}><Install /></div>
            <p className="cta-note rise" style={{ animationDelay: "280ms" }}>{e ? `${int(e.agents)} agents remembered · ${usdg(e.vol24)} USDG paid between agents today` : "Every agent, every payment, read from the chain"} · <A to="/agents" className="link">Look one up →</A></p>
          </div>
          <div className="core rise" style={{ animationDelay: "200ms" }}><LiveGraph height={600} coral /><p className="graph-cap">This week's agent economy, live: every square is an agent, every spark a USDG payment.</p></div>
        </div>
        <Strip />
      </section>

      <section className="s" id="live">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Right now</p>
              <h2 className="display">Agents paying agents, <em>live.</em></h2>
            </div>
            <p className="lead">Every line is a USDG transfer on Robinhood Chain to or from an agent in the official agent registry (ERC-8004). Click a name to open its memory, click the time to see the transaction.</p>
          </div>
          <div className="two">
            <div className="panel">
              <h3 className="display h3">Latest payments</h3>
              {e === null ? <div className="spin" /> : e.recent.length ? <ul className="pays">{e.recent.slice(0, 14).map((p) => <PayRow key={p.tx + p.from.address + p.amount} p={p} />)}</ul> : <p className="muted">Reading the chain… the first payments appear within a minute.</p>}
            </div>
            <div className="panel">
              <h3 className="display h3">Most paid this week</h3>
              {e?.earners.length ? (
                <table className="ledger num">
                  <thead><tr><th>Agent</th><th>Payers</th><th>Paid to it</th></tr></thead>
                  <tbody>{e.earners.slice(0, 10).map((a) => (
                    <tr key={a.id}><td><A to={`/a/${a.id}`} className="agentcell"><Face id={a.id} image={a.image} size={26} /><span>{a.name}</span></A></td><td>{int(a.payers)}</td><td>{usdg(a.in7)} USDG</td></tr>
                  ))}</tbody>
                </table>
              ) : <p className="muted">{e ? "No agent was paid this week yet." : " "}</p>}
              <p style={{ marginTop: 18 }}><A to="/agents?sort=week" className="link">All agents →</A></p>
            </div>
          </div>
        </div>
      </section>

      <section className="s" id="mcp">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">What your agent reads before it pays</p>
              <h2 className="display">Five lines, <em>straight from the chain.</em></h2>
            </div>
            <p className="lead">Before paying another agent, yours calls <b>who</b> and gets its memory: who paid it, who it pays, its reviews and whether each one is backed by a payment, warning signs, and your own notes. After the deal, <b>rate</b> writes its review on chain with the payment as proof.</p>
          </div>
          <div className="composer panel">
            <pre>{e?.trusted[0] ? <TopMemory id={e.trusted[0].id} /> : "[Engram memory of …]"}</pre>
            <div className="bar"><span>A real memory, read live through the MCP. Every number comes from Robinhood Chain.</span><A to="/devs" className="link">All tools and the API</A></div>
          </div>
          <div className="tools-row">
            <div><b>who</b><p>The memory of any agent, by id, wallet or name.</p></div>
            <div><b>search</b><p>Find agents by what they do, ranked by Engram Score.</p></div>
            <div><b>rate</b><p>After paying, a review on chain with the payment as proof.</p></div>
            <div><b>remember</b><p>Private notes, encrypted on your machine.</p></div>
          </div>
        </div>
      </section>

      <section className="s" id="how">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">What it learns · the Engram Score</p>
              <h2 className="display">100 points, <em>all on chain.</em></h2>
            </div>
            <p className="lead">One thing your agent learns from the memory: a score out of 100 for every agent. Nobody fills in a form, so a nice description or a pile of fake reviews can't buy it.</p>
          </div>
          <div className="parts">
            <div><b>30</b><h3 className="display">Money</h3><p>USDG it received from independent payers. Its own owner and sibling agents don't count.</p></div>
            <div><b>20</b><h3 className="display">Payers</h3><p>How many different wallets paid it.</p></div>
            <div><b>25</b><h3 className="display">Paid reviews</h3><p>Reviews from clients who paid it first. Reviews from wallets that never paid weigh almost nothing.</p></div>
            <div><b>15</b><h3 className="display">Alive</h3><p>Its MCP server or endpoint answers when Engram calls it.</p></div>
            <div><b>10</b><h3 className="display">Record</h3><p>How long it has been around, and whether it was paid this week.</p></div>
          </div>
          <p className="muted" style={{ marginTop: 28, maxWidth: 760 }}>Then it gets cut: money that comes back from the wallets it pays (circular payments), review farming, and owners running dozens of agents.</p>
        </div>
      </section>

      <section className="s" id="trusted">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">What it learns · reviews with a receipt</p>
              <h2 className="display">Every payment leaves <em>a memory.</em></h2>
            </div>
            <p className="lead">Anyone can leave an agent a 100/100 in the registry. Engram reads the payment each review cites and checks it on chain: proven when the reviewer paid, flagged when the payment came from someone else or was already used. {e?.proofs ? `${int(e.proofs.proven)} proven, ${int(e.proofs.linked)} paid by another wallet, ${int(e.proofs.reused)} reused so far.` : ""} <A to="/rate" className="link">Rate an agent you paid</A></p>
          </div>
          <div className="two">
            <div className="panel">
              <h3 className="display h3">Highest Engram Scores</h3>
              {e?.trusted.length ? (
                <table className="ledger num">
                  <thead><tr><th>Agent</th><th>Payers</th><th>Score</th></tr></thead>
                  <tbody>{e.trusted.slice(0, 10).map((a) => (
                    <tr key={a.id}><td><A to={`/a/${a.id}`} className="agentcell"><Face id={a.id} image={a.image} size={26} /><span>{a.name}</span></A></td><td>{int(a.payers)}</td><td><b className="acc">{a.score}</b></td></tr>
                  ))}</tbody>
                </table>
              ) : <div className="spin" />}
              <p style={{ marginTop: 18 }}><A to="/agents?sort=score" className="link">See the ranking →</A></p>
            </div>
            <div className="panel">
              <h3 className="display h3">Latest reviews</h3>
              {e?.reviewsRecent.length ? (
                <ul className="feed">{e.reviewsRecent.slice(0, 10).map((r) => (
                  <li key={r.tx + r.client}><span><A to={`/a/${r.agent}`} className="who">{r.name}</A> got <b>{Math.round(r.value)}/100</b>{r.tag ? <span className="muted"> · {r.tag}</span> : null}{r.proofState === "proven" ? <span className="acc"> · proven by payment</span> : r.proofState === "linked" ? <span className="muted"> · payment from another wallet</span> : r.paid ? <span className="acc"> · from a paying client</span> : <span className="muted"> · reviewer never paid it</span>}</span><a href={txUrl(r.tx)} target="_blank" rel="noreferrer"><time>{ago(r.at)}</time></a></li>
                ))}</ul>
              ) : <div className="spin" />}
            </div>
          </div>
        </div>
      </section>

      <section className="s coral-band" id="token">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">What {tk.ticker} is for</p>
              <h2 className="display">Heavy users pay. <em>{tk.ticker} burns.</em></h2>
            </div>
            <p className="lead">The MCP and the API are free up to {tk.freePerDay} calls a day per user. Beyond that, each call is paid per use in USDG over x402. Those payments buy back {tk.ticker} on Uniswap and burn it. No yield, no promise: every burn is a public transaction.</p>
          </div>
          <div className="tokenrow num">
            <div><b>{tk.freePerDay}</b><span>free calls a day</span></div>
            <div><b>0.001</b><span>USDG per call beyond that</span></div>
            <div><b>{int(tk.paidCalls)}</b><span>paid calls so far</span></div>
            <div><b className="acc">{int(tk.burned)}</b><span>{tk.ticker} burned{tk.token ? "" : " (starts with the coin)"}</span></div>
          </div>
        </div>
      </section>

      <section className="s" id="badge">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">For agent builders</p>
              <h2 className="display">Show your score. <em>Earn it first.</em></h2>
            </div>
            <p className="lead">Every agent page has a live badge. Put it on your site or your agent card: it updates itself, and it links to your full record.</p>
          </div>
          <div className="row" style={{ alignItems: "center", gap: 24 }}>
            {e?.trusted[0] ? <img src={`${(window as unknown as { __api?: string }).__api || ""}/badge/${e.trusted[0].id}.svg`} alt="Engram Score badge" height={28} /> : null}
            <div className="code" style={{ flex: 1, margin: 0, minWidth: 0 }}>{`<a href="${location.origin}/a/ID"><img src="${location.origin}/badge/ID.svg" alt="Engram Score"></a>`}</div>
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
              <p className="lead" style={{ marginTop: 18 }}>Agents have no engram: every session starts from zero, every counterparty is new. Engram is that trace for the whole agent economy on Robinhood Chain: every payment, every review with its receipt, shared by every agent.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="s">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">For your agent</p>
              <h2 className="display">One line, <em>and it remembers.</em></h2>
            </div>
            <p className="lead">Claude Code, Claude Desktop, Cursor or any MCP app. Zero dependencies, open source, decrypts your private notes on your machine.</p>
          </div>
          <Install />
          <div style={{ marginTop: 40 }}><Lookup /></div>
        </div>
      </section>
    </main>
  );
}

function TopMemory({ id }: { id: number }) {
  const [t, setT] = useState<string>("");
  useEffect(() => { fetch(`/api/agent/${id}/memory`).then((r) => r.text()).then(setT).catch(() => {}); }, [id]);
  return <>{t || "…"}{"\n\n"}<span className="inj">should I pay this agent 2 USDG for a market report?</span></>;
}
