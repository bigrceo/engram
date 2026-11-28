import { A } from "../ui";

export function CardPage({ id }: { id: string }) {
  return (
    <main className="wrap page">
      <div className="result" style={{ marginTop: 0 }}>
        <img className="card" src={`/c/${id}.png`} alt="What their AI knows about them" />
        <div>
          <p className="kicker">Somebody's AI, figured out</p>
          <h1 className="display" style={{ fontSize: "clamp(40px,5vw,68px)" }}>What does yours <em>know about you?</em></h1>
          <p className="lead" style={{ margin: "18px 0 30px" }}>Get your card in thirty seconds. It's read inside your browser, nothing is uploaded. Then keep everything in a notebook every AI can read, and earn free NVIDIA stock for using it.</p>
          <A to="/#know" className="btn red">Make my card</A>
        </div>
      </div>
    </main>
  );
}
