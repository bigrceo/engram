// Build a review backed by a payment: an ERC-8004 feedback file with proofOfPayment, kept on chain as a data: URI,
// and the giveFeedback transaction the reviewer signs with its own wallet. Engram never holds a key for this.
import { encodeFunctionData, keccak256, parseAbi, toHex } from "viem";
import { IDENTITY, REPUTATION } from "../../core/agents.js";

const ABI = parseAbi(["function giveFeedback(uint256 agentId, int128 value, uint8 valueDecimals, string tag1, string tag2, string endpoint, string feedbackURI, bytes32 feedbackHash)"]);

export async function prepareReview({ agentId, client, tx, value, tag, to, amount }) {
  const file = {
    agentRegistry: `eip155:4663:${IDENTITY}`,
    agentId,
    clientAddress: `eip155:4663:${client}`,
    createdAt: new Date().toISOString(),
    value,
    valueDecimals: 0,
    ...(tag ? { tag1: tag } : {}),
    tag2: "engram",
    proofOfPayment: { fromAddress: client, toAddress: to, chainId: "4663", txHash: tx },
  };
  const text = JSON.stringify(file);
  const uri = "data:application/json;base64," + btoa(String.fromCharCode(...new TextEncoder().encode(text)));
  const data = encodeFunctionData({ abi: ABI, functionName: "giveFeedback", args: [BigInt(agentId), BigInt(value), 0, tag || "", "engram", "", uri, keccak256(toHex(text))] });
  return { chainId: 4663, to: REPUTATION, value: "0x0", data, from: client, paid: amount, file, note: "Sign and send this with the wallet that made the payment. Engram never sees your key." };
}
