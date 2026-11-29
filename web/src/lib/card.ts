// The share card, drawn on a canvas so the image is exactly what gets posted.
// Brand: pure black, pixels, one coral accent. The core of pixels is "your mind as your AI sees it", and your top
// themes hang off it like the agents on the home page.
import type { Report } from "./analyze";

const C = { bg: "#050505", ink: "#f6f1ec", ink2: "#a39a90", dim: "#3a3633", acc: "#ff7657" };
const KNOT = ["......###......", ".....#...#.....", ".....#...#.....", "......#.#......", "#......#......#", ".##...#.#...##.", "...###...###..."];

export async function fonts() {
  await Promise.all([document.fonts.load('700 80px "Bricolage Grotesque"'), document.fonts.load('800 80px "Bricolage Grotesque"'), document.fonts.load('500 20px "Geist"'), document.fonts.load('600 20px "Geist"')]).catch(() => {});
}

function rng(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const seedOf = (r: Report) => [...r.title + r.quirk].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number, maxLines = 3) {
  const words = text.split(" ");
  let line = "", lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (ctx.measureText(test).width > max && line) {
      ctx.fillText(lines === maxLines - 1 ? line + "…" : line, x, y);
      if (++lines >= maxLines) return y;
      line = words[i]; y += lh;
    } else line = test;
  }
  ctx.fillText(line, x, y);
  return y;
}
function fit(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, start: number, max: number) {
  let px = start;
  ctx.font = font(px);
  while (ctx.measureText(text).width > max && px > 30) { px -= 2; ctx.font = font(px); }
  return px;
}
const titleLines = (t: string): [string, string] => { const w = t.split(" "); return [w.slice(0, -1).join(" "), w[w.length - 1]]; };

/** Pixel knot + wordmark. */
export function logo(ctx: CanvasRenderingContext2D, x: number, y: number, cell = 3.2) {
  ctx.fillStyle = C.acc;
  KNOT.forEach((r, j) => [...r].forEach((ch, i) => ch === "#" && ctx.fillRect(x + i * cell, y + j * cell, cell - 0.6, cell - 0.6)));
  ctx.fillStyle = C.ink; ctx.font = `700 ${Math.round(cell * 8.6)}px "Bricolage Grotesque"`; ctx.textBaseline = "alphabetic";
  const tx = x + 15 * cell + cell * 3.2;
  ctx.fillText("engram", tx, y + cell * 6.6);
  const w = ctx.measureText("engram").width;
  ctx.fillStyle = C.acc; ctx.fillText(".", tx + w, y + cell * 6.6);
}

/** A frozen frame of the memory core: a sphere of pixels with a few neurons firing. */
export function core(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, seed: number, n = 1300) {
  const rand = rng(seed);
  const P: [number, number, number][] = [];
  const ay = rand() * 6.28, ax = 0.4;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), th = i * 2.399963;
    const x0 = Math.cos(th) * r, z0 = Math.sin(th) * r;
    const x1 = x0 * Math.cos(ay) + z0 * Math.sin(ay), z1 = -x0 * Math.sin(ay) + z0 * Math.cos(ay);
    const y2 = y * Math.cos(ax) - z1 * Math.sin(ax), z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
    P.push([cx + x1 * R, cy + y2 * R, (z2 + 1) / 2]);
  }
  const g = Math.max(3, Math.round(R / 70));
  const hot = new Set<number>();
  const lines: [number, number][] = [];
  for (let k = 0; k < 7; k++) {
    let i = (rand() * n) | 0;
    for (let tries = 0; tries < 30 && P[i][2] < 0.62; tries++) i = (rand() * n) | 0;
    for (let s = 0; s < 9; s++) {
      hot.add(i);
      let best = -1, bd = 1e9;
      for (let j = 0; j < n; j++) { if (j === i || P[j][2] < 0.5) continue; const d = (P[j][0] - P[i][0]) ** 2 + (P[j][1] - P[i][1]) ** 2; if (d < bd && d > (g * 3) ** 2 && rand() < 0.7) { bd = d; best = j; } }
      if (best < 0) break;
      lines.push([i, best]); i = best;
    }
  }
  ctx.lineWidth = Math.max(1, g / 2.4);
  ctx.strokeStyle = "rgba(255,118,87,0.75)";
  for (const [a, b] of lines) { ctx.beginPath(); ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); ctx.stroke(); }
  for (let i = 0; i < n; i++) {
    const [x, y, d] = P[i];
    const px = Math.round(x / g) * g, py = Math.round(y / g) * g;
    if (hot.has(i)) { const z = g * 1.6; ctx.fillStyle = C.acc; ctx.fillRect(px - z / 2, py - z / 2, z, z); continue; }
    const sz = d < 0.35 ? g * 0.45 : d < 0.7 ? g * 0.7 : g * 0.95;
    ctx.fillStyle = `rgba(246,241,236,${(0.07 + 0.55 * d * d).toFixed(3)})`;
    ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
  }
  return P;
}

