// node render.mjs <opener|live> <fps> [onlyFramesAt=comma seconds]  → frames/<cut>/f00000.png, then encode.swift
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
const [cut = "opener", fpsS = "30", only] = process.argv.slice(2); const fps = +fpsS;
const dir = new URL(".", import.meta.url).pathname;
const srv = createServer((q, r) => { try { const f = q.url === "/" ? "motion.html" : q.url.slice(1); r.end(readFileSync(dir + f)); } catch { r.statusCode = 404; r.end(); } }).listen(4497);
const CH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ch = spawn(CH, ["--headless=new", "--remote-debugging-port=9417", "--user-data-dir=/tmp/engram-render-" + process.pid, "--window-size=1920,1080", "--hide-scrollbars", "--force-device-scale-factor=1", "about:blank"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const tabs = await (await fetch("http://127.0.0.1:9417/json")).json();
const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = new Map();
ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id && wait.has(j.id)) { wait.get(j.id)(j); wait.delete(j.id); } };
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await cmd("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
await cmd("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await cmd("Page.navigate", { url: "http://127.0.0.1:4497/" });
await new Promise((r) => setTimeout(r, 2500));
const dur = await ev(`init(${JSON.stringify(cut)})`);
const out = dir + "frames/" + cut + "/"; rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const times = only ? only.split(",").map(Number) : Array.from({ length: Math.round(dur * fps) }, (_, i) => i / fps);
for (let i = 0; i < times.length; i++) {
  await ev(`seek(${times[i]})`);
  const shot = await cmd("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 1920, height: 1080, scale: 1 } });
  writeFileSync(out + "f" + String(i).padStart(5, "0") + ".png", Buffer.from(shot.result.data, "base64"));
}
console.log(cut, "duration", dur.toFixed(2), "frames", times.length);
ws.close(); ch.kill(); srv.close();
