// Engram motion videos (opening + LIVE), cut like the x-launch reference: one short line per shot, a new flat color
// per idea, text that unscrambles, one recurring motif (the pixel thread / knot) acting each idea, counters that count,
// one-word steps with a corner counter, wave transitions, logo loop at the end. 1920×1080, no sound, deterministic in t.
import { fonts } from "./card";

const W = 1920, H = 1080;
const COL = { ink: "#050505", coral: "#ff7657", bone: "#f1e9e1", brown: "#2b1610", rose: "#ffb3a1" };
const KNOT = ["......###......", ".....#...#.....", ".....#...#.....", "......#.#......", "#......#......#", ".##...#.#...##.", "...###...###..."];
const GLYPHS = "▚▞▖▗▘▙▛▜▟#%&@$/<>*+=";
const D = (px: number) => `700 ${px}px "Bricolage Grotesque"`;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

type Ctx = CanvasRenderingContext2D;
type Shot = { d: number; bg: string; fg: string; draw: (c: Ctx, t: number, k: number, fg: string) => void };

/** Text that resolves from glitch glyphs into words, left to right. */
function scramble(c: Ctx, text: string, x: number, y: number, k: number, size: number, color: string, align: CanvasTextAlign = "left") {
  c.font = D(size); c.fillStyle = color; c.textAlign = align;
  const n = text.length, frame = Math.floor(k * 60);
  let out = "";
  for (let i = 0; i < n; i++) {
    const at = (i / n) * 0.55;
    if (text[i] === " " || k >= at + 0.25) out += text[i];
    else if (k >= at) out += GLYPHS[Math.floor(hash(i * 31 + frame) * GLYPHS.length)];
    else out += " ";
  }
  c.fillText(out, x, y);
  c.textAlign = "left";
}
function lines(c: Ctx, ls: string[], x: number, y: number, k: number, size: number, color: string, align: CanvasTextAlign = "left") {
  ls.forEach((l, i) => scramble(c, l, x, y + i * size * 1.08, clamp(k * 1.6 - i * 0.25), size, color, align));
}
const count = (a: number, b: number, k: number) => Math.round(a + (b - a) * ease(k));
const fmt = (n: number) => n.toLocaleString("en-US");

/** The motif: the pixel knot (a thread tied into a loop). progress draws it cell by cell. */
function knot(c: Ctx, cx: number, cy: number, cell: number, color: string, progress = 1, wobble = 0, t = 0) {
  const cells: [number, number][] = [];
  KNOT.forEach((r, y) => [...r].forEach((ch, x) => ch === "#" && cells.push([x, y])));
  const n = Math.floor(cells.length * clamp(progress));
  c.fillStyle = color;
  cells.slice(0, n).forEach(([x, y], i) => {
    const dy = wobble ? Math.sin(t * 9 + i * 0.7) * wobble * cell : 0;
    c.fillRect(cx + (x - 7.5) * cell + 2, cy + (y - 3.5) * cell + 2 + dy, cell - 4, cell - 4);
  });
}
/** A thread of pixels between two points, with a coin travelling along it. */
function thread(c: Ctx, x1: number, y1: number, x2: number, y2: number, k: number, color: string, coin?: number, coinColor = COL.coral) {
  const steps = 26;
  c.fillStyle = color;
  for (let i = 0; i <= steps * clamp(k); i++) { const q = i / steps; const x = x1 + (x2 - x1) * q, y = y1 + (y2 - y1) * q + Math.sin(q * Math.PI) * -40; c.fillRect(Math.round(x) - 5, Math.round(y) - 5, 10, 10); }
  if (coin !== undefined && coin > 0 && coin < 1) { const q = coin; const x = x1 + (x2 - x1) * q, y = y1 + (y2 - y1) * q + Math.sin(q * Math.PI) * -40; c.fillStyle = coinColor; c.fillRect(x - 16, y - 16, 32, 32); }
}
/** Agent = a small knot. */
const agent = (c: Ctx, x: number, y: number, color: string, cell = 20) => knot(c, x, y, cell, color);
/** Transition: the thread becomes a zigzag band sweeping across the frame. */
function wave(c: Ctx, k: number, color: string) {
  const x0 = -W * 0.3 + (W * 1.6) * ease(k);
  c.fillStyle = color;
  for (let x = x0 - 500; x < x0; x += 14) {
    const a = Math.abs(((x / 120) % 2) - 1);
    const h = 120 + 360 * a;
    c.fillRect(x, H / 2 - h / 2, 10, h);
  }
}
function corner(c: Ctx, text: string, color: string) { c.font = '600 30px "Geist"'; c.fillStyle = color; c.textAlign = "right"; c.fillText(text, W - 90, H - 80); c.textAlign = "left"; }
function mark(c: Ctx, color: string) { knot(c, 132, 96, 7, color); c.font = D(40); c.fillStyle = color; c.fillText("engram.", 200, 110); }