/** Theme labels hanging off the core, like the agents on the site: a pixel trail, a square, a name, a share. */
function themeTags(ctx: CanvasRenderingContext2D, r: Report, P: [number, number, number][], cx: number, cy: number, R: number, fs: number, bounds: [number, number]) {
  const spots: [number, number][] = [[-1.02, -0.72], [0.98, -0.42], [-1.1, 0.18], [1.02, 0.5], [-0.62, 0.98]];
  ctx.font = `600 ${fs}px "Geist"`;
  r.themes.slice(0, 5).forEach((t, k) => {
    const [ax, ay] = spots[k];
    const label = `${t.name}  ${Math.round(t.share * 100)}%`;
    const tw = ctx.measureText(label).width;
    let x = cx + ax * R;
    const y = cy + ay * R;
    x = Math.max(bounds[0], Math.min(bounds[1] - tw - fs * 2.6, x - (ax < 0 ? tw : 0)));
    let best = 0, bd = 1e12;
    P.forEach((p, i) => { if (p[2] < 0.6) return; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = i; } });
    const [fx, fy] = P[best];
    const steps = 14;
    for (let s = 0; s <= steps; s++) { const q = s / steps; ctx.fillStyle = `rgba(255,118,87,${(0.15 + 0.6 * q).toFixed(3)})`; ctx.fillRect(Math.round(fx + (x - fx) * q) - 1.5, Math.round(fy + (y - fy) * q) - 1.5, 3, 3); }
    const h = fs * 2.1;
    ctx.fillStyle = k === 0 ? "rgba(255,118,87,0.16)" : "rgba(5,5,5,0.92)";
    ctx.fillRect(x - fs * 0.6, y - h / 2, tw + fs * 2.4, h);
    ctx.strokeStyle = k === 0 ? "rgba(255,118,87,0.95)" : "rgba(255,255,255,0.18)"; ctx.lineWidth = 1.5;
    ctx.strokeRect(x - fs * 0.6 + 0.75, y - h / 2 + 0.75, tw + fs * 2.4 - 1.5, h - 1.5);
    ctx.fillStyle = k === 0 ? C.acc : C.ink2; ctx.fillRect(x, y - fs * 0.3, fs * 0.6, fs * 0.6);
    ctx.fillStyle = C.ink; ctx.fillText(label, x + fs * 1.1, y + fs * 0.36);
  });
}

const statBits = (r: Report) => [
  r.convos ? `${r.convos.toLocaleString("en-US")} chats` : `${r.facts.length} facts`,
  r.words ? `${r.words >= 1000 ? Math.round(r.words / 1000) + "k" : r.words} words` : null,
  r.since ? `since ${new Date(r.since).toLocaleDateString("en-US", { month: "short", year: "numeric" })}` : null,
].filter(Boolean) as string[];
const who = (r: Report) => `What ${r.source === "Your AI" ? "my AI" : r.source} knows about me`.toUpperCase();

