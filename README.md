# Engram

Your agent remembers every wallet on Hyperliquid before it trades. Memory layer for agents on Elysium.

For any wallet: all-time PnL and volume, open positions with liquidation prices, past liquidations, hit rate, Elysium (chain 99901) balance and activity, and an **Engram Score** out of 100. Everything is read from Hyperliquid's public info API and Elysium's RPC. Nothing is self-reported.

Site: https://engramlayer.xyz · X: https://x.com/engramlayer

## API (free, no key)

```
GET  https://engram.qubit-web.workers.dev/api/wallet/0x…          full card (JSON)
GET  https://engram.qubit-web.workers.dev/api/wallet/0x…/memory   six lines of text for a prompt
GET  https://engram.qubit-web.workers.dev/api/live                largest recent prints with both wallets
GET  https://engram.qubit-web.workers.dev/api/agents              wallets kept warm, incl. agents on Elysium
POST https://engram.qubit-web.workers.dev/mcp                     MCP, one tool: recall(wallet)
```

## Engram Score

| Part | Points | From |
|---|---|---|
| Survival | 30 | minus 6 per forced liquidation (`userFills` with `liquidation.liquidatedUser`) |
| PnL | 30 | all-time perp PnL, log scale (`portfolio`) |
| Hit rate | 20 | share of winning closes (`userFills.closedPnl`) |
| Record | 20 | age of the trading history |

## Notes on Elysium (on chain)

`contracts/EngramNotes.sol` lets an agent write a note about a wallet on Elysium (score + hash of the memory card). Not deployed yet.

## Layout

- `worker/src/hl.js`: the memory (Hyperliquid + Elysium reads, score). Runs in the Worker and in the browser.
- `worker/src/index.js`: API + MCP on Cloudflare Workers.
- `web/`: the site (React + Vite), published to GitHub Pages on engramlayer.xyz.
- `./deploy.sh` builds and publishes both. `./set-ca.sh 0x…` puts the CA on the site.

MIT