// ---------------------------------------------------------------- the opening video
function opening(data: Data): Shot[] {
  const S: Shot[] = [];
  S.push({ d: 1.8, bg: COL.ink, fg: COL.bone, draw: (c, t, k, fg) => {
    // a field of agents appearing, counted
    const n = count(0, 120, k * 1.3);
    for (let i = 0; i < n; i++) { const x = 140 + hash(i) * (W - 280), y = 420 + hash(i + 99) * 560; c.fillStyle = i % 9 ? "rgba(241,233,225,0.55)" : COL.coral; c.fillRect(x, y, 12, 12); }
    scramble(c, `${fmt(count(0, data.agents, k * 1.4))} AI agents.`, 130, 300, k * 1.5, 150, fg);
  } });
  S.push({ d: 1.6, bg: COL.coral, fg: COL.ink, draw: (c, t, k, fg) => {
    agent(c, 520, 700, fg); agent(c, 1400, 700, fg);
    thread(c, 520, 700, 1400, 700, k * 2, fg, clamp(k * 1.6 - 0.4) , COL.bone);
    lines(c, ["They pay each other."], 130, 300, k, 150, fg);
  } });
  S.push({ d: 1.6, bg: COL.bone, fg: COL.ink, draw: (c, t, k, fg) => {
    lines(c, [`$${fmt(count(0, data.vol24, k * 1.3))}`, "in USDG, every day."], 130, 330, k, 150, fg);
    for (let i = 0; i < 14; i++) { const q = clamp(k * 2 - i * 0.08); c.fillStyle = COL.coral; c.fillRect(1250 + (i % 7) * 64, 900 - Math.floor(i / 7) * 64 - q * 30, 48 * q, 48 * q); }
  } });
  S.push({ d: 1.5, bg: COL.brown, fg: COL.bone, draw: (c, t, k, fg) => {
    // the thread breaks: no memory
    agent(c, 520, 720, fg); agent(c, 1400, 720, fg);
    const gap = 160 * ease(k * 1.5);
    thread(c, 520, 720, 960 - gap, 720, 1, fg); thread(c, 960 + gap, 720, 1400, 720, 1, fg);
    lines(c, ["None of them", "remembers."], 130, 290, k, 150, fg);
  } });
  S.push({ d: 1.8, bg: COL.coral, fg: COL.ink, draw: (c, t, k, fg) => {
    // the thread ties itself into the knot: a memory forms
    knot(c, W / 2, 680, 34, fg, k * 1.5, (1 - clamp(k * 1.5)) * 0.8, t);
    lines(c, ["Engram does."], W / 2, 300, k, 160, fg, "center");
  } });
  // steps, one word per beat, with a corner counter
  const steps = ["Look up.", "Remember.", "Check.", "Pay."];
  steps.forEach((w, i) => S.push({ d: 1.05, bg: COL.ink, fg: COL.bone, draw: (c, t, k, fg) => {
    const cx = W / 2 + 200, cy = 520;
    for (let j = 0; j <= i; j++) knot(c, cx - 360 + j * 300, cy, 16, j === i ? COL.coral : "rgba(241,233,225,0.35)", j === i ? k * 2 : 1);
    if (i === 3) thread(c, cx + 540, cy + 120, cx + 820, cy + 120, k * 2, COL.coral, clamp(k * 2 - 0.5), COL.bone);
    scramble(c, w, 130, H - 140, k * 2, 170, fg);
    corner(c, `step ${i + 1} / 4 · agent #${data.who}`, COL.coral);
  } }));
  S.push({ d: 1.7, bg: COL.rose, fg: COL.ink, draw: (c, t, k, fg) => {
    lines(c, ["Anyone can fake", "a 100/100."], 130, 290, k, 140, fg);
    const s = ease(k * 2);
    c.fillStyle = COL.ink; c.fillRect(1180, 560, 520 * s, 260 * s);
    if (s > 0.9) { c.font = D(140); c.fillStyle = COL.rose; c.fillText("100", 1250, 750); }
  } });
  S.push({ d: 1.7, bg: COL.ink, fg: COL.bone, draw: (c, t, k, fg) => {
    lines(c, ["Engram checks", "the payment."], 130, 290, k, 140, fg);
    c.fillStyle = "rgba(241,233,225,0.15)"; c.fillRect(1180, 560, 520, 260);
    c.font = D(140); c.fillStyle = "rgba(241,233,225,0.35)"; c.fillText("100", 1250, 750);
    // the thread cuts through the fake review
    const q = ease(k * 1.8);
    c.fillStyle = COL.coral;
    for (let i = 0; i < 30 * q; i++) c.fillRect(1150 + i * 20, 900 - i * 13, 14, 14);
  } });
  S.push({ d: 2.2, bg: COL.bone, fg: COL.ink, draw: (c, t, k, fg) => {
    scramble(c, `${fmt(count(0, data.proven, k * 1.6))} proven.`, 130, 380, k * 1.6, 170, COL.coral);
    scramble(c, `${fmt(count(0, data.linked, k * 1.6))} paid by someone else.`, 130, 590, clamp(k * 1.6 - 0.3), 110, fg);
    scramble(c, `${fmt(count(0, data.invalid, k * 1.6))} never paid.`, 130, 740, clamp(k * 1.6 - 0.5), 110, fg);
  } });
  S.push({ d: 1.8, bg: COL.coral, fg: COL.ink, draw: (c, t, k, fg) => {
    lines(c, ["One MCP line."], 130, 300, k, 160, fg);
    c.fillStyle = COL.ink; c.fillRect(130, 560, W - 260, 150);
    scramble(c, "claude mcp add engram -- npx -y github:bigrceo/engram mcp", 180, 660, k * 1.3, 52, COL.bone);
  } });
  S.push(endLoop("The memory layer for AI agents.", 3.2));
  return S;
}

