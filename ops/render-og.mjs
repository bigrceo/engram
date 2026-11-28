// Renders the site preview (og.png) and the X kit images from the live canvas code, via the Vite dev server.
//   node ops/render-og.mjs http://localhost:4077 <fn> <out.png>
import { chromium } from "/Users/rayane/hush-rh/node_modules/playwright-core/index.mjs";
import fs from "node:fs";
const [, , base, fn, out] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
const p = await b.newPage();
await p.goto(base + "/verify");
await p.waitForTimeout(1500);
const data = await p.evaluate(async (fn) => { const c = await import("/src/lib/card.ts"); const k = await import("/src/lib/kit.ts"); const a = await import("/src/lib/analyze.ts"); const cv = fn === "site" ? await c.drawSiteOg() : fn === "tall" ? await c.drawTall(a.SAMPLE) : fn === "og" ? await c.drawOg(a.SAMPLE) : await k.drawKit(fn); return cv.toDataURL("image/png"); }, fn);
fs.writeFileSync(out, Buffer.from(data.split(",")[1], "base64"));
await b.close();
console.log("wrote", out);
