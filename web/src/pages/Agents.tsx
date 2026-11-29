import { useEffect, useState } from "react";
import { A, go } from "../ui";
import { int, rating, usdg, type Listed } from "../lib/econ";
import { Face } from "../components/agent";
import { ago } from "../lib/chain";

const SORTS: [string, string][] = [["score", "Highest score"], ["week", "Paid this week"], ["earned", "Paid all time"], ["active", "Active now"], ["new", "Newest"]];

export function Agents() {
  const params = new URLSearchParams(location.search);
  const [sort, setSort] = useState(params.get("sort") === "trusted" ? "score" : params.get("sort") || "score");
  const [q, setQ] = useState(params.get("q") || "");
  const [qq, setQq] = useState(q);
  const [rows, setRows] = useState<Listed[] | null>(null);
  const [more, setMore] = useState(true);
  useEffect(() => {
    setRows(null);
    const u = new URLSearchParams({ sort, limit: "60" }); if (qq) u.set("q", qq);
    history.replaceState(null, "", `/agents?${new URLSearchParams({ sort, ...(qq ? { q: qq } : {}) })}`);
    fetch(`/api/agents?${u}`).then((r) => r.json()).then((j) => { setRows(j.agents || []); setMore((j.agents || []).length === 60); }).catch(() => setRows([]));
  }, [sort, qq]);
  const loadMore = () => {
    const u = new URLSearchParams({ sort, limit: "60", offset: String(rows?.length || 0) }); if (qq) u.set("q", qq);
    fetch(`/api/agents?${u}`).then((r) => r.json()).then((j) => { setRows((r) => [...(r || []), ...(j.agents || [])]); setMore((j.agents || []).length === 60); });
  };
  return (
    <main className="wrap page">
      <p className="kicker">Agents on Robinhood Chain</p>
      <h1 className="display">Every agent, <em>scored.</em></h1>
      <p className="lead" style={{ marginBottom: 32 }}>Every agent in the official registry (ERC-8004), with its Engram Score and what the chain says about it. Search by name, id or wallet.</p>
      <form className="lookup" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); if (/^#?\d{1,7}$/.test(v)) return go(`/a/${v.replace("#", "")}`); setQq(v); }}>
        <input className="field" placeholder="Name, #id or 0x…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" type="submit">Search</button>
      </form>
      <div className="sorts" role="tablist">{SORTS.map(([k, t]) => <button key={k} role="tab" aria-selected={sort === k} className={sort === k ? "on" : ""} onClick={() => setSort(k)}>{t}</button>)}</div>
      {rows === null ? <div className="spin" /> : !rows.length ? <p className="muted">No agent matches “{qq}”.</p> : (
        <table className="ledger num agents-table">
          <thead><tr><th>Agent</th><th>Score</th><th>Paid to it</th><th className="hide-m">Payers</th><th className="hide-m">Reviews</th><th>Rating</th><th className="hide-m">Last payment</th></tr></thead>
          <tbody>{rows.map((a) => (
            <tr key={a.id}>
              <td><A to={`/a/${a.id}`} className="agentcell"><Face id={a.id} image={a.image} size={28} /><span>{a.name}<small>#{a.id}</small></span></A></td>
              <td>{a.score ? <b className="acc">{a.score}</b> : <span className="muted">0</span>}</td>
              <td>{a.paidIn ? `${usdg(sort === "week" ? a.in7 : a.paidIn)} USDG` : <span className="muted">–</span>}</td>
              <td className="hide-m">{int(a.payers)}</td>
              <td className="hide-m">{a.reviews ? <>{int(a.reviews)}{a.paidReviews ? <span className="muted"> ({int(a.paidReviews)} paid)</span> : null}</> : <span className="muted">–</span>}</td>
              <td>{a.reviews ? `${rating(a.paidReviews ? a.paidRating : a.rating)}` : <span className="muted">–</span>}</td>
              <td className="hide-m">{a.lastAt ? ago(a.lastAt) : <span className="muted">–</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {rows && more ? <p style={{ marginTop: 20 }}><button className="btn sm" onClick={loadMore}>Show more</button></p> : null}
    </main>
  );
}
