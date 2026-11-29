import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { subscribe, snapshot } from "./lib/vault";

export type Stats = {
  now: number; operator: string | null; token: string | null; ticker: string; buy: string | null;
  people: number; memories: number; savedToday: number; readsToday: number; readCallsToday: number; apps: { app: string; n: number }[];
  week: { id: string; start: number; end: number; points: number; earners: number };
  seals: { id: number; root: string; count: number; created_at: number; tx: string | null; block: number | null }[];
  recent: { at: number; who: string }[]; payouts: { week: string; n: number; tx: string }[];
};

// One shared poller for the whole page: every component reads the same snapshot, refreshed every 15 s while visible.
let statsCache: Stats | null = null;
const statsSubs = new Set<(s: Stats) => void>();
let statsTimer: ReturnType<typeof setInterval> | null = null;
const pollStats = () => { if (document.hidden) return; fetch("/api/stats").then((r) => r.json()).then((j) => { if (j && !j.error) { statsCache = j; statsSubs.forEach((f) => f(j)); } }).catch(() => {}); };
export function useStats(_every?: number) {
  const [s, set] = useState<Stats | null>(statsCache);
  useEffect(() => {
    statsSubs.add(set);
    if (!statsTimer) { pollStats(); statsTimer = setInterval(pollStats, 15_000); document.addEventListener("visibilitychange", () => !document.hidden && pollStats()); }
    else if (statsCache) set(statsCache);
    return () => { statsSubs.delete(set); };
  }, []);
  return s;
}
export const useVault = () => useSyncExternalStore(subscribe, snapshot);

export function go(to: string) {
  const [path, hash] = to.split("#");
  if (path === location.pathname || (path === "" && hash)) {
    if (hash) document.getElementById(hash)?.scrollIntoView({ behavior: "smooth" });
    history.pushState(null, "", to);
    return;
  }
  history.pushState(null, "", to);
  dispatchEvent(new PopStateEvent("popstate"));
  if (!hash) window.scrollTo({ top: 0 });
}
export function A({ to, children, className, onMouseEnter, tabIndex }: { to: string; children: React.ReactNode; className?: string; onMouseEnter?: () => void; tabIndex?: number }) {
  const ext = /^https?:/.test(to);
  return <a href={to} className={className} onMouseEnter={onMouseEnter} tabIndex={tabIndex} target={ext ? "_blank" : undefined} rel={ext ? "noreferrer" : undefined}
    onClick={(e) => { if (ext || e.metaKey || e.ctrlKey || to.endsWith(".zip") || to.endsWith(".txt")) return; e.preventDefault(); go(to); }}>{children}</a>;
}

/** The mark, in pixels: a thread that crosses itself into a loop. The string you tie so you don't forget. */
export const KNOT = ["......###......", ".....#...#.....", ".....#...#.....", "......#.#......", "#......#......#", ".##...#.#...##.", "...###...###..."];
export function Knot({ className, draw = false }: { className?: string; draw?: boolean }) {
  const cells: [number, number, number][] = [];
  KNOT.forEach((r, y) => [...r].forEach((ch, x) => ch === "#" && cells.push([x, y, cells.length])));
  return (
    <svg viewBox="0 0 15 7" aria-hidden className={"knot-px " + (className || "")} shapeRendering="crispEdges">
      {cells.map(([x, y, i]) => <rect key={i} x={x + 0.06} y={y + 0.06} width={0.88} height={0.88} fill="var(--acc)" style={draw ? { animation: `px-in .5s ${(0.25 + i * 0.03).toFixed(2)}s both` } : undefined} />)}
    </svg>
  );
}
export const Logo = () => <span className="brand"><Knot /><span>engram<span className="dot">.</span></span></span>;

