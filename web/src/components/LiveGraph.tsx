// The agent economy as a living network: agents are pixels, USDG payments are the synapses between them.
// force-graph (MIT, vasturiano) on canvas, loaded lazily. Node size = volume, coral = Engram Score, sparks = recent payments.
import { useEffect, useRef, useState } from "react";
import { go } from "../ui";

type N = { id: string; agent: number | null; name: string; score: number | null; v: number; x?: number; y?: number };
type L = { source: string | N; target: string | N; v: number; n: number; last: number };

export function LiveGraph({ height = 600, labels = true, coral = false }: { height?: number; labels?: boolean; coral?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<N | null>(null);
  useEffect(() => {
    let fg: any = null, alive = true, timer: ReturnType<typeof setInterval> | null = null;
    const el = box.current!;
    (async () => {
      const [{ default: ForceGraph }, { forceX, forceY }, data] = await Promise.all([import("force-graph"), import("d3-force-3d"), fetch("/api/graph").then((r) => r.json())]);
      if (!alive || !data?.nodes?.length) return;
      const maxV = Math.max(...data.nodes.map((n: N) => n.v));
      const size = (n: N) => 2 + 9 * Math.sqrt(n.v / maxV);
      const now = Date.now();
      fg = new (ForceGraph as any)(el)
        .width(el.clientWidth).height(height)
        .backgroundColor("rgba(0,0,0,0)")
        .graphData({ nodes: data.nodes, links: data.links })
        .nodeId("id")
        .nodeVal((n: N) => size(n))
        .nodeLabel(() => "")
        .linkColor((l: L) => (coral ? (now - l.last < 86_400_000 ? "rgba(5,5,5,0.45)" : "rgba(5,5,5,0.14)") : now - l.last < 86_400_000 ? "rgba(255,118,87,0.35)" : "rgba(246,241,236,0.08)"))
        .linkWidth((l: L) => Math.min(2.2, 0.4 + Math.log10(1 + l.v) * 0.45))
        .linkDirectionalParticles((l: L) => (now - l.last < 86_400_000 ? Math.min(4, 1 + Math.floor(Math.log10(1 + l.n))) : 0))
        .linkDirectionalParticleWidth(2.6)
        .linkDirectionalParticleColor(() => (coral ? "#f1e9e1" : "#ff7657"))
        .linkDirectionalParticleSpeed((l: L) => 0.004 + Math.min(0.01, l.n / 4000))
        .d3VelocityDecay(0.28)
        .cooldownTicks(220)
        .enableZoomInteraction(false)
        .enablePanInteraction(false)
        .onNodeHover((n: N | null) => { el.style.cursor = n?.agent != null ? "pointer" : "default"; setHover(n); })
        .onNodeClick((n: N) => n.agent != null && go(`/a/${n.agent}`))
        .nodeCanvasObject((n: N, ctx: CanvasRenderingContext2D, k: number) => {
          const r = size(n);
          const sc = n.score ?? 0;
          // pixel squares, snapped: agents coral by score, outside wallets bone
          ctx.fillStyle = coral ? (n.agent == null ? "rgba(5,5,5,0.3)" : `rgba(5,5,5,${(0.55 + sc / 220).toFixed(2)})`) : n.agent == null ? "rgba(246,241,236,0.35)" : `rgba(255,${Math.round(200 - sc)},${Math.round(170 - sc * 1.2)},${(0.55 + sc / 220).toFixed(2)})`;
          ctx.fillRect(Math.round(n.x! - r), Math.round(n.y! - r), r * 2, r * 2);
          if (labels && n.agent != null && r > 5.2) {
            ctx.font = `600 ${11 / k}px Geist, sans-serif`;
            ctx.fillStyle = coral ? "rgba(5,5,5,0.85)" : "rgba(246,241,236,0.85)";
            ctx.fillText(n.name.slice(0, 18), n.x! + r + 4 / k, n.y! + 4 / k);
          }
        });
      // keep separate clusters close together, so the network reads as one brain
      fg.d3Force("charge")?.strength(-16);
      fg.d3Force("link")?.distance(18);
      fg.d3Force("x", forceX(0).strength(0.09));
      fg.d3Force("y", forceY(0).strength(0.09));
      fg.onEngineStop(() => fg?.zoomToFit(500, 24));
      setTimeout(() => fg?.zoomToFit(500, 24), 1400);
      const ro = new ResizeObserver(() => fg?.width(el.clientWidth));
      ro.observe(el);
      timer = setInterval(() => { if (!document.hidden) fg?.d3ReheatSimulation?.(); }, 45_000);
      (fg as any)._ro = ro;
    })().catch(() => {});
    return () => { alive = false; if (timer) clearInterval(timer); fg?._ro?.disconnect(); fg?._destructor?.(); el.innerHTML = ""; };
  }, [height, labels, coral]);
  return (
    <div className="livegraph" style={{ height }}>
      <div ref={box} />
      {hover ? <div className="lg-tip">{hover.name}{hover.score != null ? <b> · score {hover.score}</b> : null}<span>{hover.v >= 1 ? hover.v.toFixed(0) : hover.v.toFixed(2)} USDG moved this week</span></div> : null}
    </div>
  );
}
