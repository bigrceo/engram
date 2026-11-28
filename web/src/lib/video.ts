// "How it works" video, 1080×1080, drawn frame by frame (deterministic in t) and encoded to H.264 by ops/encode.swift.
// Hook on frame 1, no fade-in: "ChatGPT forgets you. Unforget doesn't."
import { drawOg, fonts, kicker, logo } from "./card";
import { SAMPLE } from "./analyze";

const C = { bg: "#050505", ink: "#f6f1ec", ink2: "#a39a90", acc: "#ff7657" };
const W = 1080, H = 1080, N = 1300;
const P3: [number, number, number][] = Array.from({ length: N }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), th = i * 2.399963; return [Math.cos(th) * r, y, Math.sin(th) * r]; });
let walks: number[][] | null = null;
function makeWalks() {
  let s = 99; const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const near = (i: number, used: Set<number>) => { let b = -1, bd = 9; for (let j = 0; j < N; j++) { if (used.has(j)) continue; const d = (P3[i][0] - P3[j][0]) ** 2 + (P3[i][1] - P3[j][1]) ** 2 + (P3[i][2] - P3[j][2]) ** 2; if (d > 0.004 && d < bd && rand() < 0.5) { bd = d; b = j; } } return b; };
  return Array.from({ length: 14 }, () => { const w = [(rand() * N) | 0]; const used = new Set(w); for (let k = 0; k < 8; k++) { const n = near(w[w.length - 1], used); if (n < 0) break; w.push(n); used.add(n); } return w; });
}
function sphere(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, t: number, glow = 1) {
  walks ??= makeWalks();
  const ay = t * 0.35, ax = 0.4;
  const S = P3.map(([x, y, z]) => { const x1 = x * Math.cos(ay) + z * Math.sin(ay), z1 = -x * Math.sin(ay) + z * Math.cos(ay); const y2 = y * Math.cos(ax) - z1 * Math.sin(ax), z2 = y * Math.sin(ax) + z1 * Math.cos(ax); return [cx + x1 * R, cy + y2 * R, (z2 + 1) / 2] as [number, number, number]; });
  const hot = new Map<number, number>();
  ctx.lineWidth = 2;
  walks.forEach((w, k) => {
    const ph = ((t + k * 0.43) % 3) / 3, upto = ph * (w.length + 3);
    for (let e = 0; e < w.length - 1 && e < upto; e++) {
      const a = S[w[e]], b = S[w[e + 1]];
      if (a[2] < 0.45) continue;
      const f = Math.min(1, upto - e), fade = Math.max(0, 1 - Math.max(0, upto - e - 3) / 2);
      ctx.strokeStyle = `rgba(255,118,87,${(0.9 * fade * a[2] * glow).toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); ctx.stroke();
      hot.set(w[e], Math.max(hot.get(w[e]) || 0, fade));
    }
  });
  const g = 4;
  for (let i = 0; i < N; i++) {
    const [x, y, d] = S[i];
    const px = Math.round(x / g) * g, py = Math.round(y / g) * g;
    const h = hot.get(i) || 0;
    if (h > 0.05 && d > 0.45) { const z = 6 + 3 * h; ctx.fillStyle = `rgba(255,118,87,${(0.4 + 0.6 * h).toFixed(3)})`; ctx.fillRect(px - z / 2, py - z / 2, z, z); continue; }
    const sz = d < 0.35 ? 1.8 : d < 0.7 ? 2.8 : 3.8;
    ctx.fillStyle = `rgba(246,241,236,${(0.06 + 0.55 * d * d).toFixed(3)})`;
    ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
  }
  return S;
}
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
const D = (p: number) => `800 ${p}px "Bricolage Grotesque"`;
function step(ctx: CanvasRenderingContext2D, n: string, text: string, y: number, a: number) {
  ctx.globalAlpha = a;
  ctx.fillStyle = C.acc; ctx.font = D(40); ctx.fillText(n, 80, y);
  ctx.fillStyle = C.ink; ctx.font = D(64); ctx.fillText(text, 140, y);
  ctx.globalAlpha = 1;
}
let card: HTMLCanvasElement | null = null;
export async function prepare() { await fonts(); card = await drawOg(SAMPLE); }
export const DURATION = 16.5;

export function frame(ctx: CanvasRenderingContext2D, t: number) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  logo(ctx, 80, 74, 4.4);
  ctx.fillStyle = C.ink2; ctx.font = '500 26px "Geist"'; ctx.textAlign = "right"; ctx.fillText("unforget.fun", 1000, 104); ctx.textAlign = "left";
  if (t < 3.6) {
    // hook: readable on frame 1
    kicker(ctx, "YOUR AI, FINALLY REMEMBERS YOU", 84, 236, 20);
    ctx.font = D(112); ctx.fillStyle = C.ink; ctx.fillText("ChatGPT", 74, 360); ctx.fillText("forgets you.", 74, 470);
    ctx.fillStyle = C.acc; ctx.fillText("Unforget", 74, 580); ctx.fillText("doesn't.", 74, 690);
    sphere(ctx, 860, 860, 260, t);
  } else if (t < 7.6) {
    const k = ease((t - 3.6) / 0.6);
    step(ctx, "1", "Drop your ChatGPT export", 250, k);
    ctx.fillStyle = C.ink2; ctx.font = '500 30px "Geist"'; ctx.globalAlpha = k; ctx.fillText("read in your browser · you get your card", 142, 304); ctx.globalAlpha = 1;
    if (card) { const y = 380 + (1 - ease((t - 3.9) / 0.8)) * 120; ctx.globalAlpha = ease((t - 3.9) / 0.5); ctx.drawImage(card, 80, y, 920, 920 * 630 / 1200); ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.lineWidth = 2; ctx.strokeRect(80, y, 920, 920 * 630 / 1200); ctx.globalAlpha = 1; }
  } else if (t < 11.6) {
    const k = ease((t - 7.6) / 0.6);
    step(ctx, "2", "Every AI reads your notebook", 250, k);
    ctx.fillStyle = C.ink2; ctx.font = '500 30px "Geist"'; ctx.globalAlpha = k; ctx.fillText("locked with your key · every read logged", 142, 304); ctx.globalAlpha = 1;
    const cx = 540, cy = 680, R = 250;
    const S = sphere(ctx, cx, cy, R, t);
    const ag: [string, string, number, number][] = [["ChatGPT", "#10a37f", 110, 430], ["Claude", "#d97757", 820, 470], ["Gemini", "#4f7cf3", 100, 930], ["Cursor", "#cfc6bd", 840, 960]];
    ctx.font = '600 28px "Geist"';
    ag.forEach(([name, col, x, y], i) => {
      const lt = (t - 7.9 - i * 0.55) % 2.2;
      let best = 0, bd = 1e12;
      S.forEach((p, j) => { if (p[2] < 0.65) return; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = j; } });
      const [fx, fy] = S[best];
      if (lt > 0 && t > 7.9 + i * 0.55) {
        const e = ease(lt / 0.9);
        for (let s = 0; s <= e; s += 0.05) { ctx.fillStyle = `rgba(255,118,87,${(0.2 + 0.6 * s).toFixed(3)})`; ctx.fillRect(Math.round(fx + (x - fx) * s) - 3, Math.round(fy + (y - fy) * s) - 3, 6, 6); }
      }
      const busy = lt > 0.8 && lt < 1.6 && t > 7.9 + i * 0.55;
      const tw = ctx.measureText(name).width;
      ctx.fillStyle = busy ? "rgba(255,118,87,0.18)" : "rgba(5,5,5,0.95)"; ctx.fillRect(x - 16, y - 30, tw + 66, 60);
      ctx.strokeStyle = busy ? C.acc : "rgba(255,255,255,0.2)"; ctx.lineWidth = 2; ctx.strokeRect(x - 15, y - 29, tw + 64, 58);
      ctx.fillStyle = col; ctx.fillRect(x + 2, y - 8, 16, 16);
      ctx.fillStyle = C.ink; ctx.fillText(name, x + 32, y + 10);
    });
  } else if (t < 14.8) {
    const k = ease((t - 11.6) / 0.6);
    step(ctx, "3", "Every Monday: free NVIDIA", 250, k);
    ctx.fillStyle = C.ink2; ctx.font = '500 30px "Geist"'; ctx.globalAlpha = k; ctx.fillText("points become tokenized NVDA in your wallet", 142, 304); ctx.globalAlpha = 1;
    const grow = ease((t - 11.8) / 2.2);
    for (let c = 0; c < 16; c++) {
      const hgt = Math.round((4 + c * 1.1 + (c % 3) * 1.5) * grow);
      for (let r = 0; r < hgt; r++) { const top = r >= hgt - 2; ctx.fillStyle = top ? C.acc : `rgba(246,241,236,${(0.12 + 0.5 * (r / 32)).toFixed(3)})`; ctx.fillRect(84 + c * 58, 1000 - r * 20, 46, 14); }
    }
    const rows: [string, string][] = [["+1", "new memory"], ["+5", "active day"], ["+50", "friend"]];
    rows.forEach(([a, b], i) => { ctx.globalAlpha = ease((t - 12 - i * 0.25) / 0.4); ctx.fillStyle = C.acc; ctx.font = D(46); ctx.fillText(a, 84 + i * 320, 400); ctx.fillStyle = C.ink; ctx.font = '600 28px "Geist"'; ctx.fillText(b, 84 + i * 320, 444); ctx.globalAlpha = 1; });
  } else {
    const k = ease((t - 14.8) / 0.4);
    ctx.globalAlpha = k;
    kicker(ctx, "FREE · NO SIGN-UP · 30 SECONDS", 84, 330, 20);
    ctx.font = D(96); ctx.fillStyle = C.ink; ctx.fillText("What does", 74, 450); ctx.fillText("ChatGPT know", 74, 550);
    ctx.fillStyle = C.acc; ctx.fillText("about you?", 74, 650);
    ctx.fillStyle = C.ink; ctx.font = '600 40px "Geist"'; ctx.fillText("unforget.fun", 84, 760);
    ctx.globalAlpha = 1;
    sphere(ctx, 900, 920, 220, t, k);
  }
}
