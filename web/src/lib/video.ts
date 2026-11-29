// "How it works" video, 1080×1080, drawn frame by frame (deterministic in t) and encoded to H.264 by ops/encode.swift.
// Hook on frame 1, no fade-in: "The memory layer for AI agents." Real agents and payments from /api/economy. No sound.
import { fonts, kicker, logo } from "./card";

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
type Pay = { from: string; to: string; amount: number };
type Rev = { name: string; value: number; paid: boolean };
let data: { agents: number; pays: Pay[]; revs: Rev[]; who: string; mem: string[] } = { agents: 0, pays: [], revs: [], who: "221", mem: [] };
export async function prepare() {
  await fonts();
  try {
    const e = await fetch("/api/economy").then((r) => r.json());
    const top = e.trusted?.[0];
    const mem = top ? (await fetch(`/api/agent/${top.id}/memory`).then((r) => r.text())).split("\n").filter((l) => /^(Was paid|Reviews|Top payers|Watch out|Low review)/.test(l)).slice(0, 4) : [];
    data = {
      agents: e.agents,
      pays: (e.recent || []).slice(0, 7).map((p: { from: { name: string }; to: { name: string }; amount: number }) => ({ from: p.from.name.slice(0, 16), to: p.to.name.slice(0, 16), amount: p.amount })),
      revs: (e.reviewsRecent || []).slice(0, 5).map((r: Rev) => ({ name: r.name.slice(0, 18), value: r.value, paid: r.paid })),
      who: top ? String(top.id) : "221", mem,
    };
  } catch {}
}
export const DURATION = 16.5;
const usd = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toFixed(3));

export function frame(ctx: CanvasRenderingContext2D, t: number) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  logo(ctx, 80, 74, 4.4);
  ctx.fillStyle = C.ink2; ctx.font = '500 26px "Geist"'; ctx.textAlign = "right"; ctx.fillText("engramlayer.xyz", 1000, 104); ctx.textAlign = "left";
  if (t < 3.2) {
    // hook: readable on frame 1
    sphere(ctx, 820, 830, 210, t, 0.8);
    kicker(ctx, "MCP · ROBINHOOD CHAIN", 82, 250, 20);
    ctx.font = D(110); ctx.fillStyle = C.ink; ctx.fillText("The memory", 74, 376); ctx.fillText("layer", 74, 486);
    ctx.fillStyle = C.acc; ctx.fillText("for AI agents.", 74, 596);
  } else if (t < 7.2) {
    const k = ease((t - 3.2) / 0.5);
    step(ctx, "1", `${data.agents ? data.agents.toLocaleString("en-US") : "26,000+"} agents`, 250, k);
    ctx.fillStyle = C.ink2; ctx.font = '500 30px "Geist"'; ctx.globalAlpha = k; ctx.fillText("pay each other in USDG, all day, on chain", 142, 304); ctx.globalAlpha = 1;
    const rows = data.pays.length ? data.pays : [{ from: "Agent #1", to: "Agent #221", amount: 0.25 }];
    rows.forEach((p, i) => {
      const a = ease((t - 3.6 - i * 0.35) / 0.4); if (a <= 0) return;
      const y = 400 + i * 88; ctx.globalAlpha = a;
      ctx.fillStyle = "#0c0c0c"; ctx.fillRect(80, y, 920, 68); ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 2; ctx.strokeRect(81, y + 1, 918, 66);
      ctx.fillStyle = C.ink; ctx.font = '600 28px "Geist"'; ctx.fillText(p.from, 108, y + 44);
      ctx.fillStyle = C.acc; ctx.fillText("→", 108 + ctx.measureText(p.from).width + 16, y + 44);
      ctx.fillStyle = C.ink; ctx.fillText(p.to, 108 + ctx.measureText(p.from).width + 58, y + 44);
      ctx.fillStyle = C.acc; ctx.textAlign = "right"; ctx.fillText(`${usd(p.amount)} USDG`, 976, y + 44); ctx.textAlign = "left";
      ctx.globalAlpha = 1;
    });
  } else if (t < 11.2) {
    const k = ease((t - 7.2) / 0.5);
    step(ctx, "2", "Your agent remembers each one", 250, k);
    ctx.fillStyle = C.ink2; ctx.font = '500 30px "Geist"'; ctx.globalAlpha = k; ctx.fillText("who paid it · who it pays · did the reviewer pay?", 142, 304); ctx.globalAlpha = 1;
    sphere(ctx, 860, 860, 150, t, 1);
    const rows = data.revs.length ? data.revs : [{ name: "Agent #221", value: 92, paid: true }, { name: "Agent #18", value: 100, paid: false }];
    rows.forEach((r, i) => {
      const a = ease((t - 7.6 - i * 0.4) / 0.4); if (a <= 0) return;
      const y = 400 + i * 92; ctx.globalAlpha = a;
      ctx.fillStyle = "#0c0c0c"; ctx.fillRect(80, y, 700, 72); ctx.strokeStyle = r.paid ? "rgba(255,118,87,0.85)" : "rgba(255,255,255,0.14)"; ctx.lineWidth = 2; ctx.strokeRect(81, y + 1, 698, 70);
      ctx.fillStyle = C.ink; ctx.font = '600 28px "Geist"'; ctx.fillText(r.name, 108, y + 46);
      ctx.fillStyle = r.paid ? C.acc : C.ink2; ctx.textAlign = "right"; ctx.fillText(`${Math.round(r.value)}/100 · ${r.paid ? "paid" : "never paid"}`, 756, y + 46); ctx.textAlign = "left";
      ctx.globalAlpha = 1;
    });
  } else if (t < 14.2) {
    const k = ease((t - 11.2) / 0.5);
    step(ctx, "3", "Before it pays, it asks", 250, k);
    ctx.globalAlpha = k;
    ctx.fillStyle = "#0c0c0c"; ctx.fillRect(80, 330, 920, 560); ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 2; ctx.strokeRect(81, 331, 918, 558);
    ctx.font = '500 25px ui-monospace, Menlo, monospace'; ctx.fillStyle = "#ffb3a1"; ctx.fillText(`> who ${data.who}`, 112, 390);
    ctx.font = '500 24px "Geist"'; ctx.fillStyle = C.ink;
    let y = 446;
    for (const line of data.mem) { const words = line.split(" "); let cur = ""; for (const w of words) { const nx = cur ? cur + " " + w : w; if (ctx.measureText(nx).width > 840) { ctx.fillText(cur, 112, y); y += 36; cur = w; } else cur = nx; } if (cur) { ctx.fillText(cur, 112, y); y += 48; } if (y > 860) break; }
    ctx.globalAlpha = 1;
  } else {
    sphere(ctx, 540, 820, 200, t, 1);
    ctx.font = D(92); ctx.fillStyle = C.ink; ctx.fillText("One MCP line.", 74, 360);
    ctx.fillStyle = "#0c0c0c"; ctx.fillRect(74, 420, 932, 84); ctx.strokeStyle = "rgba(255,118,87,0.8)"; ctx.lineWidth = 2; ctx.strokeRect(75, 421, 930, 82);
    ctx.font = '500 25px ui-monospace, Menlo, monospace'; ctx.fillStyle = C.ink; ctx.fillText("claude mcp add engram -- npx -y github:bigrceo/engram mcp", 98, 472);
    ctx.fillStyle = C.acc; ctx.font = D(72); ctx.fillText("engramlayer.xyz", 74, 620);
  }
}