const P: Record<string, React.ReactNode> = {
  book: <><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></>,
  chat: <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 10h8M8 13h5" /></>,
  puzzle: <path d="M9 4h4v3a2 2 0 1 0 4 0V4h3v6h-3a2 2 0 1 0 0 4h3v6h-6v-3a2 2 0 1 0-4 0v3H4v-6h3a2 2 0 1 0 0-4H4V4z" />,
  term: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="m7 9 3 3-3 3M12 15h5" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M16 7l3 3M14 9l2 2" /></>,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  seal: <><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  coin: <><circle cx="12" cy="12" r="9" /><path d="M9 9.5c0-1.4 1.3-2 3-2s3 .7 3 2-1.3 1.8-3 2.3-3 1-3 2.4 1.3 2.3 3 2.3 3-.8 3-2M12 5.5v13" /></>,
  chart: <path d="M4 19h16M6 16l4-5 3 3 5-7" />,
  card: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 10h6M7 14h10" /></>,
  bolt: <path d="M13 3 5 14h6l-1 7 8-11h-6z" />,
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" />,
  gift: <><rect x="3" y="8" width="18" height="5" rx="1" /><path d="M5 13v8h14v-8M12 8v13M12 8C10 4 6 4 6 6.5S10 8 12 8zm0 0c2-4 6-4 6-1.5S14 8 12 8z" /></>,
};
export const Icon = ({ name, size = 18, sw = 1.6 }: { name: string; size?: number; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{P[name]}</svg>
);
export const XLogo = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M18.9 2H22l-7.6 8.7L23 22h-6.8l-5.3-6.9L4.8 22H1.7l8.1-9.3L1 2h7l4.8 6.3zm-1.2 18h1.7L6.4 3.9H4.6z" /></svg>
);

/** Sections rise in as they scroll into view. */
export function useReveal(dep: unknown) {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && (x.target.classList.add("in"), io.unobserve(x.target))), { rootMargin: "0px 0px -8% 0px" });
    const t = setTimeout(() => document.querySelectorAll("main section.s, main .reveal-me").forEach((s) => { s.classList.add("reveal"); io.observe(s); }), 50);
    return () => { io.disconnect(); clearTimeout(t); };
  }, [dep]);
}

/**
 * The memory core: a sphere of pixels (the economy's memory) that slowly turns. Neurons fire as payments and reviews
 * land; every second or so a memory travels out to one of the agents named around it. Canvas, pauses off screen.
 */