export function kicker(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fs: number) {
  ctx.font = `600 ${fs}px "Geist"`;
  ctx.fillStyle = C.acc;
  ctx.fillRect(x, y - fs * 0.62, fs * 0.55, fs * 0.55);
  const sp = fs * 0.14;
  let cx = x + fs * 1.1;
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
}

/** 1200×630: the link preview on X. */
export async function drawOg(r: Report): Promise<HTMLCanvasElement> {
  await fonts();
  const cv = document.createElement("canvas");
  cv.width = 1200; cv.height = 630;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1200, 630);
  const P = core(ctx, 905, 330, 205, seedOf(r));
  themeTags(ctx, r, P, 905, 330, 205, 17, [660, 1180]);
  logo(ctx, 64, 56, 3.4);
  ctx.textAlign = "right"; ctx.fillStyle = C.ink2; ctx.font = '500 19px "Geist"'; ctx.fillText("engramlayer.xyz", 1140, 78); ctx.textAlign = "left";
  kicker(ctx, who(r), 66, 176, 15);
  const [l1, l2] = titleLines(r.title);
  const font = (p: number) => `800 ${p}px "Bricolage Grotesque"`;
  const px = Math.min(fit(ctx, l1, font, 100, 560), fit(ctx, l2, font, 100, 560));
  ctx.font = font(px); ctx.fillStyle = C.ink; ctx.fillText(l1, 60, 176 + px * 1.05);
  ctx.fillStyle = C.acc; ctx.fillText(l2, 60, 176 + px * 1.95);
  ctx.fillStyle = C.ink2; ctx.font = '400 23px "Geist"';
  const y = wrap(ctx, r.line || r.quirk, 64, 176 + px * 1.95 + 56, 540, 33, 2);
  ctx.fillStyle = C.ink; ctx.font = '500 21px "Geist"';
  wrap(ctx, `Quirk: ${r.quirk}.`, 64, y + 44, 540, 30, 2);
  ctx.fillStyle = C.ink2; ctx.font = '500 18px "Geist"';
  ctx.fillText(statBits(r).join("   ·   "), 64, 566);
  return cv;
}

/** 1080×1350: the image people save and post on its own. */
export async function drawTall(r: Report): Promise<HTMLCanvasElement> {
  await fonts();
  const cv = document.createElement("canvas");
  cv.width = 1080; cv.height = 1350;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1080, 1350);
  logo(ctx, 76, 72, 4.2);
  ctx.textAlign = "right"; ctx.fillStyle = C.ink2; ctx.font = '500 25px "Geist"'; ctx.fillText("engramlayer.xyz", 1004, 100); ctx.textAlign = "left";
  kicker(ctx, who(r), 78, 220, 20);
  const [l1, l2] = titleLines(r.title);
  const font = (p: number) => `800 ${p}px "Bricolage Grotesque"`;
  const px = Math.min(fit(ctx, l1, font, 150, 920), fit(ctx, l2, font, 150, 920));
  ctx.font = font(px); ctx.fillStyle = C.ink; ctx.fillText(l1, 72, 220 + px * 1.05);
  ctx.fillStyle = C.acc; ctx.fillText(l2, 72, 220 + px * 1.95);
  ctx.fillStyle = C.ink2; ctx.font = '400 31px "Geist"';
  const y = wrap(ctx, `${r.line} Quirk: ${r.quirk}.`, 78, 220 + px * 1.95 + 70, 920, 44, 3);
  const top = y + 60, cy = top + (1260 - top) / 2, R = Math.min(300, (1260 - top) / 2 - 30);
  const P = core(ctx, 560, cy, R, seedOf(r), 1500);
  themeTags(ctx, r, P, 560, cy, R, 24, [40, 1050]);
  ctx.fillStyle = C.ink2; ctx.font = '500 24px "Geist"';
  ctx.fillText(statBits(r).join("   ·   "), 78, 1300);
  return cv;
}

