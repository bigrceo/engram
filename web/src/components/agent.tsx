import { A } from "../ui";
import { pixels } from "../lib/econ";
import { short } from "../lib/chain";

export function Face({ seed, size = 40 }: { seed: string; size?: number }) {
  const k = parseInt(seed.slice(-2), 16) || 0;
  return (
    <svg className="face" width={size} height={size} viewBox="-1 -1 7 7" shapeRendering="crispEdges" aria-hidden>
      {pixels(seed).map(([x, y], i) => <rect key={i} x={x} y={y} width={1} height={1} fill={(x + y + k) % 4 ? "#f6f1ec" : "var(--acc)"} opacity={(x + y + k) % 4 ? 0.8 : 1} />)}
    </svg>
  );
}

export const Who = ({ address, name }: { address: string; name?: string | null }) => <A to={`/w/${address}`} className="who">{name || short(address)}</A>;