const MEMS = ["paid 0.25 USDG", "review 92/100", "paid 1.00 USDG", "new agent", "paid 0.01 USDG", "review 40/100", "paid by 12 agents", "x402 call", "registered", "paid 3.20 USDG"];
const AGENTS = [{ name: "Agent #221", c: "#ff7657", ax: -0.92, ay: -0.62 }, { name: "Agent #1", c: "#f6f1ec", ax: 0.95, ay: -0.18 }, { name: "Agent #6577", c: "#ffb199", ax: -0.78, ay: 0.72 }, { name: "Agent #26327", c: "#cfc6bd", ax: 0.7, ay: 0.8 }];
export function NeuralCore({ agents = true, density = 1, tags, words }: { agents?: boolean; density?: number; tags?: { name: string; c?: string }[]; words?: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<{ tags: { name: string; c?: string }[]; words: string[] }>({ tags: [], words: [] });
  live.current = { tags: tags || [], words: words || [] };
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const N = Math.round(1100 * density);
    const P = Array.from({ length: N }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), th = i * 2.399963; return [Math.cos(th) * r, y, Math.sin(th) * r]; });
    const nb: number[][] = P.map((p, i) => P.map((q, j) => [j, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]] as [number, number]).filter(([j]) => j !== i).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([j]) => j));
    const heat = new Float32Array(N);
    type E = { a: number; b: number; t: number; hop: number };
    let edges: E[] = [];
    type Out = { from: number; ag: number; t: number; word: string };
    let outs: Out[] = [];
    const labels: { i: number; word: string; t: number }[] = [];
    let w = 0, h = 0, dpr = 1, raf = 0, visible = true, last = 0, lastFire = 0, lastOut = 0;
    const size = () => { dpr = Math.min(2, devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; c.width = w * dpr; c.height = h * dpr; };
    const fire = (i: number, hop = 0) => { heat[i] = 1; if (hop < 6) for (const j of nb[i]) if (Math.random() < 0.66 - hop * 0.07) edges.push({ a: i, b: j, t: 0, hop }); };
    const frame = (ms: number) => {
      const t = ms / 1000, dt = Math.min(0.05, t - last); last = t;
      const WD = live.current.words.length ? live.current.words : MEMS;
      const AG = live.current.tags.length ? live.current.tags.slice(0, 4).map((g, k) => ({ ...AGENTS[k], name: g.name.slice(0, 22), c: g.c || ["#ff7657", "#f6f1ec", "#ffb199", "#cfc6bd"][k] })) : AGENTS;
      const R = Math.min(w * 0.36, h * 0.4), cx = w / 2, cy = h / 2;
      const ay = t * 0.13, ax = 0.38;
      const sy = Math.sin(ay), cyy = Math.cos(ay), sx = Math.sin(ax), cxx = Math.cos(ax);
      const S = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const [x, y, z] = P[i];
        const x1 = x * cyy + z * sy, z1 = -x * sy + z * cyy;
        const y2 = y * cxx - z1 * sx, z2 = y * sx + z1 * cxx;
        S[i * 3] = cx + x1 * R; S[i * 3 + 1] = cy + y2 * R; S[i * 3 + 2] = (z2 + 1) / 2;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (t - lastFire > 0.11) { lastFire = t; const i = (Math.random() * N) | 0; if (S[i * 3 + 2] > 0.45) { fire(i); if (Math.random() < 0.25) labels.push({ i, word: WD[(Math.random() * WD.length) | 0], t: 0 }); } }
      // the mesh: faint synapses between neighbours on the visible side
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let i = 0; i < N; i += 1) {
        if (S[i * 3 + 2] < 0.55) continue;
        for (let k = 0; k < 2; k++) { const j = nb[i][k]; if (j < i) continue; ctx.moveTo(S[i * 3], S[i * 3 + 1]); ctx.lineTo(S[j * 3], S[j * 3 + 1]); }
      }
      ctx.strokeStyle = "rgba(246,241,236,0.045)";
      ctx.stroke();
      // synapses firing
      ctx.lineWidth = 1.2;
      edges = edges.filter((e) => {
        e.t += dt * 3.2;
        const ax_ = S[e.a * 3], ay_ = S[e.a * 3 + 1], bx = S[e.b * 3], by = S[e.b * 3 + 1];
        const k = Math.min(1, e.t), d = (S[e.a * 3 + 2] + S[e.b * 3 + 2]) / 2;
        ctx.strokeStyle = `rgba(255,118,87,${(0.8 * d * (1 - e.hop / 7)).toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(ax_, ay_); ctx.lineTo(ax_ + (bx - ax_) * k, ay_ + (by - ay_) * k); ctx.stroke();
        if (e.t >= 1) { fire(e.b, e.hop + 1); return false; }
        return true;
      }).slice(-400);
      // pixels, snapped to a 3px grid
      for (let i = 0; i < N; i++) {
        const d = S[i * 3 + 2], hh = heat[i];
        const px = Math.round(S[i * 3] / 3) * 3, py = Math.round(S[i * 3 + 1] / 3) * 3;
        const sz = d < 0.35 ? 1.5 : d < 0.7 ? 2.5 : 3.5;
        if (hh > 0.02) { ctx.fillStyle = `rgba(255,${(150 - 40 * hh) | 0},${(120 - 40 * hh) | 0},${(0.35 + 0.65 * hh * d).toFixed(3)})`; const z = sz + 2 * hh; ctx.fillRect(px - z / 2, py - z / 2, z, z); heat[i] *= 0.94; }
        else { ctx.fillStyle = `rgba(246,241,236,${(0.06 + 0.5 * d * d).toFixed(3)})`; ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz); }
      }
      // remembered words
      ctx.font = '500 12px "Geist", sans-serif';
      for (let k = labels.length - 1; k >= 0; k--) {
        const L = labels[k]; L.t += dt;
        if (L.t > 2.4) { labels.splice(k, 1); continue; }
        const a = Math.min(1, L.t * 3, (2.4 - L.t) * 2) * S[L.i * 3 + 2];
        const x = S[L.i * 3] + 10, y = S[L.i * 3 + 1] - 8;
        ctx.fillStyle = `rgba(255,118,87,${a.toFixed(3)})`; ctx.fillRect(x - 8, y - 4, 4, 4);
        ctx.fillStyle = `rgba(246,241,236,${(a * 0.9).toFixed(3)})`; ctx.fillText(L.word, x, y);
      }
      // agents: a recalled memory leaves the core and lands in one of your AIs
      if (agents) {
        if (t - lastOut > 1.3) { lastOut = t; let i = (Math.random() * N) | 0; for (let n = 0; n < 20 && S[i * 3 + 2] < 0.6; n++) i = (Math.random() * N) | 0; fire(i); outs.push({ from: i, ag: (Math.random() * AG.length) | 0, t: 0, word: WD[(Math.random() * WD.length) | 0] }); }
        ctx.font = '600 13px "Geist", sans-serif';
        const pos = AG.map((g) => { const x = cx + g.ax * Math.min(w * 0.46, R * 1.45), y = cy + g.ay * R * 1.12; return [Math.max(14, Math.min(w - ctx.measureText(g.name).width - 26, x)), Math.max(18, Math.min(h - 18, y))]; });
        outs = outs.filter((o) => {
          o.t += dt * 0.7;
          const [tx, ty] = pos[o.ag], fx = S[o.from * 3], fy = S[o.from * 3 + 1];
          const k = Math.min(1, o.t), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          for (let s = 0; s <= 1; s += 0.04) { if (s > e) break; const x = fx + (tx - fx) * s, y = fy + (ty - fy) * s; ctx.fillStyle = `rgba(255,118,87,${(0.12 + 0.4 * s * (1 - Math.max(0, o.t - 1))).toFixed(3)})`; ctx.fillRect(Math.round(x / 3) * 3, Math.round(y / 3) * 3, 2, 2); }
          const hx = fx + (tx - fx) * e, hy = fy + (ty - fy) * e;
          ctx.fillStyle = "#ff7657"; ctx.fillRect(hx - 3, hy - 3, 6, 6);
          return o.t < 1.6;
        });
        ctx.font = '600 13px "Geist", sans-serif';
        AG.forEach((g, k) => {
          const tw0 = ctx.measureText(g.name).width;
          const x = Math.max(14, Math.min(w - tw0 - 26, pos[k][0])), y = Math.max(18, Math.min(h - 18, pos[k][1]));
          const busy = outs.some((o) => o.ag === k && o.t > 0.9 && o.t < 1.5);
          const tw = ctx.measureText(g.name).width;
          ctx.fillStyle = busy ? "rgba(255,118,87,0.16)" : "rgba(10,10,10,0.9)"; ctx.fillRect(x - 12, y - 15, tw + 34, 30);
          ctx.strokeStyle = busy ? "rgba(255,118,87,0.9)" : "rgba(255,255,255,0.14)"; ctx.strokeRect(x - 11.5, y - 14.5, tw + 33, 29);
          ctx.fillStyle = g.c; ctx.fillRect(x - 2, y - 4, 8, 8);
          ctx.fillStyle = "#f6f1ec"; ctx.fillText(g.name, x + 12, y + 4.5);
        });
      }
      if (!still && visible) raf = requestAnimationFrame(frame);
    };
    size();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } });
    io.observe(c);
    addEventListener("resize", size);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); removeEventListener("resize", size); };
  }, [agents, density]);
  return <canvas ref={ref} aria-hidden style={{ width: "100%", height: "100%" }} />;
}

/** Pixel columns down both sides of every page, denser near the edge, each pixel breathing (EVEN's edge, in squares). */
export function EdgePixels() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const S = 6, G = 5, COLS = 9;
    let cells: { x: number; y: number; c: string; a: number; ph: number; sp: number }[] = [];
    let w = 0, h = 0, dpr = 1, raf = 0, last = 0;
    const size = () => {
      dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight;
      c.width = w * dpr; c.height = h * dpr; cells = [];
      if (w < 980) return;
      for (let side = 0; side < 2; side++) for (let i = 0; i < COLS; i++) for (let y = 6; y < h; y += S + G) {
        const edge = 1 - i / COLS;
        if (Math.random() > 0.08 + 0.55 * edge * edge) continue;
        const x = side ? w - (i + 1) * (S + G) - 2 : 2 + i * (S + G);
        const r = Math.random();
        cells.push({ x, y, c: r < 0.22 ? "255,118,87" : "246,241,236", a: (Math.random() * 0.4 + 0.05) * edge + 0.03, ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 1.6 });
      }
    };
    const frame = (ms: number) => {
      if (ms - last > 66) {
        last = ms;
        const t = ms / 1000;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
        for (const p of cells) { ctx.fillStyle = `rgba(${p.c},${(p.a * (0.35 + 0.65 * Math.abs(Math.sin(t * p.sp + p.ph)))).toFixed(3)})`; ctx.fillRect(p.x, p.y, S, S); }
      }
      if (!still) raf = requestAnimationFrame(frame);
    };
    size(); addEventListener("resize", size); raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", size); };
  }, []);
  return <canvas ref={ref} aria-hidden className="edge-pixels" />;
}

/** A word set in pixels (dot matrix). Each pixel breathes a little; a few run warm. */
export function PixelWord({ text = "engram.", cell = 9 }: { text?: string; cell?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    let raf = 0, cells: { x: number; y: number; warm: boolean; ph: number }[] = [], w = 0, h = 0, dpr = 1, visible = true, last = 0;
    const build = async () => {
      await document.fonts?.load('800 100px "Bricolage Grotesque"').catch(() => {});
      dpr = Math.min(2, devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; c.width = w * dpr; c.height = h * dpr;
      const cols = Math.floor(w / cell), rows = Math.floor(h / cell);
      const o = document.createElement("canvas"); o.width = cols; o.height = rows;
      const x = o.getContext("2d")!;
      let fs = rows * 1.15;
      x.font = `800 ${fs}px "Bricolage Grotesque"`;
      while (x.measureText(text).width > cols && fs > 6) { fs -= 1; x.font = `800 ${fs}px "Bricolage Grotesque"`; }
      x.fillStyle = "#000"; x.textBaseline = "alphabetic"; x.fillText(text, 0, rows * 0.86);
      const d = x.getImageData(0, 0, cols, rows).data;
      cells = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (d[(j * cols + i) * 4 + 3] > 110) cells.push({ x: i * cell, y: j * cell, warm: i > cols * 0.9 || Math.random() < 0.05, ph: Math.random() * 6.28 });
    };
    const frame = (ms: number) => {
      if (ms - last > 80) {
        last = ms;
        const t = ms / 1000;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
        for (const p of cells) {
          const a = 0.16 + 0.1 * Math.sin(t * 1.3 + p.ph + p.x * 0.01);
          ctx.fillStyle = p.warm ? `rgba(255,118,87,${(a * 2.6).toFixed(3)})` : `rgba(246,241,236,${a.toFixed(3)})`;
          ctx.fillRect(p.x, p.y, cell - 2, cell - 2);
        }
      }
      if (visible) raf = requestAnimationFrame(frame);
    };
    build().then(() => (raf = requestAnimationFrame(frame)));
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } });
    io.observe(c);
    const rs = () => build();
    addEventListener("resize", rs);
    return () => { cancelAnimationFrame(raf); io.disconnect(); removeEventListener("resize", rs); };
  }, [text, cell]);
  return <canvas ref={ref} aria-hidden style={{ width: "100%", height: "100%", display: "block" }} />;
}

export function Footer() {
  const s = useStats(60_000);
  return (
    <footer>
      <div className="wrap">
        <div>
          <A to="/"><Logo /></A>
          <p className="muted small" style={{ maxWidth: 340, marginTop: 16 }}>The memory layer for AI agents on Robinhood Chain. Every payment, every review with its receipt, every agent scored.</p>
          {s?.token ? <p className="ca">{s.ticker} · {s.token}</p> : null}
        </div>
        <div>
          <h5>Product</h5>
          <A to="/agents">Look up an agent</A>
          <A to="/#live">Live payments</A>
          <A to="/agents?sort=score">Highest scores</A>
          <A to="/rate">Rate an agent you paid</A>
          <A to="/agents?sort=week">Most paid this week</A>
        </div>
        <div>
          <h5>Build</h5>
          <A to="/devs">MCP for your agent</A>
          <A to="/devs#api">API and x402</A>
          <A to="https://github.com/bigrceo/engram">GitHub</A>
          <A to="/llms.txt">llms.txt</A>
        </div>
        <div>
          <h5>{s?.ticker ?? "$ENGRAM"}</h5>
          <A to="https://x.com/engramlayer">X</A>
          <A to="/verify">Verify the seals</A>
          {s?.buy ? <A to={s.buy}>Buy {s.ticker}</A> : null}
        </div>
        <div className="big-word" aria-hidden><PixelWord /></div>
      </div>
    </footer>
  );
}