export const toPng = (cv: HTMLCanvasElement) => cv.toDataURL("image/png");

/** 1200×630 site preview: the promise, the core, the AIs it feeds. */
export async function drawSiteOg(): Promise<HTMLCanvasElement> {
  await fonts();
  const cv = document.createElement("canvas");
  cv.width = 1200; cv.height = 630;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1200, 630);
  const names = await topAgents();
  const fake = { themes: names.map((name) => ({ name, share: 1 })) } as unknown as Report;
  const P = core(ctx, 930, 330, 215, 42);
  const spots: [number, number][] = [[-1.02, -0.72], [0.98, -0.42], [-1.1, 0.42], [0.96, 0.62]];
  ctx.font = '600 18px "Geist"';
  const colors = ["#ff7657", "#f6f1ec", "#ffb199", "#cfc6bd"];
  fake.themes.forEach((t, k) => {
    const [ax, ay] = spots[k];
    const tw = ctx.measureText(t.name).width;
    let x = 930 + ax * 215 - (ax < 0 ? tw : 0); x = Math.max(640, Math.min(1180 - tw - 46, x));
    const y = 330 + ay * 215;
    let best = 0, bd = 1e12;
    P.forEach((p, i) => { if (p[2] < 0.6) return; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = i; } });
    const [fx, fy] = P[best];
    for (let s = 0; s <= 14; s++) { const q = s / 14; ctx.fillStyle = `rgba(255,118,87,${(0.15 + 0.6 * q).toFixed(3)})`; ctx.fillRect(Math.round(fx + (x - fx) * q) - 1.5, Math.round(fy + (y - fy) * q) - 1.5, 3, 3); }
    ctx.fillStyle = "rgba(5,5,5,0.92)"; ctx.fillRect(x - 11, y - 19, tw + 44, 38);
    ctx.strokeStyle = k === 1 ? "rgba(255,118,87,0.95)" : "rgba(255,255,255,0.18)"; ctx.lineWidth = 1.5; ctx.strokeRect(x - 10.25, y - 18.25, tw + 42.5, 36.5);
    ctx.fillStyle = colors[k]; ctx.fillRect(x, y - 5, 10, 10);
    ctx.fillStyle = C.ink; ctx.fillText(t.name, x + 20, y + 6.5);
  });
  logo(ctx, 64, 56, 3.6);
  kicker(ctx, "MCP · ROBINHOOD CHAIN", 66, 184, 15);
  const font = (p: number) => `800 ${p}px "Bricolage Grotesque"`;
  ctx.font = font(84); ctx.fillStyle = C.ink;
  ["The memory", "layer"].forEach((l, i) => ctx.fillText(l, 60, 280 + i * 84));
  ctx.fillStyle = C.acc; ctx.fillText("for AI agents.", 60, 448);
  ctx.fillStyle = C.ink2; ctx.font = '500 20px "Geist"'; ctx.fillText("Your agent remembers every agent before it pays.", 64, 540);
  ctx.fillStyle = C.ink2; ctx.font = '500 19px "Geist"';
  ctx.textAlign = "right"; ctx.fillText("engramlayer.xyz", 1140, 82); ctx.textAlign = "left";
  return cv;
}

/** The four agents to name around the core: most trusted first, from the live index. */
export async function topAgents(): Promise<string[]> {
  try {
    const e = await fetch("/api/economy").then((r) => r.json());
    const seen = new Set<string>();
    const out: string[] = [];
    for (const a of [...(e.trusted || []), ...(e.earners || [])]) { const n = String(a.name).length > 19 ? String(a.name).slice(0, 18) + "…" : String(a.name); if (a.named && !seen.has(n)) { seen.add(n); out.push(n); } if (out.length === 4) break; }
    if (out.length === 4) return out;
  } catch {}
  return ["Agent #221", "Agent #1", "Agent #6577", "Agent #26327"];
}
