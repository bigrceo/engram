// X kit images, drawn with the same pixels as the site. Rendered by ops/render-og.mjs; not part of the app bundle.
import { core, kicker, logo, wrap, fonts } from "./card";

const C = { bg: "#050505", ink: "#f6f1ec", ink2: "#a39a90", acc: "#ff7657" };
const KNOT = ["......###......", ".....#...#.....", ".....#...#.....", "......#.#......", "#......#......#", ".##...#.#...##.", "...###...###..."];
const D = (p: number, w = 800) => `${w} ${p}px "Bricolage Grotesque"`;
function canvas(w: number, h: number) { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const ctx = cv.getContext("2d")!; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h); return { cv, ctx }; }
function agents(ctx: CanvasRenderingContext2D, P: [number, number, number][], spots: [number, number, string, string][], fs: number, hot = 1) {
  ctx.font = `600 ${fs}px "Geist"`;
  spots.forEach(([x, y, name, col], k) => {
    const tw = ctx.measureText(name).width;
    let best = 0, bd = 1e12;
    P.forEach((p, i) => { if (p[2] < 0.6) return; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = i; } });
    const [fx, fy] = P[best];
    for (let s = 0; s <= 16; s++) { const q = s / 16; ctx.fillStyle = `rgba(255,118,87,${(0.15 + 0.6 * q).toFixed(3)})`; ctx.fillRect(Math.round(fx + (x - fx) * q) - 2, Math.round(fy + (y - fy) * q) - 2, 4, 4); }
    const h = fs * 2.1;
    ctx.fillStyle = k === hot ? "rgba(255,118,87,0.16)" : "rgba(5,5,5,0.94)"; ctx.fillRect(x - fs * 0.6, y - h / 2, tw + fs * 2.4, h);
    ctx.strokeStyle = k === hot ? "rgba(255,118,87,0.95)" : "rgba(255,255,255,0.18)"; ctx.lineWidth = 1.5; ctx.strokeRect(x - fs * 0.6 + 0.75, y - h / 2 + 0.75, tw + fs * 2.4 - 1.5, h - 1.5);
    ctx.fillStyle = col; ctx.fillRect(x, y - fs * 0.3, fs * 0.6, fs * 0.6);
    ctx.fillStyle = C.ink; ctx.fillText(name, x + fs * 1.1, y + fs * 0.36);
  });
}
const AG: [string, string][] = [["ChatGPT", "#10a37f"], ["Claude", "#d97757"], ["Gemini", "#4f7cf3"], ["Cursor", "#cfc6bd"]];

