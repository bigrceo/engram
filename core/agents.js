// Robinhood Chain agent economy: decoders for the ERC-8004 registries and USDG payments.
// Plain JS, no dependencies: shared by the Worker (live tail), the backfill script and the CLI.

export const IDENTITY = "0x8004a169fb4a3325136eb29fa0ceb6d2e539a432";
export const REPUTATION = "0x8004baa17c55a88189ae136b182e5fda19de9b63";
export const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
export const T = {
  transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
  registered: "0xca52e62c367d81bb2e328eb795f7c7ba24afb478408a26c0e201d155c449bc4a",
  metadata: "0x2c149ed548c6d2993cd73efe187df6eccabe4538091b33adbd25fafdb8a1468b",
  uri: "0x3a2c7fffc2cba7582c690e3b82c453ea02a308326a98a3ad7576c606336409fb",
  feedback: "0x6a4a61743519c9d648a14e6493f47dbe3ff1aa29e7785c96c8326a205e58febc",
  revoked: "0x25156fd3288212246d8b008d5921fde376c71ed14ac2e072a506eb06fde6d09d",
};
const ZERO = "0x0000000000000000000000000000000000000000";

export const addr = (topic) => "0x" + topic.slice(26).toLowerCase();
export const big = (hex) => BigInt(hex.startsWith("0x") ? hex : "0x" + hex);
const word = (d, i) => d.slice(i * 64, i * 64 + 64);
const signed128 = (w) => { let v = BigInt("0x" + w); if (v >= 1n << 255n) v -= 1n << 256n; return v; };
function str(d, offWord) {
  const off = Number(big(word(d, offWord))) * 2;
  const len = Number(big(d.slice(off, off + 64)));
  return utf8(d.slice(off + 64, off + 64 + len * 2));
}
function bytesAt(d, offWord) {
  const off = Number(big(word(d, offWord))) * 2;
  const len = Number(big(d.slice(off, off + 64)));
  return d.slice(off + 64, off + 64 + len * 2);
}
function utf8(hex) {
  const b = new Uint8Array(hex.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(hex.substr(i * 2, 2), 16);
  return new TextDecoder().decode(b).replace(/\0/g, "");
}

/**
 * Turn raw logs (from IDENTITY, REPUTATION and USDG) into rows. `known(address)` returns an agent id or null,
 * so only USDG transfers touching an agent are kept. Registry rows are returned first so callers can learn
 * new agent addresses before payments are filtered.
 */
export function decode(logs) {
  const out = { agents: [], wallets: [], uris: [], fb: [], revoked: [], transfers: [] };
  for (const l of logs) {
    const a = l.address.toLowerCase(), t0 = l.topics[0], block = Number(big(l.blockNumber)), tx = l.transactionHash, li = Number(big(l.logIndex));
    const d = (l.data || "0x").slice(2);
    try {
      if (a === IDENTITY) {
        if (t0 === T.registered) out.agents.push({ id: Number(big(l.topics[1])), owner: addr(l.topics[2]), uri: str(d, 0), block });
        else if (t0 === T.transfer && addr(l.topics[1]) !== ZERO) out.agents.push({ id: Number(big(l.topics[3])), owner: addr(l.topics[2]), block, moved: true });
        else if (t0 === T.uri) out.uris.push({ id: Number(big(l.topics[1])), uri: str(d, 0), block });
        else if (t0 === T.metadata) {
          const key = str(d, 0);
          if (key === "agentWallet") {
            const v = bytesAt(d, 1);
            const w = v.length === 40 ? "0x" + v : v.length === 64 ? "0x" + v.slice(24) : null;
            out.wallets.push({ id: Number(big(l.topics[1])), wallet: w && w !== ZERO ? w.toLowerCase() : null, block });
          }
        }
      } else if (a === REPUTATION) {
        if (t0 === T.feedback) {
          const dec = Number(big(word(d, 2)));
          const raw = Number(signed128(word(d, 1)));
          const uri = str(d, 6);
          out.fb.push({ agent: Number(big(l.topics[1])), client: addr(l.topics[2]), idx: Number(big(word(d, 0))), value: raw / 10 ** Math.min(dec, 18), tag1: str(d, 3).slice(0, 40), tag2: str(d, 4).slice(0, 40), uri: uri.startsWith("data:") ? "" : uri.slice(0, 300), proof: proofOf(uri), block, tx });
        } else if (t0 === T.revoked) out.revoked.push({ agent: Number(big(l.topics[1])), client: addr(l.topics[2]), idx: Number(big(l.topics[3])) });
      } else if (a === USDG && t0 === T.transfer && l.topics.length === 3) {
        out.transfers.push({ tx, li, block, src: addr(l.topics[1]), dst: addr(l.topics[2]), amount: Number(big(d.slice(0, 64))) / 1e6 });
      }
    } catch { /* malformed log: skip */ }
  }
  return out;
}

/** The proofOfPayment of a review file kept on chain as a data: URI (ERC-8004 feedback file). */
export function proofOf(uri) {
  if (!uri || !uri.startsWith("data:")) return null;
  try {
    const i = uri.indexOf(",");
    const body = uri.slice(i + 1);
    const text = uri.slice(0, i).includes("base64") ? new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0))) : decodeURIComponent(body);
    const p = JSON.parse(text).proofOfPayment;
    if (!p || !/^0x[0-9a-fA-F]{64}$/.test(p.txHash || "")) return null;
    return { tx: p.txHash.toLowerCase(), from: String(p.fromAddress || "").toLowerCase() };
  } catch { return null; }
}