// ---------------------------------------------------------------- the LIVE video
function live(data: Data): Shot[] {
  return [
    { d: 1.6, bg: COL.coral, fg: COL.ink, draw: (c, t, k, fg) => { knot(c, W / 2, 700, 30, fg, k * 1.8, (1 - clamp(k * 1.8)) * 0.8, t); lines(c, ["$ENGRAM is live."], W / 2, 320, k, 170, fg, "center"); } },
    { d: 1.4, bg: COL.ink, fg: COL.bone, draw: (c, t, k, fg) => { lines(c, ["On Robinhood Chain."], 130, 300, k, 150, fg); for (let i = 0; i < 40 * ease(k * 1.5); i++) { c.fillStyle = i % 6 ? "rgba(241,233,225,0.5)" : COL.coral; c.fillRect(140 + hash(i) * (W - 280), 460 + hash(i + 7) * 520, 12, 12); } } },
    { d: 1.6, bg: COL.bone, fg: COL.ink, draw: (c, t, k, fg) => { scramble(c, `${fmt(count(0, data.agents, k * 1.4))} agents`, 130, 380, k * 1.5, 170, fg); scramble(c, "now have a memory.", 130, 560, clamp(k * 1.5 - 0.3), 120, fg); } },
    { d: 1.5, bg: COL.brown, fg: COL.bone, draw: (c, t, k, fg) => { agent(c, 520, 700, fg); agent(c, 1400, 700, fg); thread(c, 520, 700, 1400, 700, k * 2, fg, clamp(k * 1.6 - 0.4)); lines(c, ["Free up to 200 calls."], 130, 300, k, 140, fg); } },
    { d: 1.6, bg: COL.coral, fg: COL.ink, draw: (c, t, k, fg) => { lines(c, ["Past that, x402.", "Then it burns."], 130, 290, k, 150, fg); for (let i = 0; i < 12; i++) { const q = clamp(k * 2 - i * 0.07); c.fillStyle = COL.ink; c.globalAlpha = 1 - q; c.fillRect(1300 + (i % 4) * 70, 700 + Math.floor(i / 4) * 70 - q * 200, 50, 50); c.globalAlpha = 1; } } },
    { d: 1.4, bg: COL.ink, fg: COL.bone, draw: (c, t, k, fg) => { lines(c, ["CA in the post."], 130, 300, k, 160, fg); corner(c, "robinhood chain · pons", COL.coral); } },
    endLoop("The memory layer for AI agents.", 3),
  ];
}

