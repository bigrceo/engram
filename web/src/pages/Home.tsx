import { useEffect, useRef, useState } from "react";
import { A, Icon, Knot, NeuralCore, useStats } from "../ui";
import { Importer } from "../components/Importer";
import { Stock } from "../components/Stock";
import { pulse, nextPayout, fmtIn, type Pulse } from "../lib/chain";

const SCENES = [
  { app: "ChatGPT", color: "#10a37f", mark: "G", mem: 1, ask: "what should I cook tonight?", reply: ["Since ", "Léa is vegetarian", ", try a mushroom risotto. 25 minutes, one pan."] },
  { app: "Claude", color: "#d97757", mark: "C", mem: 2, ask: "help me plan my week", reply: ["Keep ", "Saturday morning free for your 10k", ". I put the deep work on Tuesday and Thursday."] },
  { app: "Gemini", color: "#4f7cf3", mark: "✦", mem: 3, ask: "reply to my landlord about the heater", reply: ["Short, ", "the way you like your emails", ": “Hi Marc, the heater is out again. Can someone come Thursday?”"] },
];
const NOTES = ["I'm a nurse, I work nights twice a week", "My girlfriend Léa is vegetarian", "I run 10k every Saturday morning", "I hate long emails", "Saving for an apartment in Lyon"];

function Demo() {
  const [i, setI] = useState(0);
  const [tied, setTied] = useState(false);
  const [typed, setTyped] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState("");
  const sc = SCENES[i];
  const full = sc.reply.join("");
  useEffect(() => {
    setTied(false); setTyped(0);
    const a = setTimeout(() => setTied(true), 500);
    let n = 0;
    const b = setInterval(() => { n += 2; setTyped(n); if (n >= full.length) clearInterval(b); }, 22);
    const c = setTimeout(() => setI((x) => (x + 1) % SCENES.length), 5200);
    return () => { clearTimeout(a); clearInterval(b); clearTimeout(c); };
  }, [i, full.length]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const li = el.querySelectorAll(".pad li")[sc.mem] as HTMLElement | undefined;
    const mk = el.querySelector(".bubble-a") as HTMLElement | null;
    if (!li || !mk) return;
    const r0 = el.getBoundingClientRect(), r1 = li.getBoundingClientRect(), r2 = mk.getBoundingClientRect();
    const x1 = r1.left - r0.left + 10 + Math.min(r1.width - 40, (li.textContent?.length || 20) * 8.2), y1 = r1.top - r0.top + r1.height / 2;
    const mark = mk.querySelector("mark") as HTMLElement | null;
    const r3 = mark && mark.getBoundingClientRect().width > 4 ? mark.getBoundingClientRect() : r2;
    const x2 = r3.left - r0.left + 8, y2 = r3.top - r0.top + r3.height + 2;
    setPath(`M${x1},${y1} C${x1 + 90},${y1} ${x2 - 120},${y2 + 60} ${x2},${y2}`);
  }, [i, tied, typed > 12]);
  // what's typed so far, with the remembered part highlighted
  let left = typed;
  return (
    <div className="demo panel rise beam" style={{ animationDelay: "320ms" }} ref={box} aria-label="Your notebook feeding ChatGPT, Claude and Gemini">
      <div className="pad">
        <h4><span>Your notebook</span><span>locked with your key</span></h4>
        <ol>{NOTES.map((n, k) => <li key={n} className={tied && k === sc.mem ? "hot" : ""}>{n}</li>)}</ol>
      </div>
      <div className="chat">
        <div className="app"><i style={{ background: sc.color }}>{sc.mark}</i>{sc.app}<span>new chat · {i + 1}/3</span></div>
        <div className="bubble-u">{sc.ask}</div>
        <div className="bubble-a">
          {sc.reply.map((part, k) => {
            const s = part.slice(0, Math.max(0, left));
            left -= part.length;
            return k === 1 ? <mark key={k}>{s}</mark> : <span key={k}>{s}</span>;
          })}
        </div>
      </div>
      <svg className="tie"><path d={path} className={tied ? "on" : ""} /></svg>
    </div>
  );
}

