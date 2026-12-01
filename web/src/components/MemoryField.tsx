// Hero: a field of real Hyperliquid wallets. An agent (the knot) reads them one by one: a coral thread runs to the wallet,
// its memory appears beside it, and the wallet keeps a faint trace. Hover any square to read it yourself, click to open it.
import { useEffect, useRef } from "react";
import { go } from "../ui";
import { snap, usd, type Live, type Row } from "../lib/econ";

type Node = { id: string; known: boolean; loading?: boolean; x: number; y: number; s: number; score: number | null; pnl: number | null; liq: number; name: string; ph: number; seen: number };
const KNOT = ["......###......", ".....#...#.....", ".....#...#.....", "......#.#......", "#......#......#", ".##...#.#...##.", "...###...###..."];
function rng(seed: number) { let x = seed >>> 0 || 1; return () => ((x ^= x << 13), (x ^= x >>> 17), (x ^= x << 5), (x >>> 0) / 4294967296); }

export function MemoryField({ height = 560 }: { height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext("2d")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, dpr = 1, raf = 0, nodes: Node[] = [];
    const rows = snap<{ agents: Row[] }>("/api/agents")?.agents ?? [];
    const tape = snap<Live>("/api/live");
    const known = new Map(rows.map((r) => [r.address, r]));
    const ids = [...rows.map((r) => r.address), ...tape?.graph?.nodes?.map((n) => n.id) ?? []];
    const uniq = [...new Set(ids)].slice(0, 90);
    const layout = () => {
      const r = c.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
      W = r.width; H = r.height; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const rand = rng(7);
      const placed: Node[] = [];
      for (const id of uniq) {
        const k = known.get(id);
        let x = 0, y = 0, tries = 0;
        do { x = 70 + rand() * (W - 120); y = 40 + rand() * (H - 90); tries++; } while (tries < 40 && (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 46) || Math.hypot(x - 70, y - H / 2) < 90));
        const s = k ? 9 + Math.min(9, Math.log10(1 + Math.abs(k.volume)) * 1.1) : 4 + rand() * 4;
        placed.push({ id, known: !!k, x, y, s, score: k?.score ?? null, pnl: k ? k.pnlAll : null, liq: k?.liquidations ?? 0, name: k?.name || `${id.slice(0, 6)}…${id.slice(-4)}`, ph: rand() * 6.28, seen: 0 });
      }
      nodes = placed;
    };
    layout();
    const scored = () => nodes.filter((n) => n.score != null);
    let target: Node | null = null, since = 0, hover: Node | null = null, mx = -1, my = -1, order = 0;
    const pick = (t: number) => { const s = scored(); if (!s.length) return; target = s[order++ % s.length]; since = t; };
    const agent = () => ({ x: 70, y: H / 2 });
    const onMove = (e: PointerEvent) => { const r = c.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; let best: Node | null = null, bd = 34; for (const n of nodes) { const d = Math.hypot(n.x - mx, n.y - my); if (d < bd) { bd = d; best = n; } } if (best !== hover) { hover = best; if (best) { target = best; since = performance.now(); read(best); } } c.style.cursor = best ? "pointer" : "default"; };
    const read = (n: Node) => {
      if (n.known || n.loading) return; n.loading = true;
      fetch(`/api/wallet/${n.id}`).then((r) => r.json()).then((c) => { n.known = true; n.score = c.score; n.pnl = c.score == null ? null : c.pnlAll; n.liq = c.liquidations?.length ?? 0; }).catch(() => { n.loading = false; });
    };
    const onLeave = () => { hover = null; mx = my = -1; };
    const onClick = () => hover && go(`/w/${hover.id}`);
    c.addEventListener("pointermove", onMove); c.addEventListener("pointerleave", onLeave); c.addEventListener("click", onClick);
    const ro = new ResizeObserver(() => layout()); ro.observe(c);

    const frame = (now: number) => {
      const t = now / 1000;
      if (!hover && (!target || now - since > 3200)) pick(now);
      ctx.clearRect(0, 0, W, H);
      // faint grid of dots
      ctx.fillStyle = "rgba(246,241,236,0.05)";
      for (let x = 12; x < W; x += 28) for (let y = 12; y < H; y += 28) ctx.fillRect(x, y, 1.5, 1.5);
      const a = agent();
      const p = target ? Math.min(1, (now - since) / 700) : 0;
      // thread from the agent to the wallet it is reading
      if (target) {
        const e = 1 - Math.pow(1 - p, 3);
        const tx = a.x + (target.x - a.x) * e, ty = a.y + (target.y - a.y) * e;
        const cx = (a.x + tx) / 2, cy = Math.min(a.y, ty) - 60;
        ctx.strokeStyle = "rgba(255,118,87,0.85)"; ctx.lineWidth = 1.5; ctx.setLineDash([3, 5]); ctx.lineDashOffset = -t * 30;
        ctx.beginPath(); ctx.moveTo(a.x + 22, a.y); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke(); ctx.setLineDash([]);
        if (p >= 1) target.seen = now;
      }
      // wallets
      for (const n of nodes) {
        const dx = reduce ? 0 : Math.sin(t * 0.6 + n.ph) * 2.5, dy = reduce ? 0 : Math.cos(t * 0.5 + n.ph) * 2.5;
        const x = n.x + dx, y = n.y + dy;
        const isT = n === target;
        const fresh = n.seen ? Math.max(0, 1 - (now - n.seen) / 9000) : 0;
        if (n.score == null) ctx.fillStyle = "rgba(246,241,236,0.22)";
        else { const k = n.score / 100; ctx.fillStyle = `rgba(255,${Math.round(118 + 90 * (1 - k))},${Math.round(87 + 120 * (1 - k))},${0.55 + k * 0.45})`; }
        const s = n.s * (isT ? 1.25 : 1);
        ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.round(s), Math.round(s));
        if (fresh > 0 || isT) { ctx.strokeStyle = `rgba(255,118,87,${isT ? 0.9 : fresh * 0.5})`; ctx.lineWidth = 1; const r = s / 2 + 6 + (isT ? Math.sin(t * 5) * 2 : 0); ctx.strokeRect(Math.round(x - r), Math.round(y - r), Math.round(r * 2), Math.round(r * 2)); }
      }
      // the agent: the knot
      const cell = 4.2;
      ctx.fillStyle = "#ff7657";
      KNOT.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch === "#") ctx.fillRect(Math.round(a.x - 7.5 * cell + xx * cell), Math.round(a.y - 3.5 * cell + yy * cell + (reduce ? 0 : Math.sin(t * 3 + xx * 0.5) * 1.2)), cell - 0.6, cell - 0.6); }));
      ctx.font = "600 10.5px Inter, sans-serif"; ctx.fillStyle = "rgba(246,241,236,0.5)"; ctx.textAlign = "center";
      ctx.fillText("YOUR AGENT", a.x, a.y + 34);
      // memory of the wallet being read
      if (target && p >= 1) {
        const q = Math.min(1, (now - since - 700) / 350);
        if (q > 0) {
          const lines = [target.name, !target.known ? "reading its memory…" : target.score != null ? `Engram Score ${target.score}/100` : "never traded on Hyperliquid", target.pnl != null ? `${usd(target.pnl)} all-time PnL` : "", target.liq ? `liquidated ${target.liq}×` : target.score != null ? "never liquidated" : ""].filter(Boolean);
          const bw = 210, bh = 22 + lines.length * 21;
          let bx = target.x + 22, by = target.y - bh / 2;
          if (bx + bw > W - 6) bx = target.x - 22 - bw;
          if (bx < 130) { bx = Math.max(130, Math.min(W - bw - 6, target.x - bw / 2)); by = target.y > H / 2 ? target.y - bh - 22 : target.y + 22; }
          by = Math.max(6, Math.min(H - bh - 6, by));
          ctx.globalAlpha = q;
          ctx.fillStyle = "rgba(10,10,10,0.94)"; ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = "rgba(255,118,87,0.5)"; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
          ctx.textAlign = "left";
          lines.forEach((l, i) => { ctx.font = i === 0 ? "700 15px 'Space Grotesk', sans-serif" : "500 13px Inter, sans-serif"; ctx.fillStyle = i === 0 ? "#f6f1ec" : /liquidated \d/.test(l) || l.startsWith("-$") ? "#ff8a73" : "rgba(246,241,236,0.72)"; ctx.fillText(l, bx + 12, by + 25 + i * 21); });
          ctx.globalAlpha = 1;
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); c.removeEventListener("pointermove", onMove); c.removeEventListener("pointerleave", onLeave); c.removeEventListener("click", onClick); };
  }, []);
  return <canvas ref={ref} className="mfield" style={{ width: "100%", height, display: "block" }} aria-label="Wallets on Hyperliquid read by an agent. Hover a square to read it, click to open its memory." />;
}
