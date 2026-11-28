import { StrictMode, useEffect, useRef, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { Home } from "./pages/Home";
import { Notebook } from "./pages/Notebook";
import { Verify } from "./pages/Verify";
import { Devs } from "./pages/Devs";
import { CardPage } from "./pages/CardPage";
import { Install } from "./pages/Install";
import { A, EdgePixels, Footer, Icon, Logo, XLogo, useReveal, useStats, useVault } from "./ui";
const Chat = lazy(() => import("./pages/Chat"));

type Row = [icon: string, title: string, desc: string, href: string];
const MENUS: Record<string, { label: string; rows: Row[]; cards: Row[] }> = {
  product: {
    label: "Product",
    rows: [
      ["book", "My notebook", "Everything your AIs know about you.", "/notebook"],
      ["puzzle", "Chrome extension", "ChatGPT, Claude and Gemini remember you.", "/install"],
      ["chat", "Private chat", "An AI that runs inside your browser.", "/chat"],
      ["code", "For devs", "MCP for Claude Desktop and Cursor, npx, API.", "/devs"],
    ],
    cards: [
      ["card", "Your AI card", "What ChatGPT knows about you, in 30 s.", "/#know"],
      ["gift", "Free stock", "Points become NVIDIA every Monday.", "/#stock"],
    ],
  },
  proof: {
    label: "Proof",
    rows: [
      ["seal", "Verify", "Hourly seals, checked in your browser.", "/verify"],
      ["key", "Your key", "Encrypted on your device. We can't read it.", "/#proof"],
      ["coin", "Payout wallet", "Every NVIDIA payment, on chain.", "/#stock"],
      ["code", "Source code", "github.com/bigrceo/unforget", "https://github.com/bigrceo/unforget"],
    ],
    cards: [
      ["eye", "Read journal", "Every app that read your notebook.", "/notebook"],
      ["bolt", "Agent API", "Pay per call in USDG over x402.", "/devs#api"],
    ],
  },
};
const LINKS: [string, string][] = [["Home", "/"], ["Notebook", "/notebook"], ["Private chat", "/chat"], ["Extension", "/install"]];

function Header({ path }: { path: string }) {
  const v = useVault();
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
            <a className="nav-x" href="https://x.com/unforgetfun" target="_blank" rel="noreferrer" aria-label="Unforget on X"><XLogo /></a>
            <A to="/notebook" className="btn red sm">{v.key ? "My notebook" : "Start free"}</A>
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
            {[...LINKS.slice(1), ...[...MENUS.product.rows.slice(3), ...MENUS.proof.rows].map((r) => [r[1], r[3]] as [string, string])].map(([t, h]) => <A key={t + h} to={h}>{t}<span>↗</span></A>)}
          </div>
        </div>
      </div>
    </nav>
  );
}

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => setPath(location.pathname);
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  useEffect(() => {
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 120);
  }, [path]);
  useReveal(path);
  let page: React.ReactNode;
  const card = /^\/c\/([0-9a-f]{10})$/.exec(path);
  if (card) page = <CardPage id={card[1]} />;
  else if (path === "/notebook") page = <Notebook />;
  else if (path === "/verify") page = <Verify />;
  else if (path === "/devs") page = <Devs />;
  else if (path === "/install") page = <Install />;
  else if (path === "/chat") page = <Suspense fallback={<div className="wrap page"><div className="spin" /></div>}><Chat /></Suspense>;
  else page = <Home />;
  return (<><EdgePixels /><Header path={path} />{page}<Footer /></>);
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
