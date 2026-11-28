// Unforget core. One file, zero dependencies, WebCrypto only.
// Shared by the website, the Chrome extension, the CLI/MCP server and the Worker.
//
// Your key never leaves your devices. From it we derive:
//   vault id  = sha256("unforget/id/v1:"   + key)[0..32]   who you are to the server
//   auth      = sha256("unforget/auth/v1:" + key)          proves you own the vault (server stores sha256(auth))
//   enc key   = sha256("unforget/enc/v1:"  + key)          AES-256-GCM key; the server only ever sees ciphertext

const enc = new TextEncoder();
const dec = new TextDecoder();
const B32 = "ABCDEFGHJKMNPQRSTVWXYZ0123456789"; // no I, L, O, U: nothing to misread

export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
export const sha256 = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", typeof s === "string" ? enc.encode(s) : s));
export const sha256hex = async (s) => hex(await sha256(s));
export const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
export const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
export const randomId = (n = 8) => hex(crypto.getRandomValues(new Uint8Array(n)));

/** A new key: 32 characters (160 bits), shown in 8 groups of 4. */
export function newKey() {
  const r = crypto.getRandomValues(new Uint8Array(32));
  const s = Array.from(r, (x) => B32[x & 31]).join("");
  return s.match(/.{4}/g).join("-");
}
export const normKey = (k) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const validKey = (k) => normKey(k).length === 32 && [...normKey(k)].every((c) => B32.includes(c));
export const prettyKey = (k) => normKey(k).match(/.{1,4}/g)?.join("-") ?? "";

export async function derive(key) {
  const k = normKey(key);
  if (k.length !== 32) throw new Error("A key is 32 letters and digits.");
  const [id, auth, raw] = await Promise.all([sha256hex("unforget/id/v1:" + k), sha256hex("unforget/auth/v1:" + k), sha256("unforget/enc/v1:" + k)]);
  const aes = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  return { vault: id.slice(0, 32), auth, aes };
}

/** Encrypt one memory. Output = base64url(iv || ciphertext). */
export async function seal(aes, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return b64(out);
}
export async function open(aes, blob) {
  const u = unb64(blob);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12) }, aes, u.subarray(12));
  return JSON.parse(dec.decode(pt));
}

// ---------------------------------------------------------------- memories

/** A memory: { id, text, src, t }. src = chatgpt | claude | gemini | import | paste | you | mcp | cursor */
export function memory(text, src = "you", t = Date.now()) {
  return { id: randomId(8), text: clean(text), src, t };
}
const clean = (s) => String(s).replace(/\s+/g, " ").replace(/^[-*•\d.)\s]+/, "").trim().slice(0, 280);
export const normText = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

