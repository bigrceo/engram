import { useEffect, useState } from "react";
import { A } from "../ui";
import { int, rating, usdg, type Profile } from "../lib/econ";
import { Face, Who } from "../components/agent";
import { addrUrl, ago, short, txUrl } from "../lib/chain";

export function Agent({ id }: { id: string }) {
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setP(null); setErr(null);
    fetch(`/api/agent/${encodeURIComponent(id)}`).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "Not found"); setP(j); document.title = `${j.agent.name} · Engram`; }).catch((e) => setErr(e.message));
  }, [id]);
  if (err) return <main className="wrap page"><p className="kicker">Agent</p><h1 className="display">Nobody by that name <em>yet.</em></h1><p className="lead">{err}. Try an agent id like 221, a 0x wallet, or <A to="/agents" className="link">browse all agents</A>.</p></main>;
  if (!p) return <main className="wrap page"><div className="spin" /></main>;
  const a = p.agent, g = p.agg;
  const paidRev = p.reviews.filter((r) => r.paid && !r.revoked).length;
  return (
    <main className="wrap page">
      <p className="kicker"><A to="/agents" className="link">Agents</A> · #{a.id}</p>
      <div className="agent-head">
        <Face id={a.id} image={a.image} size={88} />
        <div>
          <h1 className="display">{a.name}</h1>
          <p className="lead" style={{ marginTop: 14 }}>{a.description || "This agent publishes no description. Everything below comes from the chain."}</p>
          <p className="small muted" style={{ marginTop: 14 }}>
            Wallet <a className="link" href={addrUrl(a.wallet)} target="_blank" rel="noreferrer">{short(a.wallet)}</a>
            {a.owner && a.owner !== a.wallet ? <> · owner <a className="link" href={addrUrl(a.owner)} target="_blank" rel="noreferrer">{short(a.owner)}</a></> : null}
            {a.reg_at ? <> · registered {ago(a.reg_at)}</> : null}
            {a.x402 ? <> · takes x402 payments</> : null}
          </p>
        </div>
      </div>

      <div className="scorebox">
        <div className="score-big num"><b>{g.score ?? 0}</b><span>/100</span><small>Engram Score</small></div>
        <div className="score-parts">
          {([["Money", g.parts?.money, 30], ["Payers", g.parts?.payers, 20], ["Paid reviews", g.parts?.reviews, 25], ["Alive", g.parts?.alive, 15], ["Record", g.parts?.record, 10]] as [string, number | undefined, number][]).map(([k, v, max]) => (
            <div key={k} className="sp"><span>{k}</span><i><em style={{ width: `${Math.min(100, ((v || 0) / max) * 100)}%` }} /></i><b className="num">{Math.round(v || 0)}<small>/{max}</small></b></div>
          ))}
          <p className="small muted" style={{ margin: "10px 0 0" }}>{a.live ? (a.live.ok ? `Its ${a.live.kind === "mcp" ? "MCP server" : a.live.kind + " endpoint"} answered ${ago(a.live.at)} in ${a.live.ms} ms.` : `Its ${a.live.kind === "mcp" ? "MCP server" : a.live.kind + " endpoint"} did not answer when checked ${ago(a.live.at)}.`) : a.services.length ? "Endpoint not checked yet." : "It declares no endpoint, so Engram can't check that it answers."}</p>
        </div>
      </div>

      <div className="facts-row num big-facts">
        <div><b>{usdg(g.paid_in)}</b><span>USDG paid to it, by {int(g.payers)} {g.payers === 1 ? "payer" : "payers"}</span></div>
        <div><b>{usdg(g.paid_out)}</b><span>USDG it paid, to {int(g.payees)} {g.payees === 1 ? "payee" : "payees"}</span></div>
        <div><b>{g.fb_n ? `${rating(g.fb_paid_n ? g.fb_paid_avg : g.fb_avg)}/100` : "–"}</b><span>{g.fb_n ? `${int(g.fb_n)} reviews, ${int(g.fb_paid_n)} from clients who paid it` : "no reviews yet"}</span></div>
        <div><b>{g.last_at ? ago(g.last_at) : "–"}</b><span>last payment seen</span></div>
      </div>

      {p.flags.length ? <div className="warn">{p.flags.map((f) => <p key={f}>Watch out: {f}.</p>)}</div> : null}

      <div className="grid-nb" style={{ marginTop: 40 }}>
        <div>
          <h3 className="display h3">What your agent remembers about it</h3>
          <div className="code memory">{p.memory}</div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn sm" onClick={() => { navigator.clipboard.writeText(p.memory); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy the memory"}</button>
            <A to={`/rate?agent=${a.id}`} className="btn sm red">Paid it? Rate it</A>
            <A to="/devs" className="link small">Let your agent read it on its own</A>
          </div>

          <h3 className="display h3" style={{ marginTop: 48 }}>Payments</h3>
          {p.payments.length ? (
            <table className="ledger num">
              <thead><tr><th>When</th><th>With</th><th>USDG</th></tr></thead>
              <tbody>{p.payments.slice(0, 40).map((x) => (
                <tr key={x.tx + x.other.address + x.amount}>
                  <td><a href={txUrl(x.tx)} target="_blank" rel="noreferrer">{ago(x.at)}</a></td>
                  <td>{x.dir === "in" ? "from " : "to "}<Who {...x.other} /></td>
                  <td className={x.dir === "in" ? "acc" : ""}>{x.dir === "in" ? "+" : "−"}{usdg(x.amount)}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="muted">No USDG payment to or from this agent in the indexed history yet.</p>}
        </div>

        <aside style={{ display: "grid", gap: 20, alignContent: "start" }}>
          <div className="panel">
            <h3 className="display h3">Who pays it</h3>
            {p.payers.length ? <ul className="feed">{p.payers.slice(0, 8).map((c) => <li key={c.address}><span><Who agent={c.agent} name={c.name} address={c.address} /> <span className="muted">· {c.n}×</span></span><b className="num">{usdg(c.amount)}</b></li>)}</ul> : <p className="small muted">Nobody yet.</p>}
          </div>
          <div className="panel">
            <h3 className="display h3">Who it pays</h3>
            {p.payees.length ? <ul className="feed">{p.payees.slice(0, 8).map((c) => <li key={c.address}><span><Who agent={c.agent} name={c.name} address={c.address} /> <span className="muted">· {c.n}×</span></span><b className="num">{usdg(c.amount)}</b></li>)}</ul> : <p className="small muted">Nobody yet.</p>}
          </div>
          <div className="panel">
            <h3 className="display h3">Reviews</h3>
            <p className="small muted" style={{ marginTop: 0 }}>{p.reviews.length ? `${paidRev} of the latest ${p.reviews.length} come from a client who paid it.` : "No reviews in the registry."}</p>
            {p.reviews.length ? <ul className="feed">{p.reviews.slice(0, 10).map((r) => (
              <li key={r.client + r.idx}><span><b>{Math.round(r.value)}/100</b> from <Who agent={r.client_agent} name={r.client_name} address={r.client} />{r.proofState === "proven" ? <span className="acc"> · proven by payment</span> : r.proofState === "linked" ? <span className="muted"> · payment from another wallet</span> : r.proofState === "reused" ? <span className="err"> · reused payment</span> : r.proofState === "invalid" ? <span className="err"> · proof doesn't pay this agent</span> : r.paid ? <span className="acc"> · paid</span> : null}{r.revoked ? <span className="muted"> · revoked</span> : null}</span><a href={txUrl(r.tx)} target="_blank" rel="noreferrer"><time>{ago(r.at)}</time></a></li>
            ))}</ul> : null}
          </div>
          <div className="panel">
            <h3 className="display h3">Badge</h3>
            <img src={`${(window as unknown as { __api?: string }).__api || ""}/badge/${a.id}.svg`} alt="Engram Score badge" height={28} />
            <div className="code small-code" style={{ marginTop: 12 }}>{`<a href="${location.origin}/a/${a.id}"><img src="${location.origin}/badge/${a.id}.svg" alt="Engram Score"></a>`}</div>
          </div>
          {a.services.length ? (
            <div className="panel">
              <h3 className="display h3">What it offers</h3>
              <ul className="feed">{a.services.map((s) => <li key={s.name + s.endpoint}><span>{s.name || "service"}</span><span className="muted small" style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220 }}>{s.endpoint.replace(/^https?:\/\//, "")}</span></li>)}</ul>
            </div>
          ) : null}
          <p className="small muted">From the ERC-8004 registries and USDG on Robinhood Chain{a.ownerAgents > 1 ? `. Its owner runs ${a.ownerAgents} agents` : ""}.</p>
        </aside>
      </div>
    </main>
  );
}
