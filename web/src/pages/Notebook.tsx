import { useEffect, useState } from "react";
import { useVault, A } from "../ui";
import { addMany, api, createKey, edit, forgetDevice, live, remove, sync, useKey } from "../lib/vault";
import { ago, nvdaOf, short } from "../lib/chain";

type Me = { vault: string; code: string; wallet: string | null; paused: string[]; week: string; weekPoints: number; allPoints: number; rank: number; earners: number; days: number; memories: number; reads: { app: string; n: number; at: number }[]; referrals: number; referralsActive: number; payouts: { week: string; amount: string; tx: string; at: number }[] };
const APPS: [string, string][] = [["chatgpt", "ChatGPT"], ["claude", "Claude"], ["gemini", "Gemini"], ["claude-desktop", "Claude Desktop"], ["cursor", "Cursor"], ["mcp", "Other MCP apps"], ["chat", "Private chat"]];
const appName = (a: string) => Object.fromEntries(APPS)[a] || (a === "web" ? "This website" : a === "api" ? "Agent API" : a);
const SRC: Record<string, string> = { chatgpt: "from ChatGPT", claude: "from Claude", gemini: "from Gemini", paste: "from your AI", you: "you wrote it", mcp: "from an MCP app", cursor: "from Cursor", "claude-desktop": "from Claude Desktop", chat: "from private chat" };