// First-person statements that say something durable about the person (EN + FR).
const SELF = /\b(i am|i'm|im a|i was born|i have|i've got|i work|i live|i moved|i like|i love|i hate|i prefer|i always|i never|i usually|my (?:name|job|wife|husband|partner|girlfriend|boyfriend|son|daughter|kids?|dog|cat|mom|mother|dad|father|sister|brother|boss|company|startup|team|birthday|goal|budget|diet|favorite|favourite)|i'm allergic|i don't eat|i can't eat|je suis|j'ai \d|j'habite|je travaille|je vis|j'aime|je déteste|je préfère|mon (?:fils|mari|copain|chien|chat|boulot|travail|patron|frère|père)|ma (?:fille|femme|copine|mère|soeur|sœur|boîte))\b/i;
const NOISE = /(```|https?:\/\/|\{|\}|<\/?[a-z]|;\s*$|^\s*(?:hi|hello|hey|ok|thanks|merci)\b)/i;

/** Pull durable facts out of free text (one user message, or a pasted "what do you know about me" answer). */
export function extractFacts(text, { bullets = false } = {}) {
  const out = [];
  const lines = bullets ? String(text).split(/\n+/) : String(text).split(/(?<=[.!?])\s+|\n+/);
  for (const raw of lines) {
    const s = clean(raw);
    if (s.length < 12 || s.length > 220 || NOISE.test(s)) continue;
    if (bullets ? /^(here|sure|based on|from our|i know|i don't|as an ai|note|overall|let me)/i.test(s) : !SELF.test(s) || /\?\s*$/.test(s)) continue;
    const f = s.replace(/^((by the way|btw|also|and|so|oh|well|fyi|anyway|actually|just so you know|for context|pour info|au fait|sinon)[,:]?\s+)+/i, "")
      .replace(/^(you are|you're) /i, "I'm ").replace(/^you /i, "I ").replace(/^your /i, "My ");
    out.push(f[0].toUpperCase() + f.slice(1));
  }
  return out;
}

const STOP = new Set("the a an and or but of to in on for with at by from is are was were be been i me my you your it this that these those do does did can could would should will what how why when where who which there here about into than then so if not no yes just like get got make please thanks thank le la les un une des et ou de du en au aux pour avec sur dans est sont je tu il elle on nous vous ils mon ma mes ton ta tes son sa ses ce cette qui que quoi comment pourquoi".split(" "));
export const words = (s) => normText(s).split(" ").filter((w) => w.length > 2 && !STOP.has(w));

/** Rank memories for a prompt: word overlap (with a light stem), recency as tie-break. Returns the top n. */
export function relevant(memories, prompt, n = 8) {
  const q = new Set(words(prompt).map(stem));
  const scored = memories.map((m) => {
    const w = words(m.text).map(stem);
    let s = 0;
    for (const x of w) if (q.has(x)) s += 1;
    return { m, s: s / Math.sqrt(w.length + 1) + (m.pin ? 0.5 : 0) + m.t / 1e15 };
  });
  scored.sort((a, b) => b.s - a.s);
  const hits = scored.filter((x) => x.s >= 0.25).slice(0, n).map((x) => x.m);
  // Always carry a few core facts (pinned first, then the oldest: who you are rarely changes).
  const core = memories.filter((m) => m.pin).concat([...memories].sort((a, b) => a.t - b.t)).filter((m) => !hits.includes(m));
  return [...hits, ...core].slice(0, n);
}
const stem = (w) => w.replace(/(ing|ies|ied|es|s|ed|ly)$/, "");

/** The block injected at the top of a chat. Plain words, so any model understands it. */
export function contextBlock(mems) {
  if (!mems.length) return "";
  return "[About me, from my Unforget notebook. Use it when it helps, don't repeat it back.]\n" + mems.map((m) => "- " + m.text).join("\n") + "\n\n";
}

// ---------------------------------------------------------------- seals (hourly Merkle roots)
//   leaf = sha256("unforget-leaf-v1:" + vault + ":" + item + ":" + sha256(blob) + ":" + at)
//   node = sha256(0x01 || left || right) on raw 32-byte digests; an odd last node moves up unchanged.
//   memo = "UNFORGET root v1 <epoch> <root> <count>", the calldata of a 0-value self-transaction on Robinhood Chain.

export const leafOf = (vault, item, blobHash, at) => sha256hex(`unforget-leaf-v1:${vault}:${item}:${blobHash}:${at}`);
export async function nodeOf(l, r) {
  const b = new Uint8Array(65);
  b[0] = 1; b.set(unhex(l), 1); b.set(unhex(r), 33);
  return sha256hex(b);
}
export async function levels(leaves) {
  const out = [leaves];
  while (out[out.length - 1].length > 1) {
    const cur = out[out.length - 1], next = [];
    for (let i = 0; i < cur.length; i += 2) next.push(i + 1 < cur.length ? await nodeOf(cur[i], cur[i + 1]) : cur[i]);
    out.push(next);
  }
  return out;
}
export const rootOf = async (leaves) => { const l = await levels(leaves); return l[l.length - 1][0]; };
export function pathFrom(lv, index) {
  const path = [];
  let i = index;
  for (let d = 0; d < lv.length - 1; d++) {
    const sib = i % 2 ? i - 1 : i + 1;
    if (sib < lv[d].length) path.push([lv[d][sib], i % 2 ? "L" : "R"]);
    i = Math.floor(i / 2);
  }
  return path;
}
export async function rootFromPath(leaf, path) {
  let h = leaf;
  for (const [sib, side] of path) h = side === "L" ? await nodeOf(sib, h) : await nodeOf(h, sib);
  return h;
}
export const memoFor = (epoch, root, count) => `UNFORGET root v1 ${epoch} ${root} ${count}`;
export const MEMO_RE = /^UNFORGET root v1 (\d+) ([0-9a-f]{64}) (\d+)$/;
export const memoFromCalldata = (data) => { try { return dec.decode(unhex(String(data).replace(/^0x/, ""))); } catch { return ""; } };
