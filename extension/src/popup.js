import { SITE } from "./config.js";
const $ = (id) => document.getElementById(id);
const ask = (m) => new Promise((r) => chrome.runtime.sendMessage(m, r));
async function paint() {
  const s = await ask({ t: "status" });
  $("on").hidden = !s.linked; $("off").hidden = s.linked;
  $("count").textContent = s.count; $("auto").checked = s.auto; $("facts").checked = s.saveFacts;
}
$("open").href = $("open2").href = SITE + "/notebook";
$("auto").onchange = (e) => ask({ t: "settings", patch: { auto: e.target.checked } });
$("facts").onchange = (e) => ask({ t: "settings", patch: { saveFacts: e.target.checked } });
$("unlink").onclick = async () => { await ask({ t: "unlink" }); paint(); };
$("link").onclick = async () => { $("err").textContent = ""; const r = await ask({ t: "link", key: $("key").value }); if (r?.error) $("err").textContent = r.error === "bad key" ? "That doesn't look like a key." : r.error; paint(); };
paint();