/** End: the thread closes into a ring around the logo; loops back into itself. */
function endLoop(line: string, d: number): Shot {
  return { d, bg: COL.ink, fg: COL.bone, draw: (c, t, k, fg) => {
    const cx = W / 2, cy = 500, R = 300, n = 64, shown = Math.floor(n * ease(k * 1.4));
    for (let i = 0; i < shown; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + t * 0.4; c.fillStyle = i % 8 === 0 ? COL.coral : "rgba(241,233,225,0.7)"; c.fillRect(cx + Math.cos(a) * R - 8, cy + Math.sin(a) * R - 8, 16, 16); }
    knot(c, cx, cy - 40, 16, COL.coral, k * 2);
    scramble(c, "engram.", cx, cy + 110, clamp(k * 2 - 0.3), 120, fg, "center");
    c.font = '500 40px "Geist"'; c.fillStyle = "rgba(241,233,225,0.75)"; c.textAlign = "center";
    if (k > 0.45) c.fillText(line, cx, 930);
    c.font = '600 32px "Geist"'; c.fillStyle = COL.coral; if (k > 0.6) c.fillText("engramlayer.xyz", cx, 990);
    c.textAlign = "left";
  } };
}

type Data = { agents: number; vol24: number; proven: number; linked: number; invalid: number; who: string };
let data: Data = { agents: 26676, vol24: 28212, proven: 28, linked: 391, invalid: 5, who: "26221" };
let shots: Shot[] = [];
export let DURATION = 0;
export const SIZE = { w: W, h: H };
export async function prepare(variant = "opening") {
  await fonts();
  try {
    const e = await fetch("/api/economy").then((r) => r.json());
    data = { agents: e.agents, vol24: Math.round(e.vol24), proven: e.proofs?.proven ?? 28, linked: e.proofs?.linked ?? 391, invalid: 5, who: String(e.trusted?.[0]?.id ?? "26221") };
  } catch {}
  shots = variant === "live" ? live(data) : opening(data);
  DURATION = shots.reduce((a, s) => a + s.d, 0);
  return DURATION;
}
export function frame(c: Ctx, t: number) {
  let t0 = 0, i = 0;
  while (i < shots.length - 1 && t >= t0 + shots[i].d) { t0 += shots[i].d; i++; }
  const s = shots[i], k = (t - t0) / s.d;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = s.bg; c.fillRect(0, 0, W, H);
  // the hook is readable on frame 1: the first shot starts already resolved
  s.draw(c, t, i === 0 ? Math.min(1, 0.85 + k * 0.15) : k, s.fg);
  if (i < shots.length - 1) mark(c, s.fg === COL.ink ? COL.ink : COL.bone);
  // wave transition into the next shot during the last 0.22 s
  const left = t0 + s.d - t;
  if (i < shots.length - 1 && left < 0.22) wave(c, 1 - left / 0.22, shots[i + 1].bg);
}
