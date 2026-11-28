import { useEffect, useRef, useState } from "react";
import type { MLCEngineInterface } from "@mlc-ai/web-llm";
import { relevant, contextBlock } from "../../../core/core.js";
import { addMany, live } from "../lib/vault";
import { extractFacts } from "../../../core/core.js";
import { A, useVault } from "../ui";

const MODELS = [
  { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", name: "Quick", size: "about 350 MB" },
  { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", name: "Smarter", size: "about 900 MB" },
];
type Msg = { role: "user" | "assistant"; content: string };
let engine: { id: string; p: Promise<MLCEngineInterface> } | null = null;

export default function Chat() {
  const v = useVault();
  const [model, setModel] = useState(MODELS[0].id);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [load, setLoad] = useState<{ p: number; text: string } | null>(null);
  const [gpu, setGpu] = useState<boolean | null>(null);
  const [used, setUsed] = useState<string[]>([]);
  const [useMem, setUseMem] = useState(true);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => setGpu("gpu" in navigator), []);
  useEffect(() => { log.current?.scrollTo(0, 1e9); }, [msgs]);

  async function eng() {
    if (!engine || engine.id !== model) {
      const id = model;
      engine = { id, p: import("@mlc-ai/web-llm").then(({ CreateMLCEngine }) => CreateMLCEngine(id, { initProgressCallback: (r) => setLoad({ p: r.progress, text: r.progress < 1 ? "Downloading the AI into this browser (once)…" : "Ready" }) })) };
      engine.p.catch(() => { engine = null; });
    }
    const e = await engine.p;
    setLoad(null);
    return e;
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput(""); setBusy(true);
    const mems = useMem ? relevant(live(), text, 6) : [];
    setUsed(mems.map((m: { text: string }) => m.text));
    const system = "You are a private assistant running entirely inside the user's browser. Nothing is logged or sent anywhere. Be warm, direct and brief." + (mems.length ? "\n\n" + contextBlock(mems) : "");
    const history = [...msgs, { role: "user" as const, content: text }];
    setMsgs([...history, { role: "assistant", content: "" }]);
    try {
      const e = await eng();
      const stream = await e.chat.completions.create({ stream: true, temperature: 0.6, max_tokens: 400, messages: [{ role: "system", content: system }, ...history.slice(-8)] });
      let out = "";
      for await (const ch of stream) {
        out += ch.choices[0]?.delta?.content || "";
        setMsgs([...history, { role: "assistant", content: out }]);
      }
      const facts = extractFacts(text);
      if (facts.length && v.key) addMany(facts.map((f: string) => ({ text: f, src: "chat" })));
    } catch (err) {
      setMsgs([...history, { role: "assistant", content: "This browser couldn't start the AI: " + (err as Error).message + ". Private chat needs a recent Chrome, Edge or Arc with WebGPU." }]);
    } finally { setBusy(false); }
  }

  return (
    <main className="wrap page">
      <p className="kicker">Private chat</p>
      <h1 className="display">Ask anything. <em>Nobody's listening.</em></h1>
      <p className="lead" style={{ marginBottom: 32 }}>This AI runs on your own computer, inside this tab. No account, no server, nothing saved. {v.key ? `It knows your notebook (${live().length} memories), and only the relevant lines go into its prompt.` : <>Start <A to="/notebook" className="link">a notebook</A> and it will know you too.</>}</p>
      <div className="grid-nb">
        <div className="chatbox panel">
          <div className="chatlog" ref={log}>
            {!msgs.length ? <p className="muted">Try “what should I cook tonight?” or “help me answer my boss”.</p> : null}
            {msgs.map((m, i) => <div key={i} className={m.role === "user" ? "u" : "a"}>{m.content || (busy && i === msgs.length - 1 ? (load ? "" : "…") : "")}</div>)}
            {load ? <div><p className="small muted" style={{ margin: 0 }}>{load.text} {Math.round(load.p * 100)}%</p><div className="bar-p"><i style={{ width: `${load.p * 100}%` }} /></div></div> : null}
          </div>
          <div className="chatin">
            <input value={input} placeholder={gpu === false ? "This browser has no WebGPU. Try Chrome." : "Message, privately"} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} disabled={gpu === false} />
            <button className="btn" onClick={send} disabled={busy || !input.trim()}>{busy ? <span className="spin" /> : "Send"}</button>
          </div>
        </div>
        <aside className="panel">
          <h3 className="display" style={{ marginBottom: 10 }}>Brain size</h3>
          {MODELS.map((m) => (
            <label className="toggle" key={m.id}>
              <span>{m.name} <span className="muted small">· {m.size}, downloaded once</span></span>
              <input type="radio" name="m" checked={model === m.id} onChange={() => setModel(m.id)} />
            </label>
          ))}
          <label className="toggle"><span>Use my notebook</span><input type="checkbox" checked={useMem} onChange={(e) => setUseMem(e.target.checked)} /></label>
          <p className="small muted" style={{ marginTop: 16, marginBottom: 6 }}>What it was told about you for the last message:</p>
          {used.length ? <ul className="facts" style={{ margin: 0 }}>{used.map((u) => <li key={u} style={{ fontSize: 16 }}>{u}</li>)}</ul> : <p className="small muted">Nothing yet.</p>}
        </aside>
      </div>
    </main>
  );
}
