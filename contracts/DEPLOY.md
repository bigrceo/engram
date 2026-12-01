# Deploy EngramNotes on Elysium (not done: needs Rayane's go)

```
forge create contracts/EngramNotes.sol:EngramNotes --rpc-url https://rpc.elysium.kinetiq.xyz --chain 99901 --private-key $DEPLOYER_KEY --broadcast
```
Needs a few cents of HYPE on Elysium for gas. After deploy, put the address in `worker/src/hl.js` (`NOTES`) and read notes with
`eth_getLogs({ address: NOTES, topics: [keccak256("Note(address,address,uint8,bytes32,string)"), null, <wallet padded>] })`, ≤2000 blocks per call.
