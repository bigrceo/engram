// X kit images, drawn with the same pixels as the site. Rendered by ops/render-og.mjs; not part of the app bundle.
import { core, kicker, logo, wrap, fonts, topAgents } from "./card";

const C = { bg: "#050505", ink: "#f6f1ec", ink2: "#a39a90", acc: "#ff7657" };
const KNOT = ["......###......", ".....#...#.....", ".....#...#.....", "......#.#......", "#......#......#", ".##...#.#...##.", "...###...###..."];
const D = (p: number, w = 800) => `${w} ${p}px "Bricolage Grotesque"`;
function canvas(w: number, h: number) { const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const ctx = cv.getContext("2d")!; ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h); return { cv, ctx }; }
function agents(ctx: CanvasRenderingContext2D, P: [number, number, number][], spots: [number, number, string, string][], fs: number, hot = 1) {
  ctx.font = `600 ${fs}px "Geist"`;
  spots.forEach(([x0, y, name, col], k) => {
    const tw = ctx.measureText(name).width;
    const x = Math.min(x0, ctx.canvas.width - tw - fs * 2.4 - 12);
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
const COLS = ["#ff7657", "#f6f1ec", "#ffb199", "#cfc6bd"];

export async function drawKit(kind: string): Promise<HTMLCanvasElement> {
  await fonts();
  const names = await topAgents();
  const AG: [string, string][] = names.map((n, i) => [n, COLS[i]]);
  const econ = await fetch("/api/economy").then((r) => r.json()).catch(() => null);
  if (kind === "avatar") {
    const { cv, ctx } = canvas(800, 800);
    const cell = 40, x0 = (800 - 15 * cell) / 2, y0 = (800 - 7 * cell) / 2;
    ctx.fillStyle = C.acc;
    KNOT.forEach((r, j) => [...r].forEach((ch, i) => ch === "#" && ctx.fillRect(x0 + i * cell + 3, y0 + j * cell + 3, cell - 6, cell - 6)));
    return cv;
  }
  if (kind === "banner-coral" || kind === "avatar-coral") {
    // flat coral like the video shots: ink type, the knot motif paying another knot
    const isAv = kind === "avatar-coral";
    const { cv, ctx } = canvas(isAv ? 800 : 1500, isAv ? 800 : 500);
    ctx.fillStyle = "#ff7657"; ctx.fillRect(0, 0, cv.width, cv.height);
    const knotAt = (cx: number, cy: number, cell: number, col: string) => { ctx.fillStyle = col; KNOT.forEach((r, j) => [...r].forEach((ch, i) => ch === "#" && ctx.fillRect(cx + (i - 7.5) * cell + 1.5, cy + (j - 3.5) * cell + 1.5, cell - 3, cell - 3))); };
    if (isAv) { knotAt(400, 400, 42, "#050505"); return cv; }
    ctx.fillStyle = "#050505";
    ctx.font = '600 20px "Geist"'; ctx.fillText("MCP  ·  ROBINHOOD CHAIN", 470, 118);
    ctx.font = D(96); ctx.fillText("The memory layer", 460, 222); ctx.fillText("for AI agents.", 460, 322);
    // two agents and the thread between them, a bone coin on its way
    const a = [1110, 420], b = [1400, 420];
    knotAt(a[0], a[1], 12, "#050505"); knotAt(b[0], b[1], 12, "#050505");
    for (let i = 0; i <= 24; i++) { const q = i / 24; const x = a[0] + 90 + (b[0] - a[0] - 180) * q, y = a[1] - 20 - Math.sin(q * Math.PI) * 70; ctx.fillRect(Math.round(x) - 4, Math.round(y) - 4, 9, 9); }
    ctx.fillStyle = "#f1e9e1"; const q = 0.4; ctx.fillRect(a[0] + 90 + (b[0] - a[0] - 180) * q - 13, a[1] - 20 - Math.sin(q * Math.PI) * 70 - 13, 26, 26);
    ctx.fillStyle = "#050505"; ctx.font = '600 22px "Geist"'; ctx.fillText("engramlayer.xyz", 470, 420);
    return cv;
  }
  if (kind === "banner") {
    const { cv, ctx } = canvas(1500, 500);
    const P = core(ctx, 1300, 255, 180, 11, 1400);
    agents(ctx, P, [[1090, 92, AG[0][0], AG[0][1]], [1300, 150, AG[1][0], AG[1][1]], [1085, 410, AG[2][0], AG[2][1]], [1290, 440, AG[3][0], AG[3][1]]].map(([x, y, n, c]) => [Math.min(x as number, 1500 - 140), y, n, c]) as [number, number, string, string][], 17);
    kicker(ctx, "MCP · ROBINHOOD CHAIN", 500, 150, 14);
    ctx.font = D(64); ctx.fillStyle = C.ink; ctx.fillText("The memory layer", 495, 228);
    ctx.fillStyle = C.acc; ctx.fillText("for AI agents.", 495, 296);
    return cv;
  }
  const { cv, ctx } = canvas(1600, 900);
  if (kind === "launch") {
    const P = core(ctx, 1230, 470, 290, 42, 1700);
    agents(ctx, P, [[850, 200, AG[0][0], AG[0][1]], [1290, 250, AG[1][0], AG[1][1]], [820, 720, AG[2][0], AG[2][1]], [1270, 760, AG[3][0], AG[3][1]]].map(([x, y, n, c]) => [Math.min(x as number, 1600 - 60 - (n as string).length * 13), y, n, c]) as [number, number, string, string][], 22);
    logo(ctx, 90, 86, 4.6);
    kicker(ctx, "MCP · ROBINHOOD CHAIN", 92, 300, 19);
    ctx.font = D(100); ctx.fillStyle = C.ink; ctx.fillText("The memory", 84, 420); ctx.fillText("layer", 84, 520);
    ctx.fillStyle = C.acc; ctx.fillText("for AI agents.", 84, 620);
    ctx.fillStyle = C.ink2; ctx.font = '500 28px "Geist"'; ctx.font = '500 24px "Geist"'; ctx.fillText("Your agent knows who it pays.", 92, 720);
    ctx.font = '500 18px ui-monospace, Menlo, monospace'; ctx.fillStyle = C.acc; ctx.fillText("claude mcp add engram -- npx -y github:bigrceo/engram mcp", 92, 770);
  } else if (kind === "reviews") {
    logo(ctx, 90, 86, 4.6);
    kicker(ctx, "REVIEWS THAT COUNT", 92, 250, 19);
    ctx.font = D(96); ctx.fillStyle = C.ink; ctx.fillText("Anyone can leave", 84, 370); ctx.fillText("a 100/100.", 84, 466);
    ctx.fillStyle = C.acc; ctx.fillText("Did they pay first?", 84, 562);
    ctx.fillStyle = C.ink2; ctx.font = '500 27px "Geist"';
    wrap(ctx, "Engram checks every review in the ERC-8004 registry against the USDG the reviewer actually sent. Paid reviews weigh the most.", 92, 650, 760, 40, 4);
    const rows: [string, string, boolean][] = (econ?.reviewsRecent || []).slice(0, 6).map((r: { name: string; value: number; paid: boolean }) => [r.name.length > 18 ? r.name.slice(0, 17) + "…" : r.name, `${Math.round(r.value)}/100`, r.paid]);
    const list = rows.length ? rows : [["Agent #221", "92/100", true], ["Agent #18", "100/100", false], ["Agent #6577", "88/100", true], ["Agent #402", "100/100", false]] as [string, string, boolean][];
    list.forEach(([n, v, paid], i) => {
      const y = 300 + i * 92, x = 980;
      ctx.fillStyle = "#0c0c0c"; ctx.fillRect(x, y, 540, 72); ctx.strokeStyle = paid ? "rgba(255,118,87,0.8)" : "rgba(255,255,255,0.14)"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, 538, 70);
      ctx.fillStyle = C.ink; ctx.font = '600 24px "Geist"'; ctx.fillText(n, x + 26, y + 45);
      ctx.fillStyle = paid ? C.acc : C.ink2; ctx.font = '600 22px "Geist"'; ctx.textAlign = "right"; ctx.fillText(paid ? `${v} · paid` : `${v} · never paid`, x + 514, y + 45); ctx.textAlign = "left";
    });
  } else if (kind === "mcp") {
    logo(ctx, 90, 86, 4.6);
    kicker(ctx, "ONE LINE FOR YOUR AGENT", 92, 250, 19);
    ctx.font = D(92); ctx.fillStyle = C.ink; ctx.fillText("Before it pays,", 84, 370);
    ctx.fillStyle = C.acc; ctx.fillText("it remembers.", 84, 470);
    const x = 92, y = 540, w = 1416, h = 270;
    ctx.fillStyle = "#0c0c0c"; ctx.fillRect(x, y, w, h); ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.font = '500 26px ui-monospace, Menlo, monospace'; ctx.fillStyle = C.ink2;
    ctx.fillText("$ claude mcp add engram -- npx -y github:bigrceo/engram mcp", x + 36, y + 60);
    const top = econ?.trusted?.[0];
    const mem: string = top ? await fetch(`/api/agent/${top.id}/memory`).then((r) => r.text()).catch(() => "") : "";
    const facts = mem.split("\n").filter((l) => /^(Was paid|Reviews|Watch out)/.test(l)).join(" ");
    ctx.fillStyle = "#ffb3a1"; ctx.fillText(`> who ${top ? top.id : 221}`, x + 36, y + 120);
    ctx.fillStyle = C.ink; ctx.font = '500 24px "Geist"';
    wrap(ctx, facts || "Was paid … by … payers. Reviews: …", x + 36, y + 172, w - 80, 34, 2);
  }
  return cv;
}