export function Notebook() {
  const v = useVault();
  const mems = live().sort((a, b) => b.t - a.t);
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keyIn, setKeyIn] = useState("");
  const [text, setText] = useState("");
  const [show, setShow] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [ext, setExt] = useState(false);
  const [wallet, setWallet] = useState("");
  const [held, setHeld] = useState<number | null>(null);

  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2200); };
  const refresh = () => api<Me>("/api/me").then((m) => { setMe(m); setWallet(m.wallet || ""); if (m.wallet) nvdaOf(m.wallet).then(setHeld).catch(() => {}); }).catch((e) => setErr(e.message));
  useEffect(() => { if (v.key) { sync().then(refresh).catch(() => refresh()); } }, [v.key]);
  useEffect(() => {
    setExt(document.documentElement.dataset.unforgetExt === "1");
    const f = (e: MessageEvent) => { if (e.source === window && e.data?.unforget === "ext-ready") setExt(true); if (e.data?.unforget === "ext-linked") say("Extension connected. Open ChatGPT, Claude or Gemini."); };
    addEventListener("message", f);
    postMessage({ unforget: "ping" }, location.origin);
    return () => removeEventListener("message", f);
  }, []);

  async function run(f: () => Promise<unknown>) {
    setBusy(true); setErr(null);
    try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  if (!v.key) {
    return (
      <main className="wrap page">
        <p className="kicker">Your notebook</p>
        <h1 className="display">One notebook of you, <em>for every AI.</em></h1>
        <p className="lead" style={{ marginBottom: 36 }}>Start one in a click. You get a key, made on this device. It locks your notebook and it's the only way to open it, so keep it somewhere safe.</p>
        <div className="grid-nb">
          <div className="panel">
            <h3 className="display" style={{ marginBottom: 14 }}>New here</h3>
            <p className="muted" style={{ marginTop: 0 }}>{mems.length ? `${mems.length} memories are waiting in this browser. ` : ""}Free, no email, no password.</p>
            <button className="btn red" disabled={busy} onClick={() => run(createKey)}>{busy ? "Creating…" : "Create my notebook"}</button>
            <p className="small muted" style={{ marginTop: 16 }}>Or first <A to="/#know" className="link">see what ChatGPT knows about you</A>.</p>
          </div>
          <div className="panel">
            <h3 className="display" style={{ marginBottom: 14 }}>I have a key</h3>
            <input className="field" placeholder="ABCD-EFGH-…" value={keyIn} onChange={(e) => setKeyIn(e.target.value)} />
            <button className="btn" style={{ marginTop: 12 }} disabled={busy || keyIn.length < 20} onClick={() => run(() => useKey(keyIn))}>Open my notebook</button>
          </div>
        </div>
        {err ? <p className="err">{err}</p> : null}
      </main>
    );
  }

  const ref = me ? `${location.origin}/?ref=${me.code}` : "";
  return (
    <main className="wrap page">
      <p className="kicker">Your notebook</p>
      <h1 className="display">{mems.length ? <>{mems.length} things <em>your AI knows.</em></> : <>Empty for now. <em>Tell it about you.</em></>}</h1>
      <div className="grid-nb" style={{ marginTop: 36 }}>
        <div>
          <div className="row" style={{ marginBottom: 18 }}>
            <input className="field" style={{ flex: 1, minWidth: 220 }} placeholder="Add something, like “I'm allergic to peanuts”" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { addMany([{ text, src: "you" }]); setText(""); } }} />
            <button className="btn" disabled={!text.trim()} onClick={() => { addMany([{ text, src: "you" }]); setText(""); }}>Add</button>
          </div>
          <ul className="mems">
            {mems.slice(0, 300).map((m) => (
              <li key={m.id}>
                <div>
                  <div className="t" contentEditable suppressContentEditableWarning onBlur={(e) => { const t = e.currentTarget.textContent?.trim() || ""; if (t && t !== m.text) edit(m.id, { text: t }); }}>{m.text}</div>
                  <div className="m">{SRC[m.src] || m.src} · {ago(m.t)}{m.dirty ? " · saving…" : ""}</div>
                </div>
                <button onClick={() => remove(m.id)} aria-label="Forget this">Forget</button>
              </li>
            ))}
          </ul>
          {!mems.length ? <p className="muted">Install the extension and chat as usual, or <A to="/#know" className="link">import what ChatGPT knows</A>.</p> : null}
        </div>

        <aside style={{ display: "grid", gap: 20 }}>
          <div className="panel">
            <p className="muted small" style={{ margin: 0 }}>This week</p>
            <div className="big num" style={{ fontSize: 76, margin: "6px 0 8px" }}>{me ? me.weekPoints : "…"}<small>points</small></div>
            <p className="muted small" style={{ margin: 0 }}>{me ? `#${me.rank} of ${Math.max(me.earners, 1)} this week · ${me.allPoints} all time · ${me.days} active ${me.days === 1 ? "day" : "days"}` : ""}</p>
            <div style={{ marginTop: 22 }}>
              <p className="small" style={{ margin: "0 0 8px", fontWeight: 500 }}>Your wallet for the Monday NVDA</p>
              <div className="row">
                <input className="field" style={{ flex: 1, minWidth: 0 }} placeholder="0x… (Robinhood Chain)" value={wallet} onChange={(e) => setWallet(e.target.value.trim())} />
                <button className="btn sm" disabled={busy || wallet === (me?.wallet || "")} onClick={() => run(async () => { await api("/api/me", { method: "POST", body: JSON.stringify({ wallet: wallet || null }) }); await refresh(); say("Wallet saved"); })}>Save</button>
              </div>
              {me?.wallet ? <p className="small muted" style={{ marginBottom: 0 }}>{short(me.wallet)} holds {held != null ? held.toFixed(5) : "…"} NVDA</p> : <p className="small muted" style={{ marginBottom: 0 }}>Points without a wallet roll into next week.</p>}
            </div>
          </div>

          <div className="panel">
            <h3 className="display" style={{ marginBottom: 8 }}>Invite a friend</h3>
            <p className="small muted" style={{ marginTop: 0 }}>When they use it 3 days: +50 for you, +25 for them. {me ? `${me.referralsActive} of ${me.referrals} joined so far.` : ""}</p>
            <div className="row"><input className="field" readOnly value={ref} style={{ flex: 1, minWidth: 0, fontSize: 14 }} /><button className="btn sm" onClick={() => { navigator.clipboard.writeText(ref); say("Link copied"); }}>Copy</button></div>
          </div>

          <div className="panel">
            <h3 className="display" style={{ marginBottom: 8 }}>Your key</h3>
            <p className="small muted" style={{ marginTop: 0 }}>Save it in your password manager. It opens your notebook on another device, in the extension and in Claude Desktop. We can't recover it.</p>
            <div className="keybox">{show ? v.key : v.key.replace(/[A-Z0-9]/g, "•")}</div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn sm ghost" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
              <button className="btn sm" onClick={() => { navigator.clipboard.writeText(v.key!); say("Key copied. Keep it safe."); }}>Copy key</button>
              {ext ? <button className="btn sm red" onClick={() => postMessage({ unforget: "link", key: v.key }, location.origin)}>Connect the extension</button> : <A to="/install" className="link small">Get the extension</A>}
            </div>
          </div>

          <div className="panel">
            <h3 className="display" style={{ marginBottom: 6 }}>Who can read it</h3>
            {APPS.map(([id, name]) => (
              <label className="toggle" key={id}>
                <span>{name}</span>
                <input type="checkbox" checked={!me?.paused.includes(id)} onChange={(e) => run(async () => {
                  const paused = e.target.checked ? (me?.paused || []).filter((x) => x !== id) : [...(me?.paused || []), id];
                  await api("/api/me", { method: "POST", body: JSON.stringify({ paused }) }); await refresh();
                })} />
              </label>
            ))}
          </div>

          <div className="panel">
            <h3 className="display" style={{ marginBottom: 10 }}>Journal</h3>
            <p className="small muted" style={{ marginTop: 0 }}>Every time an app read your notebook.</p>
            {me?.reads.length ? <ul className="feed">{me.reads.slice(0, 12).map((r, i) => <li key={i}><span>{appName(r.app)} read {r.n}</span><time>{ago(r.at)}</time></li>)}</ul> : <p className="small muted">No reads yet.</p>}
          </div>
          <p className="small muted">Sealed every hour on Robinhood Chain. <A to="/verify" className="link">Verify</A> · <button className="link" onClick={() => { if (confirm("Remove the notebook from this browser? Make sure you saved your key.")) forgetDevice(); }}>Log out of this browser</button></p>
        </aside>
      </div>
      {err ? <p className="err">{err}</p> : null}
      {toast ? <div className="toast">{toast}</div> : null}
    </main>
  );
}