export async function drawKit(kind: string): Promise<HTMLCanvasElement> {
  await fonts();
  if (kind === "avatar") {
    const { cv, ctx } = canvas(800, 800);
    const cell = 40, x0 = (800 - 15 * cell) / 2, y0 = (800 - 7 * cell) / 2;
    ctx.fillStyle = C.acc;
    KNOT.forEach((r, j) => [...r].forEach((ch, i) => ch === "#" && ctx.fillRect(x0 + i * cell + 3, y0 + j * cell + 3, cell - 6, cell - 6)));
    return cv;
  }
  if (kind === "banner") {
    const { cv, ctx } = canvas(1500, 500);
    const P = core(ctx, 1300, 255, 180, 11, 1400);
    agents(ctx, P, [[1090, 92, "ChatGPT", AG[0][1]], [1390, 120, "Claude", AG[1][1]], [1085, 410, "Gemini", AG[2][1]], [1375, 430, "Cursor", AG[3][1]]].map(([x, y, n, c]) => [Math.min(x as number, 1500 - 140), y, n, c]) as [number, number, string, string][], 17);
    kicker(ctx, "YOUR NOTEBOOK FOR EVERY AI", 500, 132, 14);
    ctx.font = D(56); ctx.fillStyle = C.ink; ctx.fillText("Your AI finally", 495, 198); ctx.fillText("remembers you.", 495, 254);
    ctx.fillStyle = C.acc; ctx.fillText("And pays you in stock.", 495, 310);
    return cv;
  }
  const { cv, ctx } = canvas(1600, 900);
  if (kind === "launch") {
    const P = core(ctx, 1190, 470, 300, 42, 1700);
    agents(ctx, P, [[850, 230, "ChatGPT", AG[0][1]], [1400, 260, "Claude", AG[1][1]], [820, 690, "Gemini", AG[2][1]], [1390, 740, "Cursor", AG[3][1]]], 22);
    logo(ctx, 90, 86, 4.6);
    kicker(ctx, "LIVE · FREE · NO SIGN-UP", 92, 300, 19);
    ctx.font = D(98); ctx.fillStyle = C.ink; ctx.fillText("ChatGPT forgets", 84, 410); ctx.fillText("you.", 84, 508);
    ctx.fillStyle = C.acc; ctx.fillText("Unforget", 84, 606); ctx.fillText("doesn't.", 84, 704);
    ctx.fillStyle = C.ink2; ctx.font = '500 28px "Geist"'; ctx.fillText("And it pays you in NVIDIA stock.", 92, 790);
  } else if (kind === "stock") {
    logo(ctx, 90, 86, 4.6);
    kicker(ctx, "EVERY MONDAY, MIDNIGHT NEW YORK", 92, 250, 19);
    ctx.font = D(118); ctx.fillStyle = C.ink; ctx.fillText("Use your AI.", 84, 380);
    ctx.fillStyle = C.acc; ctx.fillText("Get NVIDIA.", 84, 500);
    const rows: [string, string][] = [["+1", "every new thing in your notebook"], ["+5", "every day you use it"], ["+50", "every friend who sticks"], ["×1.5", "holding $UNFORGET"]];
    rows.forEach(([a, b], i) => { const y = 610 + i * 62; ctx.fillStyle = C.acc; ctx.font = D(44, 700); ctx.fillText(a, 92, y); ctx.fillStyle = C.ink2; ctx.font = '500 28px "Geist"'; ctx.fillText(b, 240, y - 4); });
    // pixel bars: points piling up into a share
    const base = 820, x0 = 960;
    for (let c = 0; c < 18; c++) {
      const hgt = Math.round(4 + c * 1.3 + (c % 3) * 2);
      for (let r = 0; r < hgt; r++) { const hot = r >= hgt - 2; ctx.fillStyle = hot ? C.acc : `rgba(246,241,236,${(0.12 + 0.5 * (r / 30)).toFixed(3)})`; ctx.fillRect(x0 + c * 30, base - r * 22, 22, 16); }
    }
    ctx.fillStyle = C.ink; ctx.font = '600 26px "Geist"'; ctx.fillText("points → tokenized NVDA, in your wallet", 960, 860);
  } else if (kind === "extension") {
    logo(ctx, 90, 86, 4.6);
    kicker(ctx, "NOTHING NEW TO LEARN", 92, 250, 19);
    ctx.font = D(92); ctx.fillStyle = C.ink; ctx.fillText("Keep using ChatGPT.", 84, 370);
    ctx.fillStyle = C.acc; ctx.fillText("It just knows you now.", 84, 470);
    const x = 92, y = 540, w = 1416, h = 270;
    ctx.fillStyle = "#0c0c0c"; ctx.fillRect(x, y, w, h); ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.font = '500 27px "Geist"'; ctx.fillStyle = "#ffb3a1";
    ["[About me, from my Unforget notebook]", "- I'm a nurse, I work nights twice a week", "- I run 10k every Saturday morning"].forEach((l, i) => ctx.fillText(l, x + 36, y + 62 + i * 42));
    ctx.fillStyle = C.ink; ctx.fillText("build me a meal plan for next week", x + 36, y + 228);
    ctx.fillStyle = C.acc; ctx.fillRect(x + w - 70, y + h - 70, 40, 40);
    ctx.fillStyle = C.ink2; ctx.font = '500 22px "Geist"'; ctx.fillText("ChatGPT · Claude · Gemini · Claude Desktop · Cursor", 92, 860);
  } else if (kind === "proof") {
    logo(ctx, 90, 86, 4.6);
    kicker(ctx, "LOCKED WITH YOUR KEY", 92, 250, 19);
    ctx.font = D(96); ctx.fillStyle = C.ink; ctx.fillText("We can't read it.", 84, 370);
    ctx.fillStyle = C.acc; ctx.fillText("You can check it.", 84, 470);
    ctx.fillStyle = C.ink2; ctx.font = '500 27px "Geist"';
    wrap(ctx, "Encrypted on your device. Every read logged. Every hour, a fingerprint of every write goes on Robinhood Chain. /verify rebuilds it in your browser.", 92, 560, 760, 40, 4);
    // pixel Merkle tree
    const levels = [16, 8, 4, 2, 1], baseY = 820, X0 = 960, W = 560;
    let prev: [number, number][] = [];
    levels.forEach((n, li) => {
      const y = baseY - li * 110, cur: [number, number][] = [];
      for (let i = 0; i < n; i++) cur.push([X0 + (W / n) * (i + 0.5), y]);
      if (prev.length) prev.forEach(([px, py], i) => { const [cx, cy] = cur[i >> 1]; for (let s = 0; s <= 10; s++) { const q = s / 10; ctx.fillStyle = "rgba(255,118,87,0.45)"; ctx.fillRect(px + (cx - px) * q - 2, py + (cy - py) * q - 2, 4, 4); } });
      cur.forEach(([x, y2]) => { const z = li === 4 ? 30 : 16; ctx.fillStyle = li === 4 ? C.acc : "rgba(246,241,236,0.8)"; ctx.fillRect(x - z / 2, y2 - z / 2, z, z); });
      prev = cur;
    });
    ctx.fillStyle = C.ink; ctx.font = '600 22px "Geist"'; ctx.fillText("root → Robinhood Chain, hourly", 1100, 330);
  }
  return cv;
}
