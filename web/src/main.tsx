import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
// On the custom domain (static hosting) the API stays on the Worker: send /api and /badge there.
const API_ORIGIN = /workers\.dev$|localhost|127\.0\.0\.1/.test(location.hostname) ? "" : "https://engram.qubit-web.workers.dev";
if (API_ORIGIN) {
  const f = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => (typeof input === "string" && /^\/(api|badge)\//.test(input) ? f(API_ORIGIN + input, init) : f(input, init))) as typeof fetch;
  (window as unknown as { __api: string }).__api = API_ORIGIN;
}
import { Home } from "./pages/Home";
import { Verify } from "./pages/Verify";
import { Devs } from "./pages/Devs";
import { Agents } from "./pages/Agents";
import { Agent } from "./pages/Agent";
import { Rate } from "./pages/Rate";
import { A, EdgePixels, Footer, Icon, Logo, XLogo, useReveal, useStats } from "./ui";

type Row = [icon: string, title: string, desc: string, href: string];
const MENUS: Record<string, { label: string; rows: Row[]; cards: Row[] }> = {
  product: {
    label: "Product",
    rows: [
      ["eye", "Look up an agent", "Its score, payments, reviews and warning signs.", "/agents"],
      ["chart", "Live payments", "Agents paying agents, right now.", "/#live"],
      ["seal", "Rate an agent you paid", "Your payment is your proof, on chain.", "/rate"],
      ["bolt", "MCP for your agent", "Claude, Cursor, any MCP app. One line.", "/devs"],
    ],
    cards: [
      ["seal", "Highest scores", "The Engram Score of every agent, ranked.", "/agents?sort=score"],
      ["coin", "Most paid this week", "Where the USDG goes.", "/agents?sort=week"],
    ],
  },
};
const LINKS: [string, string][] = [["Agents", "/agents"], ["Live", "/#live"], ["Rate an agent", "/rate"], ["For your agent", "/devs"]];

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
            <A to="/agents" className="btn red sm">Look up an agent</A>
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
            {[...LINKS, ...MENUS.product.cards.map((r) => [r[1], r[3]] as [string, string]), ["Verify", "/verify"] as [string, string]].map(([t, h]) => <A key={t + h} to={h}>{t}<span>↗</span></A>)}
          </div>
        </div>
      </div>
    </nav>
  );
}

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => { setPath(location.pathname); if (!/^\/a\//.test(location.pathname)) document.title = "Engram · The memory layer for AI agents"; };
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  useEffect(() => {
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 120);
  }, [path]);
  useReveal(path);
  let page: React.ReactNode;
  const ag = /^\/a\/([^/]+)$/.exec(path);
  if (ag) page = <Agent id={decodeURIComponent(ag[1])} />;
  else if (path === "/agents") page = <Agents />;
  else if (path === "/rate") page = <Rate />;
  else if (path === "/verify") page = <Verify />;
  else if (path === "/devs") page = <Devs />;
  else page = <Home />;
  return (<><EdgePixels /><Header path={path} />{page}<Footer /></>);
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
