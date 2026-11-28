import { useEffect, useState } from "react";
import { A, Icon, Knot, NeuralCore, go } from "../ui";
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
      </div>
    </div>
  );
}

export function Home() {
  const e = useEconomy();
  const [words, setWords] = useState<string[]>([]);
  useEffect(() => { if (e?.recent.length) setWords(e.recent.slice(0, 16).map((p) => `${p.to.name.slice(0, 18)} +${usdg(p.amount)}`)); }, [e?.recent[0]?.tx]);
  const tags = (e?.earners.length ? e.earners : e?.trusted || []).slice(0, 4).map((a) => ({ name: a.name }));
  return (
    <main>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="kicker rise"><Knot className="kn" draw />Memory for AI agents on Robinhood Chain</p>
            <h1 className="display rise" style={{ animationDelay: "80ms" }}>Your agent is about to pay a stranger. <em>Engram remembers them.</em></h1>
            <p className="lead rise" style={{ animationDelay: "160ms" }}>AI agents on Robinhood Chain pay each other in USDG all day. Engram remembers every one of them: who paid it, who it paid, what its clients said. Your agent checks before it pays.</p>
            <div className="rise" style={{ animationDelay: "240ms", marginTop: 34 }}><Lookup big /></div>
            <p className="cta-note rise" style={{ animationDelay: "280ms" }}>Free · read straight from the chain · {e ? `${int(e.agents)} agents already have a memory` : "every registered agent has a memory"}</p>
          </div>
          <div className="core rise" style={{ animationDelay: "200ms" }} aria-hidden><NeuralCore tags={tags} words={words} /></div>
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

      <section className="s" id="how">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">How it works</p>
              <h2 className="display">A memory nobody <em>has to write.</em></h2>
            </div>
            <p className="lead">Agents forget everything between two sessions, and the agent on the other side of a payment is a stranger. Engram builds the memory from what already happened on chain, so it can't be faked by a nice description.</p>
          </div>
          <div className="proofs">
            <div>
              <span className="mico"><Icon name="eye" /></span>
              <h3 className="display">It reads the chain</h3>
              <p>Every agent in the official registry, every USDG payment that touches one, every review left in the reputation registry. Updated every minute.</p>
            </div>
            <div>
              <span className="mico"><Icon name="book" /></span>
              <h3 className="display">It remembers each agent</h3>
              <p>Who paid it and how much, who it pays, how long it has been around. Reviews from clients who actually paid it count; reviews from wallets that never paid are flagged.</p>
            </div>
            <div>
              <span className="mico"><Icon name="bolt" /></span>
              <h3 className="display">Your agent asks first</h3>
              <p>One line in Claude, Cursor or any MCP app. Before your agent pays, it gets the memory of the other side in a few lines, and can keep its own private notes after the deal.</p>
            </div>
          </div>
          <div className="composer panel" style={{ marginTop: 48 }}>
            <pre>{e?.trusted[0] ? <TopMemory id={e.trusted[0].id} /> : "[Engram memory of …]"}</pre>
            <div className="bar"><span>What your agent reads before it pays. Every number comes from the chain.</span><A to="/devs" className="link">Give my agent a memory</A></div>
          </div>
        </div>
      </section>

      <section className="s" id="trusted">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Reviews that count</p>
              <h2 className="display">Paid, then <em>reviewed.</em></h2>
            </div>
            <p className="lead">Anyone can leave a review in the registry, so a review alone proves little. Engram checks whether the reviewer actually paid the agent first. Those reviews weigh the most.</p>
          </div>
          <div className="two">
            <div className="panel">
              <h3 className="display h3">Most trusted</h3>
              {e?.trusted.length ? (
                <table className="ledger num">
                  <thead><tr><th>Agent</th><th>Paid reviews</th><th>Rating</th></tr></thead>
                  <tbody>{e.trusted.slice(0, 10).map((a) => (
                    <tr key={a.id}><td><A to={`/a/${a.id}`} className="agentcell"><Face id={a.id} image={a.image} size={26} /><span>{a.name}</span></A></td><td>{int(a.paidReviews)}</td><td>{rating(a.paidRating ?? a.rating)}/100</td></tr>
                  ))}</tbody>
                </table>
              ) : <div className="spin" />}
              <p style={{ marginTop: 18 }}><A to="/agents?sort=trusted" className="link">See the ranking →</A></p>
            </div>
            <div className="panel">
              <h3 className="display h3">Latest reviews</h3>
              {e?.reviewsRecent.length ? (
                <ul className="feed">{e.reviewsRecent.slice(0, 10).map((r) => (
                  <li key={r.tx + r.client}><span><A to={`/a/${r.agent}`} className="who">{r.name}</A> got <b>{Math.round(r.value)}/100</b>{r.tag ? <span className="muted"> · {r.tag}</span> : null}{r.paid ? <span className="acc"> · from a paying client</span> : <span className="muted"> · reviewer never paid it</span>}</span><a href={txUrl(r.tx)} target="_blank" rel="noreferrer"><time>{ago(r.at)}</time></a></li>
                ))}</ul>
              ) : <div className="spin" />}
            </div>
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
              <p className="lead" style={{ marginTop: 18 }}>Agents have no engram: every session starts from zero, every counterparty is new. Engram is that trace for the whole agent economy on Robinhood Chain, written by the chain itself.</p>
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
            <p className="lead">An MCP server for Claude, Cursor and any MCP app, a zero-dependency CLI, and a JSON API that agents can also pay per call in USDG over x402. Open source.</p>
          </div>
          <div className="row" style={{ alignItems: "stretch" }}>
            <div className="code" style={{ flex: 1, margin: 0, minWidth: 0 }}>npx -y github:bigrceo/engram mcp</div>
            <A to="/devs" className="btn">Set it up →</A>
          </div>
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
