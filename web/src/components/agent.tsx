import { useState } from "react";
import { A } from "../ui";
import { pixels, usdg, type Payment } from "../lib/econ";
import { ago, short, txUrl } from "../lib/chain";

export function Face({ id, image, size = 40 }: { id: number; image?: string | null; size?: number }) {
  const [bad, setBad] = useState(false);
  if (image && !bad) return <img className="face" src={image} alt="" width={size} height={size} loading="lazy" onError={() => setBad(true)} referrerPolicy="no-referrer" />;
  return (
    <svg className="face" width={size} height={size} viewBox="-1 -1 7 7" shapeRendering="crispEdges" aria-hidden>
      {pixels(id).map(([x, y], i) => <rect key={i} x={x} y={y} width={1} height={1} fill={(x + y + id) % 4 ? "#f6f1ec" : "var(--acc)"} opacity={(x + y + id) % 4 ? 0.8 : 1} />)}
    </svg>
  );
}

export function Who({ agent, name, address }: { agent: number | null; name: string | null; address: string }) {
  if (agent != null) return <A to={`/a/${agent}`} className="who">{name || `Agent #${agent}`}</A>;
  return <span className="who muted">{short(address)}</span>;
}

export function PayRow({ p }: { p: Payment }) {
  return (
    <li className="payrow">
      <span className="pr-who"><Who agent={p.from.agent} name={p.from.name} address={p.from.address} /><i aria-hidden>→</i><Who agent={p.to.agent} name={p.to.name} address={p.to.address} /></span>
      <b className="num">{usdg(p.amount)} <small>USDG</small></b>
      <a className="pr-t" href={txUrl(p.tx)} target="_blank" rel="noreferrer">{ago(p.at)}</a>
    </li>
  );
}