function Strip() {
  const s = useStats();
  const [p, setP] = useState<Pulse | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!s) return;
    let on = true;
    const go = () => pulse(s.operator).then((x) => on && setP(x)).catch(() => {});
    go();
    const t = setInterval(go, 4000);
    return () => { on = false; clearInterval(t); };
  }, [s?.operator]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="strip">
      <div className="wrap num">
        <span className="liveword"><span className="pulse" />Live</span>
        <span>Robinhood Chain block <b>{p ? p.block.toLocaleString("en-US") : "…"}</b></span>
        <span>NVDA <b>{p ? "$" + p.nvdaUsd.toFixed(2) : "…"}</b></span>
        <span><b>{s ? s.savedToday.toLocaleString("en-US") : "…"}</b> memories saved today</span>
        <span><b>{s ? s.readsToday.toLocaleString("en-US") : "…"}</b> remembered by an AI today</span>
        <span>Next stock drop in <b>{fmtIn(nextPayout(now) - now)}</b></span>
      </div>
    </div>
  );
}

export function Home() {
  const s = useStats();
  return (
    <main>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="kicker rise"><Knot className="kn" draw />Your notebook for every AI</p>
            <h1 className="display rise" style={{ animationDelay: "80ms" }}>Your AI finally remembers you. <em>And pays you in stock.</em></h1>
            <p className="lead rise" style={{ animationDelay: "160ms" }}>ChatGPT forgets who you are every chat. Engram remembers, for every AI you use.</p>
            <div className="cta rise" style={{ animationDelay: "240ms" }}>
              <a className="btn red" href="#know" onClick={(e) => { e.preventDefault(); document.getElementById("know")?.scrollIntoView({ behavior: "smooth" }); }}>See what ChatGPT knows about you →</a>
              <A to="/install" className="btn">Add to Chrome</A>
            </div>
            <p className="cta-note rise" style={{ animationDelay: "280ms" }}>Free · no sign-up · locked with your key · free NVIDIA every Monday</p>
          </div>
          <div className="core rise" style={{ animationDelay: "200ms" }} aria-hidden><NeuralCore /></div>
        </div>
        <div className="wrap">
          <Demo />
        </div>
        <Strip />
      </section>

      <section className="s" id="know">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Thirty seconds, no account</p>
              <h2 className="display">What does ChatGPT know <em>about you?</em></h2>
            </div>
            <p className="lead">Drop your ChatGPT or Claude export, or paste what it says about you. We read it inside your browser and give you your card: your themes, your hours, your quirk. Then keep it all in your notebook.</p>
          </div>
          <Importer />
        </div>
      </section>

      <section className="s" id="stock">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Every Monday, midnight in New York</p>
              <h2 className="display">Free stock <em>for using it.</em></h2>
            </div>
            <p className="lead">Remember the free stock you got for signing up somewhere? Here it's every week. Use Engram, earn points, and every Monday they become tokenized NVIDIA in your wallet on Robinhood Chain. Every payment is public.</p>
          </div>
          <Stock />
        </div>
      </section>

      <section className="s" id="where">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Nothing new to learn</p>
              <h2 className="display">Works where you <em>already chat.</em></h2>
            </div>
            <p className="lead">Install the Chrome extension and keep using ChatGPT, Claude and Gemini the way you do. When you start a chat, Engram slips in what it needs to know. When you tell it something new, it goes in your notebook.</p>
          </div>
          <div className="where">
            <div><span className="ic" style={{ background: "#10a37f" }}>G</span><b>ChatGPT</b></div>
            <div><span className="ic" style={{ background: "#d97757" }}>C</span><b>Claude</b></div>
            <div><span className="ic" style={{ background: "#4f7cf3" }}>✦</span><b>Gemini</b></div>
            <span className="via">with the extension</span>
            <span className="sep" />
            <div><span className="ic" style={{ background: "#3a2f2a" }}>C</span><b>Claude Desktop</b></div>
            <div><span className="ic" style={{ background: "#2a2420" }}>⌘</span><b>Cursor</b></div>
            <span className="via">one line of settings</span>
          </div>
          <div className="composer panel">
            <pre><span className="inj">[About me, from my Engram notebook]{"\n"}- I'm a nurse, I work nights twice a week{"\n"}- I run 10k every Saturday morning{"\n\n"}</span>build me a meal plan for next week</pre>
            <div className="bar"><span>What the extension adds to your first message. You see it, you can delete it.</span><A to="/install" className="link">Get the extension</A></div>
          </div>
        </div>
      </section>

      <section className="s">
        <div className="wrap">
          <div className="private panel acc">
            <div className="private-core" aria-hidden><NeuralCore agents={false} density={0.6} /></div>
            <div style={{ position: "relative" }}>
              <p className="kicker">Private chat</p>
              <h2 className="display">Ask anything. <em>Nobody's listening.</em></h2>
            </div>
            <div style={{ position: "relative" }}>
              <p className="lead" style={{ marginBottom: 28 }}>The AI runs inside this browser tab, on your own computer. No account, no server, nothing saved anywhere. It already knows your notebook, so you skip the backstory.</p>
              <A to="/chat" className="btn red">Open private chat →</A>
            </div>
          </div>
        </div>
      </section>

      <section className="s" id="proof">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">Yours, and you can check</p>
              <h2 className="display">Your notebook <em>stays yours.</em></h2>
            </div>
            <p className="lead">{s ? `${s.people.toLocaleString("en-US")} notebooks, ${s.memories.toLocaleString("en-US")} memories, ${s.seals.length ? `sealed ${s.seals.length >= 12 ? "every hour" : s.seals.length + " times"}` : "sealed hourly"}.` : " "} We hold scrambled text we can't read. You hold the key.</p>
          </div>
          <div className="proofs">
            <div>
              <span className="mico"><Icon name="key" /></span>
              <h3 className="display">Locked with your key</h3>
              <p>Your key is made on your device and never sent to us. Everything is encrypted before it leaves (AES-256). Lose the key and even we can't open it, so save it.</p>
            </div>
            <div>
              <span className="mico"><Icon name="eye" /></span>
              <h3 className="display">You see every read</h3>
              <p>Each time ChatGPT, Claude, Cursor or anything else reads your notebook, it shows up in your journal. Pause any app with one switch.</p>
            </div>
            <div>
              <span className="mico"><Icon name="seal" /></span>
              <h3 className="display">Sealed every hour</h3>
              <p>Every hour, a fingerprint of all new writes (a Merkle root) is written on Robinhood Chain. Nobody can quietly change your notebook, us included. <A to="/verify" className="link">Check it yourself</A></p>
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
              <p className="lead" style={{ color: "var(--ink)" }}>The trace a memory leaves in your brain. Neuroscientists use the word for the physical mark of something you remember.</p>
              <p className="lead" style={{ marginTop: 18 }}>Your AIs have no engram of you, so every chat starts from zero. Engram is that trace: one notebook of you, kept for every AI, locked with your key.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="s">
        <div className="wrap">
          <div className="head">
            <div>
              <p className="kicker">For devs and agents</p>
              <h2 className="display">One memory, <em>every tool.</em></h2>
            </div>
            <p className="lead">An MCP server for Claude Desktop and Cursor, a zero-dependency CLI, and a pay-per-call API for agents in USDG over x402. Open source.</p>
          </div>
          <div className="row" style={{ alignItems: "stretch" }}>
            <div className="code" style={{ flex: 1, margin: 0, minWidth: 0 }}>npx -y github:bigrceo/engram mcp</div>
            <A to="/devs" className="btn">MCP, CLI and the agent API →</A>
          </div>
        </div>
      </section>
    </main>
  );
}
