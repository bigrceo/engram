// Your notebook in this browser, plus sync to the server as ciphertext.
import { derive, newKey, open, seal, validKey, prettyKey, normText } from "../../../core/core.js";

export type Mem = { id: string; text: string; src: string; t: number; pin?: boolean; deleted?: boolean; dirty?: boolean };
type State = { key: string | null; mems: Mem[]; cursor: number; ref?: string };

const LS = "unforget:v1";
const listeners = new Set<() => void>();
let state: State = load();

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(LS) || "null");
    if (s && Array.isArray(s.mems)) return s;
  } catch {}
  return { key: null, mems: [], cursor: 0 };
}
function save() {
  try { localStorage.setItem(LS, JSON.stringify(state)); } catch {}
  listeners.forEach((f) => f());
}
export const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const snapshot = () => state;
export const live = () => state.mems.filter((m) => !m.deleted);

// Referral code from ?ref=, kept until the notebook is created.
try {
  const r = new URLSearchParams(location.search).get("ref");
  if (r && /^[a-z0-9]{4,12}$/.test(r) && !state.key) { state.ref = r; save(); }
} catch {}

export function addMany(items: { text: string; src: string; t?: number }[]) {
  const seen = new Set(live().map((m) => normText(m.text)));
  let n = 0;
  for (const it of items) {
    const k = normText(it.text);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    state.mems.push({ id: hexId(), text: it.text.trim().slice(0, 280), src: it.src, t: it.t ?? Date.now(), dirty: true });
    n++;
  }
  save();
  schedule();
  return n;
}
export function edit(id: string, patch: Partial<Mem>) {
  const m = state.mems.find((x) => x.id === id);
  if (!m) return;
  Object.assign(m, patch, { dirty: true, t: patch.text ? Date.now() : m.t });
  save();
  schedule();
}
export const remove = (id: string) => edit(id, { deleted: true, text: "" });
const hexId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => x.toString(16).padStart(2, "0")).join("");

// ---------------------------------------------------------------- key + server
let keys: Awaited<ReturnType<typeof derive>> | null = null;
async function k() {
  if (!state.key) throw new Error("no key");
  return (keys ??= await derive(state.key));
}
const headers = async (app = "web") => { const d = await k(); return { "x-vault": d.vault, authorization: `Bearer ${d.auth}`, "x-app": app, "content-type": "application/json" }; };

export async function createKey() {
  const key = newKey();
  state.key = key; keys = null;
  save();
  const r = await fetch("/api/vault", { method: "POST", headers: await headers(), body: JSON.stringify({ ref: state.ref }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Could not create your notebook");
  state.mems.forEach((m) => (m.dirty = true));
  delete state.ref;
  save();
  await sync();
  return key;
}

/** Open an existing notebook on this device. Local memories are merged in. */
export async function useKey(key: string) {
  if (!validKey(key)) throw new Error("A key is 32 letters and digits, like ABCD-EFGH-…");
  const prev = state.key;
  state.key = prettyKey(key); keys = null;
  const r = await fetch("/api/vault", { method: "POST", headers: await headers(), body: "{}" });
  if (!r.ok) { state.key = prev; keys = null; throw new Error(r.status === 401 ? "That key does not open this notebook." : "Could not reach Unforget"); }
  state.cursor = 0;
  state.mems.forEach((m) => (m.dirty = true));
  save();
  await sync();
}
export function forgetDevice() {
  state = { key: null, mems: [], cursor: 0 };
  keys = null;
  save();
}

let timer: ReturnType<typeof setTimeout> | null = null;
function schedule() {
  if (!state.key) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => sync().catch(() => {}), 800);
}

let syncing: Promise<void> | null = null;
export function sync(): Promise<void> {
  if (!state.key) return Promise.resolve();
  return (syncing ??= (async () => {
    try {
      const d = await k();
      const dirty = state.mems.filter((m) => m.dirty);
      for (let i = 0; i < dirty.length; i += 200) {
        const part = dirty.slice(i, i + 200);
        const items = await Promise.all(part.map(async (m) => ({ id: m.id, deleted: !!m.deleted, blob: m.deleted ? "x" : await seal(d.aes, { text: m.text, src: m.src, t: m.t, pin: !!m.pin }) })));
        const r = await fetch("/api/items", { method: "PUT", headers: await headers(), body: JSON.stringify({ items }) });
        if (!r.ok) throw new Error("sync failed");
        part.forEach((m) => delete m.dirty);
      }
      const r = await fetch(`/api/items?since=${state.cursor}`, { headers: await headers() });
      if (r.ok) {
        const { items, now } = await r.json();
        for (const it of items as { id: string; blob: string; at: number; deleted: number }[]) {
          const mine = state.mems.find((m) => m.id === it.id);
          if (it.deleted) { if (mine) { mine.deleted = true; mine.text = ""; } continue; }
          if (mine?.dirty) continue;
          try {
            const o = await open(d.aes, it.blob);
            if (mine) Object.assign(mine, o, { deleted: false });
            else state.mems.push({ id: it.id, ...o });
          } catch {}
        }
        state.cursor = now;
      }
      state.mems = state.mems.filter((m) => !(m.deleted && !m.dirty));
      save();
    } finally {
      syncing = null;
    }
  })());
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(path, { ...init, headers: { ...(await headers()), ...(init.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j as T;
}
export const vaultId = async () => (await k()).vault;
