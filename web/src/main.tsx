import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
// The memory is computed right here in the browser from Hyperliquid's and Elysium's public endpoints (both allow any origin),
// so the site works even where Cloudflare's workers.dev is unreachable. The Worker serves the same answers to agents.
import { AGENTS, WALLETS, card, live, short } from "../../worker/src/hl.js";
import { snap } from "./lib/econ";
{
  const f = window.fetch.bind(window);
  const ok = (d: unknown, text = false) => new Response(text ? String(d) : JSON.stringify(d), { headers: { "content-type": text ? "text/plain" : "application/json" } });
  let lastTape: any = snap("/api/live");
  const memo = new Map<string, { at: number; p: Promise<any> }>();
  const once = (k: string, ttl: number, make: () => Promise<any>) => { const h = memo.get(k); if (h && Date.now() - h.at < ttl) return h.p; const p = make(); p.catch(() => memo.delete(k)); memo.set(k, { at: Date.now(), p }); return p; };
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input !== "string" || !input.startsWith("/api/")) return f(input, init);
    let m: RegExpExecArray | null;
    if ((m = /^\/api\/wallet\/(0x[0-9a-fA-F]{40})(\/memory)?$/.exec(input))) { const c = await once("w" + m[1].toLowerCase(), 30_000, () => card(m![1])); return m[2] ? ok(c.memory, true) : ok(c); }
    const tape = () => once("live", 8_000, async () => { const l = await live(); if (l.trades.length) { lastTape = l; return l; } return lastTape; });
    if (input === "/api/live") return ok(await tape());
    if (input === "/api/graph") return ok((await tape()).graph);
    if (input === "/api/agents") {
      const list = await once("agents", 120_000, () => Promise.all([...AGENTS.map((a) => a.wallet), ...WALLETS].map((w) => once("w" + w, 30_000, () => card(w)).catch(() => null))));
      return ok({ agents: list.filter(Boolean).map((c: any) => ({ address: c.address, name: c.agent?.name || short(c.address), agent: c.agent, score: c.score, pnlAll: c.pnlAll, volume: c.volume, accountValue: c.accountValue, liquidations: c.liquidations.length, hype: c.elysium.hype, txs: c.elysium.txs, flags: c.flags })) });
    }
    if (input === "/api/stats") return ok({ ticker: "$ENGRAM", token: (window as any).__CA || null });
    return f(input, init);
  }) as typeof fetch;
  (window as unknown as { __api: string }).__api = "https://engram.qubit-web.workers.dev";
}
import { Home } from "./pages/Home";
import { Devs } from "./pages/Devs";
import { Wallets } from "./pages/Wallets";
import { Wallet } from "./pages/Wallet";
import { A, EdgePixels, Footer, Icon, Logo, XLogo, useReveal, useStats } from "./ui";

type Row = [icon: string, title: string, desc: string, href: string];
const MENUS: Record<string, { label: string; rows: Row[]; cards: Row[] }> = {};
const LINKS: [string, string][] = [["Live", "/#live"], ["Wallets", "/wallets"], ["Agents", "/#agents"], ["Score", "/#score"], ["API", "/devs"]];

