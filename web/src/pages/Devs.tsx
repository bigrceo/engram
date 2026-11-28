import { useState } from "react";
import { useVault } from "../ui";

function Code({ children }: { children: string }) {
  const [c, setC] = useState(false);
  return <div className="code">{children}<button className="copy" onClick={() => { navigator.clipboard.writeText(children); setC(true); setTimeout(() => setC(false), 1400); }}>{c ? "Copied" : "Copy"}</button></div>;
}

export function Devs() {
  const v = useVault();
  const key = v.key || "YOUR-UNFORGET-KEY";
  const cfg = JSON.stringify({ mcpServers: { unforget: { command: "npx", args: ["-y", "github:bigrceo/unforget", "mcp"], env: { UNFORGET_KEY: key } } } }, null, 2);
  return (
    <main className="wrap page">
      <p className="kicker">For devs and agents</p>
      <h1 className="display">One memory, <em>every tool.</em></h1>
      <p className="lead" style={{ marginBottom: 48 }}>Same notebook, same key, same encryption. The CLI and the MCP server are one file with zero dependencies. They decrypt on your machine, rank memories locally and write back what you tell them. Every read lands in the owner's journal.</p>

      <div className="devs">
        <div>
          <h3 className="display">Claude Desktop</h3>
          <p>Settings, Developer, Edit config. Paste this, restart Claude. {v.key ? "Your key is already filled in." : "Put your key in."}</p>
          <Code>{cfg}</Code>
        </div>
        <div>
          <h3 className="display">Cursor</h3>
          <p>Settings, MCP, Add new server. Same block in <code>~/.cursor/mcp.json</code>. Add <code>"--app", "cursor"</code> to the args so your journal says Cursor.</p>
          <Code>{`npx -y github:bigrceo/unforget mcp --app cursor`}</Code>
        </div>
        <div>
          <h3 className="display">Terminal</h3>
          <p>Read, add and check from the shell.</p>
          <Code>{`export UNFORGET_KEY=${key}
npx -y github:bigrceo/unforget recall "dinner ideas"
npx -y github:bigrceo/unforget remember "I moved to Lyon"
npx -y github:bigrceo/unforget verify`}</Code>
        </div>
      </div>

      <h3 className="display" style={{ margin: "72px 0 12px" }}>MCP tools</h3>
      <table className="ledger">
        <thead><tr><th>Tool</th><th>What it does</th></tr></thead>
        <tbody>
          <tr><td>recall</td><td>The memories most relevant to a question, decrypted locally.</td></tr>
          <tr><td>remember</td><td>Adds a fact to the notebook (encrypted before it leaves).</td></tr>
          <tr><td>list_recent</td><td>The latest memories, newest first.</td></tr>
          <tr><td>forget</td><td>Removes a memory by id.</td></tr>
        </tbody>
      </table>

      <h3 className="display" id="api" style={{ margin: "72px 0 12px" }}>Agent API, paid per call</h3>
      <p className="muted" style={{ maxWidth: 760 }}>Agents get their own encrypted memory without an account. Each call costs 0.001 USDG on Robinhood Chain over x402: the agent signs a USDG authorization (EIP-3009, no gas), we check it against the chain, serve the call and settle in batches. That money fills the Monday NVDA pot for people.</p>
      <Code>{`# 1. Without payment you get the 402 terms (payTo, asset, amount)
curl -i ${location.origin}/api/v1/memories \\
  -H "x-vault: <sha256('unforget/id/v1:'+KEY) first 32 hex>" \\
  -H "authorization: Bearer <sha256('unforget/auth/v1:'+KEY)>"

# 2. Retry with X-PAYMENT: base64 JSON of a signed USDG transferWithAuthorization
#    (standard x402 "exact" scheme, so any x402 client library works)
#    GET reads your encrypted items, PUT {"items":[{"id","blob"}]} stores them.`}</Code>
      <p className="muted small" style={{ marginTop: 12 }}>Payment terms: scheme <code>exact</code>, asset USDG <code>0x5fc5…d168</code> (EIP-712 domain “Global Dollar” v1), chain 4663, 0.001 USDG per call. Plain-text docs for agents: <a className="link" href="/llms.txt">/llms.txt</a>.</p>

      <h3 className="display" style={{ margin: "72px 0 12px" }}>Open source</h3>
      <p className="muted">Website, Worker, extension, CLI and the shared crypto: <a className="link" href="https://github.com/bigrceo/unforget" target="_blank" rel="noreferrer">github.com/bigrceo/unforget</a>.</p>
    </main>
  );
}
