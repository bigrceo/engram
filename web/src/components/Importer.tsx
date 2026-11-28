import { useEffect, useRef, useState } from "react";
import { readExport, fromPaste, SAMPLE, ASK_PROMPT, type Report } from "../lib/analyze";
import { drawOg, drawTall, toPng } from "../lib/card";
import { addMany, createKey, live } from "../lib/vault";
import { go, useVault } from "../ui";

export function Importer() {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState("");
  const [copied, setCopied] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const out = useRef<HTMLDivElement>(null);

  async function done(r: Report) {
    setReport(r); setBusy(null); setError(null);
    setTimeout(() => out.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }
  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null); setBusy("Opening your export…");
    try { done(await readExport(f, setBusy)); } catch (e) { setBusy(null); setError((e as Error).message); }
  }
  function onPaste() {
    setError(null);
    try { done(fromPaste(paste)); } catch (e) { setError((e as Error).message); }
  }

  return (
    <div>
      <div className="imp panel">
        <div>
          <h3 className="display" style={{ marginBottom: 18 }}>Drop your export</h3>
          <label
            className={"drop" + (over ? " over" : "")}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files[0]); }}
          >
            <input ref={file} type="file" accept=".zip,.json,application/zip,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            {busy ? <><div className="spin" /><strong>{busy}</strong></> : <>
              <svg width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="var(--thread)" strokeWidth="2.2" strokeLinecap="round"><path d="M22 8v20M14 20l8 8 8-8M9 34h26" /></svg>
              <strong>Drop the .zip here</strong>
              <span className="muted small">or click to choose it. ChatGPT or Claude export.</span>
            </>}
          </label>
          <ol className="steps">
            <li>In ChatGPT: Settings, Data controls, Export data. (Claude: Settings, Privacy, Export.)</li>
            <li>The link arrives by email in a few minutes. Download the zip.</li>
            <li>Drop it here. It's read in your browser and never uploaded.</li>
          </ol>
        </div>
        <div className="or">
          <h3 className="display" style={{ marginBottom: 6 }}>Or the 20-second version</h3>
          <p className="muted" style={{ margin: 0 }}>Ask ChatGPT what it knows about you, then paste its answer.</p>
          <div className="prompt">
            {ASK_PROMPT}
            <div style={{ marginTop: 10 }}>
              <button className="link" onClick={() => { navigator.clipboard.writeText(ASK_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 1600); }}>{copied ? "Copied" : "Copy the question"}</button>
              <a className="link" style={{ marginLeft: 18 }} href={`https://chatgpt.com/?q=${encodeURIComponent(ASK_PROMPT)}`} target="_blank" rel="noreferrer">Ask ChatGPT now</a>
            </div>
          </div>
          <textarea className="paste" placeholder="Paste ChatGPT's answer here…" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn" disabled={paste.trim().length < 20} onClick={onPaste}>Make my card</button>
            <button className="link" onClick={() => done(SAMPLE)}>See an example</button>
          </div>
        </div>
      </div>
      {error ? <p className="err">{error}</p> : null}
      <div ref={out}>{report ? <Result r={report} /> : null}</div>
    </div>
  );
}

function Result({ r }: { r: Report }) {
  const v = useVault();
  const [img, setImg] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const [kept, setKept] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const isSample = r === SAMPLE;

  useEffect(() => { setImg(null); setShare(null); setKept(null); drawOg(r).then((c) => setImg(toPng(c))); }, [r]);

  async function shareX() {
    setBusy(true); setErr(null);
    try {
      let url = share;
      if (!url) {
        const og = await drawOg(r);
        const res = await fetch("/api/card", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ png: toPng(og), title: r.title, sub: r.line }) });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || "Could not make the link");
        url = location.origin + j.url;
        setShare(url);
      }
      const text = `ChatGPT thinks I'm "${r.title}". ${r.quirk[0].toUpperCase() + r.quirk.slice(1)}.\n\nWhat does yours know about you?`;
      window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, "_blank");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function download() {
    const c = await drawTall(r);
    const a = document.createElement("a");
    a.href = toPng(c); a.download = "what-my-ai-knows.png"; a.click();
  }
  async function keep() {
    setBusy(true); setErr(null);
    try {
      const n = addMany(r.facts.map((text) => ({ text, src: r.source === "Claude" ? "claude" : r.source === "ChatGPT" ? "chatgpt" : "paste" })));
      setKept(n);
      if (!v.key) await createKey();
      go("/notebook");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="result">
      <div>
        {img ? <img className="card" src={img} alt={`${r.title}: ${r.line}`} /> : <div className="spin" />}
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={shareX} disabled={busy}>Share on X</button>
          <button className="btn ghost" onClick={download}>Download image</button>
        </div>
        {err ? <p className="err">{err}</p> : null}
      </div>
      <div>
        <p className="kicker">{isSample ? "An example" : `What ${r.source === "Your AI" ? "your AI" : r.source} learned about you`}</p>
        <h3 className="display">{r.facts.length ? `${r.facts.length} things about you, ready to keep.` : "Your card is ready."}</h3>
        {r.facts.length ? (
          <ul className="facts">{r.facts.slice(0, 6).map((f) => <li key={f}>{f}</li>)}</ul>
        ) : <p className="muted">We didn't find personal facts in this export, only topics. Your notebook fills up as you chat.</p>}
        {isSample ? <p className="muted">This is a made-up person. Drop your own export or paste your AI's answer to get yours.</p> : (
          <>
            <button className="btn red" onClick={keep} disabled={busy || !r.facts.length}>{v.key ? `Add them to my notebook` : `Keep them in my notebook`}</button>
            <p className="muted small" style={{ marginTop: 12 }}>{v.key ? `${live().length} memories already in your notebook.` : "Creates your notebook and your key. Free. Points start now."}{kept != null ? ` Added ${kept}.` : ""}</p>
          </>
        )}
      </div>
    </div>
  );
}
