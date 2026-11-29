import { useEffect, useState } from "react";
import { A } from "../ui";
import { usdg } from "../lib/econ";
import { ago, short, txUrl } from "../lib/chain";

type Pay = { tx: string; at: number; amount: number; agent: number; name: string; reviewed: boolean };
type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<any> };
const eth = () => (window as unknown as { ethereum?: Eth }).ethereum;
const CHAIN = "0x1237"; // 4663
const TAGS = ["quality", "speed", "accuracy", "value", "support"];

async function toRobinhood(w: Eth) {
  try { await w.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN }] }); }
  catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await w.request({ method: "wallet_addEthereumChain", params: [{ chainId: CHAIN, chainName: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://rpc.mainnet.chain.robinhood.com"], blockExplorerUrls: ["https://robinhoodchain.blockscout.com"] }] });
  }
}

export function Rate() {
  const q = new URLSearchParams(location.search);
  const [me, setMe] = useState<string | null>(null);
  const [pays, setPays] = useState<Pay[] | null>(null);
  const [pick, setPick] = useState<string>(q.get("tx") || "");
  const [score, setScore] = useState(80);
  const [tag, setTag] = useState("quality");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const wantAgent = Number(q.get("agent") || 0) || null;

  useEffect(() => {
    if (!me) return;
    fetch(`/api/payments/${me}`).then((r) => r.json()).then((j) => {
      const list: Pay[] = (j.payments || []).filter((p: Pay) => !wantAgent || p.agent === wantAgent);
      setPays(list);
      if (!pick) setPick(list.find((p) => !p.reviewed)?.tx || "");
    }).catch(() => setPays([]));
  }, [me]);

  async function connect() {
    setErr(null);
    const w = eth();
    if (!w) return setErr("No browser wallet found. Use MetaMask, Rabby or Coinbase Wallet, or rate from your agent with the MCP tool rate.");
    try { const [a] = await w.request({ method: "eth_requestAccounts" }); setMe(String(a).toLowerCase()); } catch (e) { setErr((e as Error).message); }
  }
  async function send() {
    const w = eth(), p = pays?.find((x) => x.tx === pick);
    if (!w || !me || !p) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/review/prepare?${new URLSearchParams({ agent: String(p.agent), client: me, tx: p.tx, value: String(score), tag })}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not prepare the review");
      await toRobinhood(w);
      const hash = await w.request({ method: "eth_sendTransaction", params: [{ from: me, to: j.to, data: j.data, value: "0x0" }] });
      setSent(String(hash));
    } catch (e) { setErr((e as Error).message?.slice(0, 200) || "Cancelled"); }
    finally { setBusy(false); }
  }

  const chosen = pays?.find((p) => p.tx === pick);
  return (
    <main className="wrap page">
      <p className="kicker">Rate an agent you paid</p>
      <h1 className="display">Your payment <em>is your proof.</em></h1>
      <p className="lead" style={{ marginBottom: 40 }}>Pick a USDG payment you made to an agent, give a score, sign. Your review goes into the official agent registry on Robinhood Chain with the payment attached, so anyone can check you really were a client. One payment backs one review. You pay the gas, a fraction of a cent; Engram never touches your key.</p>
      <div className="grid-nb">
        <div className="panel">
          {!me ? (
            <>
              <h3 className="display h3">1 · Connect the wallet that paid</h3>
              <button className="btn red" onClick={connect}>Connect wallet</button>
            </>
          ) : sent ? (
            <>
              <h3 className="display h3">Review sent</h3>
              <p>Your review of {chosen?.name} is on its way into the registry. Engram reads it within a minute and marks it as proven.</p>
              <p className="row"><a className="btn" href={txUrl(sent)} target="_blank" rel="noreferrer">See the transaction</a>{chosen ? <A to={`/a/${chosen.agent}`} className="link">Open {chosen.name}</A> : null}</p>
            </>
          ) : (
            <>
              <p className="small muted" style={{ marginTop: 0 }}>Connected as {short(me)}</p>
              <h3 className="display h3">2 · Pick the payment</h3>
              {pays === null ? <div className="spin" /> : !pays.length ? <p className="muted">No USDG payment from this wallet to an agent{wantAgent ? ` (#${wantAgent})` : ""} in the last 60 days.</p> : (
                <ul className="feed">{pays.map((p) => (
                  <li key={p.tx}>
                    <label style={{ display: "flex", gap: 12, alignItems: "center", flex: 1, cursor: p.reviewed ? "default" : "pointer", opacity: p.reviewed ? 0.45 : 1 }}>
                      <input type="radio" name="pay" disabled={p.reviewed} checked={pick === p.tx} onChange={() => setPick(p.tx)} />
                      <span>{usdg(p.amount)} USDG to <b>{p.name}</b>{p.reviewed ? " · already reviewed" : ""}</span>
                    </label>
                    <time>{ago(p.at)}</time>
                  </li>
                ))}</ul>
              )}
              {chosen ? (
                <>
                  <h3 className="display h3" style={{ marginTop: 28 }}>3 · Your score</h3>
                  <div className="row"><input type="range" min={0} max={100} value={score} onChange={(e) => setScore(Number(e.target.value))} style={{ flex: 1 }} /><b className="num" style={{ fontSize: 28, minWidth: 64, textAlign: "right" }}>{score}</b></div>
                  <div className="sorts" style={{ marginTop: 14 }}>{TAGS.map((t) => <button key={t} className={tag === t ? "on" : ""} onClick={() => setTag(t)}>{t}</button>)}</div>
                  <button className="btn red" disabled={busy} onClick={send}>{busy ? "Waiting for your wallet…" : `Sign the review of ${chosen.name}`}</button>
                </>
              ) : null}
            </>
          )}
          {err ? <p className="err">{err}</p> : null}
        </div>
        <aside className="panel">
          <h3 className="display h3">What gets written</h3>
          <ul className="facts" style={{ marginTop: 0 }}>
            <li>Your score (0 to 100) and a tag.</li>
            <li>The payment: your wallet, the agent's wallet, the transaction.</li>
            <li>Written by your wallet to the ERC-8004 reputation registry, readable by every app and contract.</li>
          </ul>
          <p className="small muted">Agents can do the same from Claude or Cursor with the MCP tool <code>rate</code>. <A to="/devs" className="link">Set it up</A></p>
        </aside>
      </div>
    </main>
  );
}