function Header({ path }: { path: string }) {
  const s = useStats(60_000);
  const [glass, setGlass] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [mob, setMob] = useState(false);
  const [ok, setOk] = useState(false);
  const shut = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const f = () => setGlass(window.scrollY > 12);
    f();
    addEventListener("scroll", f, { passive: true });
    const k = (e: KeyboardEvent) => e.key === "Escape" && (setMenu(null), setMob(false));
    addEventListener("keydown", k);
    return () => { removeEventListener("scroll", f); removeEventListener("keydown", k); };
  }, []);
  useEffect(() => { setMenu(null); setMob(false); }, [path]);
  const open = (k: string | null) => { clearTimeout(shut.current); setMenu(k); };
  return (
    <nav className={`nav ${glass ? "glass" : ""} ${menu || mob ? "solid" : ""}`} onMouseLeave={() => (shut.current = setTimeout(() => setMenu(null), 180))}>
      <div className="nav-shell">
        <div className="nav-bar">
          <A to="/" onMouseEnter={() => open(null)}><Logo /></A>
          <div className="nav-links">
            {LINKS.map(([t, h]) => <A key={h} to={h} onMouseEnter={() => open(null)} className={path === h ? "on" : ""}>{t}</A>)}
            {Object.entries(MENUS).map(([k, m]) => (
              <button key={k} type="button" className={menu === k ? "on" : ""} onMouseEnter={() => matchMedia("(hover: hover)").matches && open(k)} onClick={() => open(menu === k ? null : k)}>
                {m.label}<svg className="chev" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m3 4.5 3 3 3-3" /></svg>
              </button>
            ))}
          </div>
          <div className="nav-right">
            {s?.token ? <button className="nav-ca" title="Copy contract address" onClick={() => { navigator.clipboard?.writeText(s.token!); setOk(true); setTimeout(() => setOk(false), 1200); }}>{s.ticker} <span>{ok ? "copied" : `${s.token.slice(0, 6)}…${s.token.slice(-4)}`}</span></button> : null}
            <a className="nav-x" href="https://x.com/engramlayer" target="_blank" rel="noreferrer" aria-label="Engram on X"><XLogo /></a>
            <a className="nav-x" href="https://github.com/bigrceo/engram" target="_blank" rel="noreferrer" aria-label="Engram on GitHub"><svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.08-2.7-1.08-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg></a>
            <button type="button" className={`nav-burger ${mob ? "x" : ""}`} aria-label="Menu" onClick={() => setMob((x) => !x)}><i /><i /></button>
          </div>
        </div>
        {Object.entries(MENUS).map(([k, m]) => (
          <div key={k} className={`mega ${menu === k ? "show" : ""}`} aria-hidden={menu !== k}>
            <div className="mega-in">
              <div className="mrows">
                {m.rows.map(([i, t, d, h]) => (
                  <A key={t} to={h} className="mrow" tabIndex={menu === k ? 0 : -1}>
                    <span className="mico"><Icon name={i} /></span>
                    <span><b>{t}</b><small>{d}</small></span>
                  </A>
                ))}
              </div>
              <div className="mcards">
                {m.cards.map(([i, t, d, h]) => (
                  <A key={t} to={h} className="mcard" tabIndex={menu === k ? 0 : -1}>
                    <span className="mimg"><span className="aurora"><i /><i /><i /></span><span><Icon name={i} size={34} sw={1.4} /></span></span>
                    <span className="mtxt"><b>{t}</b><small>{d}</small><i>↗</i></span>
                  </A>
                ))}
              </div>
            </div>
          </div>
        ))}
        <div className={`mlist ${mob ? "show" : ""}`}>
          <div>
            {[...LINKS, ["Wallets", "/wallets"] as [string, string], ["API", "/devs"] as [string, string], ["X", "https://x.com/engramlayer"] as [string, string], ["GitHub", "https://github.com/bigrceo/engram"] as [string, string]].map(([t, h]) => <A key={t + h} to={h}>{t}<span>↗</span></A>)}
          </div>
        </div>
      </div>
    </nav>
  );
}

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => { setPath(location.pathname); if (!/^\/w\//.test(location.pathname)) document.title = "Engram · Memory layer for agents on Elysium"; };
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  useEffect(() => {
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 120);
  }, [path]);
  useReveal(path);
  let page: React.ReactNode;
  const w = /^\/(?:w|a)\/([^/]+)$/.exec(path);
  if (w) page = <Wallet address={decodeURIComponent(w[1]).toLowerCase()} />;
  else if (path === "/wallets" || path === "/agents") page = <Wallets />;
  else if (path === "/devs") page = <Devs />;
  else page = <Home />;
  return (<><EdgePixels /><Header path={path} />{page}<Footer /></>);
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
