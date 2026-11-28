// Renders an HTML file (or string) to PNG with headless Chromium. node ops/render.mjs in.html out.png W H
import { chromium } from "/Users/rayane/hush-rh/node_modules/playwright-core/index.mjs";
import fs from "node:fs";
const [, , input, out, W, H] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const p = await b.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
const html = fs.existsSync(input) ? fs.readFileSync(input, "utf8") : input;
await p.setContent(html, { waitUntil: "networkidle" });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(300);
await p.screenshot({ path: out, omitBackground: false });
await b.close();
console.log("rendered", out);
