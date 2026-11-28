// Renders web/src/lib/video.ts frame by frame to PNGs. node ops/render-video.mjs http://localhost:4077 <outdir> [fps]
import { chromium } from "/Users/rayane/hush-rh/node_modules/playwright-core/index.mjs";
import fs from "node:fs"; import path from "node:path";
const [, , base, dir, fpsArg] = process.argv;
const fps = Number(fpsArg || 30);
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
const p = await b.newPage();
await p.goto(base + "/verify");
await p.waitForTimeout(1500);
const total = await p.evaluate(async () => { const v = await import("/src/lib/video.ts"); await v.prepare(); const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1080; window.__v = { v, cv, ctx: cv.getContext("2d") }; return v.DURATION; });
const n = Math.round(total * fps);
for (let i = 0; i < n; i += 10) {
  const batch = await p.evaluate(({ i, fps, n }) => { const { v, cv, ctx } = window.__v; const out = []; for (let k = i; k < Math.min(n, i + 10); k++) { v.frame(ctx, k / fps); out.push(cv.toDataURL("image/png").split(",")[1]); } return out; }, { i, fps, n });
  batch.forEach((b64, k) => fs.writeFileSync(path.join(dir, `f${String(i + k).padStart(5, "0")}.png`), Buffer.from(b64, "base64")));
}
await b.close();
console.log("frames", n, dir);