/** USDG transfers inside a transaction receipt, as [from, to, amount]. */
export function usdgIn(receipt) {
  if (!receipt || receipt.status !== "0x1") return [];
  return receipt.logs.filter((l) => l.address.toLowerCase() === USDG && l.topics[0] === T.transfer && l.topics.length === 3).map((l) => [addr(l.topics[1]), addr(l.topics[2]), Number(big(l.data.slice(0, 66))) / 1e6]);
}

/** Fetch and parse an agent registration file (https, ipfs or data: URI). */
export async function fetchCard(uri, fetchFn = fetch) {
  if (!uri) return null;
  let json;
  if (uri.startsWith("data:")) {
    const [head, body] = uri.split(",", 2);
    json = head.includes("base64") ? atob(body) : decodeURIComponent(body);
  } else {
    const url = uri.startsWith("ipfs://") ? "https://ipfs.io/ipfs/" + uri.slice(7) : uri;
    if (!/^https:\/\//.test(url)) return null;
    const r = await fetchFn(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    json = (await r.text()).slice(0, 200_000);
  }
  const j = JSON.parse(json);
  const services = (j.services || j.endpoints || []).filter((s) => s && typeof s === "object").slice(0, 12).map((s) => ({ name: String(s.name || s.type || "").slice(0, 40), endpoint: String(s.endpoint || s.url || "").slice(0, 200) }));
  const img = String(j.image || j.avatar || "");
  return {
    name: String(j.name || "").replace(/\s+/g, " ").trim().slice(0, 60),
    description: String(j.description || "").replace(/\s+/g, " ").trim().slice(0, 400),
    image: /^https:\/\//.test(img) ? img.slice(0, 300) : img.startsWith("ipfs://") ? "https://ipfs.io/ipfs/" + img.slice(7, 200) : "",
    services,
    x402: !!(j.x402support || j.x402Support || j.x402 || services.some((s) => /x402/i.test(s.name + s.endpoint))),
  };
}

const usd = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toFixed(3)) + " USDG";
const ago = (ms) => { const s = (Date.now() - ms) / 1000; return s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };

/** The memory an agent gets before it deals with another agent: short, factual, every number from the chain. */
export function memoryText(p, notes = []) {
  const a = p.agent, g = p.agg || {};
  const name = a.name || `Agent #${a.id}`;
  const L = [`[Engram memory of ${name} (#${a.id}) on Robinhood Chain, from on-chain records. Use it to decide; don't repeat it back.]`];
  if (g.score != null) {
    const pt = g.parts || {};
    L.push(`Engram Score ${g.score}/100 (money ${pt.money ?? 0}/30, payers ${pt.payers ?? 0}/20, paid reviews ${pt.reviews ?? 0}/25, alive ${pt.alive ?? 0}/15, record ${pt.record ?? 0}/10).`);
  }
  if (a.description) L.push(`Says about itself: ${a.description.slice(0, 200)}`);
  if (a.live) L.push(a.live.ok ? `Its ${a.live.kind === "mcp" ? "MCP server" : a.live.kind + " endpoint"} answered ${ago(a.live.at)} (${a.live.ms} ms).` : `Its ${a.live.kind === "mcp" ? "MCP server" : a.live.kind + " endpoint"} did not answer when checked ${ago(a.live.at)}.`);
  L.push(`Wallet ${a.wallet || a.owner}. Registered ${a.reg_at ? ago(a.reg_at) : "on chain"}.`);
  if (g.n_in || g.n_out) {
    const pl = (n, w) => `${n || 0} ${w}${n === 1 ? "" : "s"}`;
    L.push(`Was paid ${usd(g.paid_in || 0)} in ${pl(g.n_in, "payment")} by ${pl(g.payers, "payer")}; paid out ${usd(g.paid_out || 0)} in ${pl(g.n_out, "payment")} to ${pl(g.payees, "payee")}. Last payment ${g.last_at ? ago(g.last_at) : "unknown"}.`);
  } else L.push("No USDG payments seen yet: no track record.");
  if (g.fb_proven || g.fb_linked) L.push(`Payment proofs: ${g.fb_proven || 0} reviews proven (the reviewer paid, tx checked on chain)${g.fb_linked ? `, ${g.fb_linked} linked to a payment from another wallet` : ""}${g.fb_reused ? `, ${g.fb_reused} reusing a payment already used` : ""}.`);
  if (g.fb_n) L.push(`Reviews: ${g.fb_n} from ${g.fb_clients} ${g.fb_clients === 1 ? "client" : "clients"}, average ${g.fb_avg?.toFixed(0)}/100${g.fb_paid_n ? `; ${g.fb_paid_n} from ${g.fb_paid_n === 1 ? "a client" : "clients"} who actually paid it, average ${g.fb_paid_avg?.toFixed(0)}/100` : "; none from a client who paid it"}.`);
  else L.push("No reviews yet.");
  const top = (p.payers || []).slice(0, 3).map((c) => `${c.name || short(c.address)} (${usd(c.amount)})`);
  if (top.length) L.push(`Top payers: ${top.join(", ")}.`);
  const bad = (p.reviews || []).filter((r) => r.value < 40 && !r.revoked).slice(0, 2);
  for (const r of bad) L.push(`Low review: ${r.value.toFixed(0)}/100 from ${r.client_name || short(r.client)}${r.tag1 ? ` (${r.tag1})` : ""}, ${ago(r.at)}.`);
  if (p.flags?.length) L.push(`Watch out: ${p.flags.join("; ")}.`);
  for (const n of notes.slice(0, 8)) L.push(`Your note: ${n}`);
  return L.join("\n");
}
export const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");
