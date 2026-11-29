// Renders web/src/lib/motion.ts (opening or live) frame by frame to PNGs, 1920×1080.
//   node ops/render-motion.mjs http://localhost:4078 <opening|live> <outdir> [fps]
import { chromium } from "/Users/rayane/hush-rh/node_modules/playwright-core/index.mjs";
import fs from "node:fs"; import path from "node:path";
const [, , base, variant, dir, fpsArg] = process.argv;
const fps = Number(fpsArg || 30);
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
const p = await b.newPage();
await p.goto(base + "/verify");
await p.waitForTimeout(1500);
const total = await p.evaluate(async (variant) => { const v = await import("/src/lib/motion.ts"); const d = await v.prepare(variant); const cv = document.createElement("canvas"); cv.width = v.SIZE.w; cv.height = v.SIZE.h; window.__v = { v, cv, ctx: cv.getContext("2d") }; return d; }, variant);
const n = Math.round(total * fps);
for (let i = 0; i < n; i += 8) {
  const batch = await p.evaluate(({ i, fps, n }) => { const { v, cv, ctx } = window.__v; const out = []; for (let k = i; k < Math.min(n, i + 8); k++) { v.frame(ctx, k / fps); out.push(cv.toDataURL("image/png").split(",")[1]); } return out; }, { i, fps, n });
  batch.forEach((b64, k) => fs.writeFileSync(path.join(dir, `f${String(i + k).padStart(5, "0")}.png`), Buffer.from(b64, "base64")));
}
await b.close();
console.log("frames", n, (total).toFixed(1) + "s", dir);
