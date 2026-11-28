import { useEffect, useState } from "react";
import { useStats, A } from "../ui";
import { pulse, nextPayout, fmtIn, clock, ago, short, txUrl, addrUrl, type Pulse } from "../lib/chain";

type Transfer = { tx: string; block: number; to: string; amount: number; at: number | null };

export function Stock() {
  const s = useStats();
  const [p, setP] = useState<Pulse | null>(null);
  const [now, setNow] = useState(Date.now());
  const [paid, setPaid] = useState<Transfer[] | null>(null);
  useEffect(() => {
    if (!s) return;
    let on = true;
    const go = () => pulse(s.operator).then((x) => on && setP(x)).catch(() => {});
    go();
    const t = setInterval(go, 6000);
    fetch("/api/chain/payouts").then((r) => r.json()).then((j) => on && setPaid(j.transfers || [])).catch(() => on && setPaid([]));
    return () => { on = false; clearInterval(t); };
  }, [s?.operator]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const next = nextPayout(now);
  const potUsd = p ? p.pot * p.nvdaUsd + p.usdg : 0;

  return (
    <>
      <div className="pot">
        <div className="panel acc">
          <p className="muted" style={{ margin: "0 0 10px" }}>This week's pot, read live from Robinhood Chain</p>
          <div className="big num">{p ? p.pot.toFixed(4) : "…"}<small>NVDA</small></div>
          <div className="facts-row num">
            <div><b>{p ? "$" + potUsd.toFixed(2) : "…"}</b><span>pot value, NVDA at {p ? "$" + p.nvdaUsd.toFixed(2) : "…"} (Chainlink)</span></div>
            <div><b>{fmtIn(next - now)}</b><span>{clock(next, "Europe/Paris")} Paris · {clock(next, "America/New_York")} New York</span></div>
            <div><b>{s ? s.week.points.toLocaleString("en-US") : "…"}</b><span>points earned this week by {s ? s.week.earners.toLocaleString("en-US") : "…"} {s?.week.earners === 1 ? "person" : "people"}</span></div>
          </div>
          {s?.operator ? <p className="small muted" style={{ marginTop: 26 }}>The pot is the payout wallet <a href={addrUrl(s.operator)} target="_blank" rel="noreferrer" className="link">{short(s.operator)}</a>. It fills from {s.ticker} creator fees and from agents paying to use the memory API. It buys NVDA on Robinhood Chain and splits it by points.</p> : null}
        </div>
        <div className="panel">
          <ul className="earn">
            <li><b>+1</b><p>Each new thing in your notebook<span>up to 25 a day, from chats, imports or typed by you</span></p></li>
            <li><b>+5</b><p>Each day you use it<span>any app counts: ChatGPT, Claude, Gemini, Cursor</span></p></li>
            <li><b>+50</b><p>Each friend who sticks<span>they use it 3 days, you get 50 and they get 25</span></p></li>
            <li><b>×1.5</b><p>Holding {s?.ticker ?? "$UNFORGET"}<span>your week's points count one and a half times</span></p></li>
          </ul>
          <p style={{ marginTop: 22 }}><A to="/notebook" className="btn">Start earning</A></p>
        </div>
      </div>

      <div className="two">
        <div className="panel">
          <h3 className="display" style={{ marginBottom: 18 }}>Paid out, on the chain</h3>
          {paid === null ? <div className="spin" /> : paid.length ? (
            <table className="ledger num">
              <thead><tr><th>When</th><th>To</th><th>NVDA</th></tr></thead>
              <tbody>{paid.slice(0, 8).map((t) => (
                <tr key={t.tx + t.to}><td><a href={txUrl(t.tx)} target="_blank" rel="noreferrer">{t.at ? ago(t.at) : `block ${t.block}`}</a></td><td><a href={addrUrl(t.to)} target="_blank" rel="noreferrer">{short(t.to)}</a></td><td>{t.amount.toFixed(5)}</td></tr>
              ))}</tbody>
            </table>
          ) : (
            <p className="muted">No payout has left the wallet yet. The first split runs {clock(next, "Europe/Paris")} Paris time, for everyone with points and a wallet. Each one will appear here with its transaction.</p>
          )}
        </div>
        <Console />
      </div>
    </>
  );
}

function Console() {
  const s = useStats(8000);
  type Row = { k: string; at: number; node: React.ReactNode };
  const rows: Row[] = [];
  if (s) {
    s.recent.forEach((w, i) => rows.push({ k: "w" + w.at + i, at: w.at, node: <>A memory was saved <i>· notebook {w.who}…</i></> }));
    s.seals.slice(0, 6).forEach((e) => rows.push({ k: "e" + e.id, at: e.created_at, node: <>Hour #{e.id} sealed, {e.count} {e.count === 1 ? "write" : "writes"} {e.tx ? <a href={txUrl(e.tx)} target="_blank" rel="noreferrer" className="link">on chain</a> : <i>· anchoring</i>}</> }));
  }
  rows.sort((a, b) => b.at - a.at);
  return (
    <div className="panel">
      <h3 className="display" style={{ marginBottom: 18, display: "flex", alignItems: "center", gap: 12 }}>Right now <span className="pulse" /></h3>
      {!s ? <div className="spin" /> : rows.length ? (
        <ul className="feed">{rows.slice(0, 8).map((r) => <li key={r.k}><span>{r.node}</span><time>{ago(r.at)}</time></li>)}</ul>
      ) : <p className="muted">Quiet so far. Be the first notebook: drop your export above.</p>}
      {s ? <p className="small muted" style={{ marginTop: 16 }}>{s.people.toLocaleString("en-US")} notebooks · {s.memories.toLocaleString("en-US")} memories · {s.readCallsToday.toLocaleString("en-US")} reads by an AI in 24 h</p> : null}
    </div>
  );
}
