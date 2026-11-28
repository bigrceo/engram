# unforget.

**Your AI finally remembers you. And pays you in stock.**

ChatGPT forgets who you are every new chat. Unforget keeps one notebook of you, hands it to every AI you use, keeps it locked with your key, and pays you tokenized NVIDIA every Monday for using it. Built on Robinhood Chain.

- **Site:** https://unforget.fun (live at https://unforget.qubit-web.workers.dev)
- **X:** [@unforgetfun](https://x.com/unforgetfun)

## Use it

| Where | How |
|---|---|
| ChatGPT, Claude, Gemini | Chrome extension: [download](https://unforget.qubit-web.workers.dev/unforget-extension.zip), load unpacked, click *Connect the extension* in your notebook |
| Claude Desktop, Cursor, any MCP client | `npx -y github:bigrceo/unforget mcp` with `UNFORGET_KEY` set |
| Terminal | `npx -y github:bigrceo/unforget recall "dinner ideas"` |
| Agents | `GET/PUT /api/v1/memories`, 0.001 USDG per call over x402 |

```json
{ "mcpServers": { "unforget": { "command": "npx", "args": ["-y", "github:bigrceo/unforget", "mcp"], "env": { "UNFORGET_KEY": "XXXX-XXXX-…" } } } }
```

MCP tools: `recall`, `remember`, `list_recent`, `forget`.

## How it stays yours

- **Your key** is made on your device (32 characters, 160 bits). The server never sees it.
- **Encryption:** every memory is sealed with AES-256-GCM under `sha256("unforget/enc/v1:"+key)` before it leaves. The server stores ciphertext.
- **Journal:** every read by an app (ChatGPT, Claude, Cursor…) is logged for you. Pause any app with a switch.
- **Hourly seals:** each write leaves a fingerprint `sha256("unforget-leaf-v1:"+vault+":"+item+":"+sha256(blob)+":"+at)`. Every hour they are folded into a Merkle root and written on Robinhood Chain as `UNFORGET root v1 <hour> <root> <count>` (calldata of a 0-ETH self-transaction from the operator wallet). `/verify` and `npx -y github:bigrceo/unforget verify` rebuild the roots and read them back from the chain.

## Free stock

+1 point per new memory (25/day), +5 per active day, +50 per friend who sticks 3 days (+25 for them), ×1.5 when you hold $UNFORGET. Every Monday 00:00 New York the payout wallet's NVDA is split by points and sent to your wallet. The pot fills from $UNFORGET creator fees and agent API payments. Every transfer is public on Robinhood Chain.

## Code

```
core/       one file of crypto, fact extraction, ranking, Merkle (shared by everything below)
cli/        CLI + MCP server, zero dependencies
web/        the site (Vite + React): import → card, notebook, private chat (WebLLM), verify
worker/     Cloudflare Worker + SQLite Durable Object: API, cards, hourly seal, x402
extension/  Chrome extension (MV3) for ChatGPT, Claude, Gemini
ops/        hourly anchor + weekly NVDA split (GitHub Actions)
```

```bash
cd web && npm i && npx vite build && cd ../worker && npx wrangler dev
```

MIT.
