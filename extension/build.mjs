// Builds the extension into extension/dist and zips it to web/public/unforget-extension.zip.
//   SITE=https://unforget.fun node extension/build.mjs [--test]   (--test also matches http://localhost for the mock page)
import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process";
const here = path.dirname(new URL(import.meta.url).pathname);
const SITE = (process.env.SITE || "https://unforget.fun").replace(/\/$/, "");
const test = process.argv.includes("--test");
const out = path.join(here, test ? "dist-test" : "dist");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(path.join(here, "src"))) {
  let s = fs.readFileSync(path.join(here, "src", f));
  if (/\.(js|json|html)$/.test(f)) s = Buffer.from(s.toString().replaceAll("__SITE__", SITE).replaceAll("__API__", SITE));
  fs.writeFileSync(path.join(out, f), s);
}
fs.copyFileSync(path.join(here, "..", "core", "core.js"), path.join(out, "core.js"));
fs.writeFileSync(path.join(out, "config.js"), `export const SITE = ${JSON.stringify(SITE)};\nexport const API = ${JSON.stringify(SITE)};\n`);
if (test) {
  const m = JSON.parse(fs.readFileSync(path.join(out, "manifest.json")));
  m.content_scripts[0].matches.push("http://localhost/*", "http://127.0.0.1/*");
  m.host_permissions.push("http://localhost/*", "http://127.0.0.1/*");
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(m, null, 2));
} else {
  const zip = path.join(here, "..", "web", "public", "unforget-extension.zip");
  fs.rmSync(zip, { force: true });
  execSync(`cd "${out}" && zip -qr "${zip}" .`);
  console.log("zipped", zip);
}
console.log("built", out, "for", SITE);
