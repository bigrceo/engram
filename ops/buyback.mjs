// Buy back and burn $ENGRAM with the USDG that agents paid over x402. DRY RUN unless GO=1. Not scheduled anywhere:
// it runs only when someone runs it. It never spends ETH beyond gas and never touches more than the USDG balance
// minus KEEP_USDG.
//
//   cd ops && npm i
//   OPERATOR_KEY=0x… TOKEN=0x<$ENGRAM> [KEEP_USDG=1] [MIN_USDG=1] [SLIPPAGE_BPS=300] [GO=1] node buyback.mjs
//
// What it needs to actually run: TOKEN (the $ENGRAM contract, after the Pons launch), a little ETH on the operator
// wallet for gas (~0.0005 ETH covers many runs), USDG on the operator wallet (x402 payments land there), and
// $ENGRAM launched against USDG on Pons (an ETH pair would need an extra USDG→ETH hop, not handled here).
import { createPublicClient, createWalletClient, defineChain, encodeAbiParameters, encodeFunctionData, concatHex, formatUnits, http, parseAbi, toHex, maxUint160 } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = process.env.RPC || "https://rpc.mainnet.chain.robinhood.com";
const chain = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pc = createPublicClient({ chain, transport: http(RPC) });
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const PONS = { factory: "0x7eD598BcEf8bd9Edd8C97A195C6d13f40801EC7e", memeHook: "0xe5e702641ea86f4ae6cc3cdaed2b886f976be044" };
const V4 = { quoter: "0x8dc178efb8111bb0973dd9d722ebeff267c98f94", router: "0x8876789976decbfcbbbe364623c63652db8c0904", permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3" };
const ERC20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function allowance(address,address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"]);
const FACTORY = parseAbi(["function getLaunchedToken(address) view returns ((address token, address curve, address deployer, address creatorFeeRecipient, address pairToken, uint256 graduationThreshold, uint24 poolFee, int24 tickSpacing, uint16 creatorTaxBps, bool buybackEnabled, uint8 phase, uint256 sweptQuote, uint256 sweptTokens, uint64 sweptAt, bool exists))"]);
const CURVE = parseAbi(["function buy(uint256 quoteIn, uint256 minOut, address to) payable returns (uint256)"]);
const QUOTER = parseAbi(["function quoteExactInputSingle(((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks) poolKey, bool zeroForOne, uint128 exactAmount, bytes hookData) params) returns (uint256 amountOut, uint256 gasEstimate)"]);
const PERMIT2 = parseAbi(["function approve(address token, address spender, uint160 amount, uint48 expiration)", "function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)"]);
const ROUTER = parseAbi(["function execute(bytes commands, bytes[] inputs, uint256 deadline) payable"]);

const GO = process.env.GO === "1";
const TOKEN = (process.env.TOKEN || "").toLowerCase();
if (!process.env.OPERATOR_KEY) throw new Error("OPERATOR_KEY is required");
const account = privateKeyToAccount(process.env.OPERATOR_KEY);
const wc = createWalletClient({ account, chain, transport: http(RPC) });
const keep = BigInt(Math.round(Number(process.env.KEEP_USDG || 1) * 1e6));
const min = BigInt(Math.round(Number(process.env.MIN_USDG || 1) * 1e6));
const slip = BigInt(process.env.SLIPPAGE_BPS || 300);

const [usdg, eth] = await Promise.all([pc.readContract({ address: USDG, abi: ERC20, functionName: "balanceOf", args: [account.address] }), pc.getBalance({ address: account.address })]);
console.log(`operator ${account.address}: ${formatUnits(usdg, 6)} USDG, ${formatUnits(eth, 18)} ETH`);
// TEST_SPEND (USDG) lets a dry run quote a size the wallet does not hold yet; ignored when GO=1
const spend = !GO && process.env.TEST_SPEND ? BigInt(Math.round(Number(process.env.TEST_SPEND) * 1e6)) : usdg > keep ? usdg - keep : 0n;
if (!TOKEN) { console.log(`no TOKEN yet (set after the Pons launch). Would spend ${formatUnits(spend, 6)} USDG.`); process.exit(0); }
if (spend < min) { console.log(`nothing to do: ${formatUnits(spend, 6)} USDG available, minimum ${formatUnits(min, 6)}`); process.exit(0); }

const lt = await pc.readContract({ address: PONS.factory, abi: FACTORY, functionName: "getLaunchedToken", args: [TOKEN] });
if (!lt.exists) throw new Error("TOKEN is not a Pons launch");
if (lt.pairToken.toLowerCase() !== USDG) throw new Error(`$ENGRAM is paired with ${lt.pairToken}, not USDG: this script only buys through a USDG pair`);
const graduated = lt.phase >= 2; // Pons phases: 0 curve, 2 graduated to its Uniswap v4 pool
const before = await pc.readContract({ address: TOKEN, abi: ERC20, functionName: "balanceOf", args: [account.address] });
console.log(`$ENGRAM ${graduated ? "trades in its Uniswap v4 pool" : "is still on its Pons curve"}; spending ${formatUnits(spend, 6)} USDG`);

if (!graduated) {
  // On the curve: approve the curve, buy, then burn what arrived.
  console.log(`plan: approve ${lt.curve} → curve.buy(${spend}, minOut, operator) → transfer to ${DEAD}`);
  if (!GO) { console.log("dry run (GO=1 to send)"); process.exit(0); }
  const allow = await pc.readContract({ address: USDG, abi: ERC20, functionName: "allowance", args: [account.address, lt.curve] });
  if (allow < spend) await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: USDG, abi: ERC20, functionName: "approve", args: [lt.curve, spend] }) });
  await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: lt.curve, abi: CURVE, functionName: "buy", args: [spend, 1n, account.address] }) });
} else {
  const key = USDG < TOKEN ? { currency0: USDG, currency1: TOKEN } : { currency0: TOKEN, currency1: USDG };
  const poolKey = { ...key, fee: lt.poolFee, tickSpacing: lt.tickSpacing, hooks: PONS.memeHook };
  const zeroForOne = poolKey.currency0 === USDG;
  const { result: [out] } = await pc.simulateContract({ address: V4.quoter, abi: QUOTER, functionName: "quoteExactInputSingle", args: [{ poolKey, zeroForOne, exactAmount: spend, hookData: "0x" }] });
  const minOut = (out * (10000n - slip)) / 10000n;
  console.log(`quote: ${formatUnits(out, 18)} $ENGRAM for ${formatUnits(spend, 6)} USDG (min ${formatUnits(minOut, 18)})`);
  if (!GO) { console.log("dry run (GO=1 to send)"); process.exit(0); }
  // Permit2 approvals, then a single exact-in v4 swap through the Universal Router.
  if ((await pc.readContract({ address: USDG, abi: ERC20, functionName: "allowance", args: [account.address, V4.permit2] })) < spend)
    await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: USDG, abi: ERC20, functionName: "approve", args: [V4.permit2, 2n ** 255n] }) });
  const [p2] = await pc.readContract({ address: V4.permit2, abi: PERMIT2, functionName: "allowance", args: [account.address, USDG, V4.router] });
  if (p2 < spend) await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: V4.permit2, abi: PERMIT2, functionName: "approve", args: [USDG, V4.router, maxUint160, 2 ** 47] }) });
  const swap = encodeAbiParameters([{ type: "tuple", components: [{ name: "poolKey", type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] }, { name: "zeroForOne", type: "bool" }, { name: "amountIn", type: "uint128" }, { name: "amountOutMinimum", type: "uint128" }, { name: "hookData", type: "bytes" }] }], [{ poolKey, zeroForOne, amountIn: spend, amountOutMinimum: minOut, hookData: "0x" }]);
  const actions = concatHex([toHex(0x06, { size: 1 }), toHex(0x0c, { size: 1 }), toHex(0x0e, { size: 1 })]);
  const params = [swap, encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [USDG, spend]), encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint256" }], [TOKEN, "0x0000000000000000000000000000000000000001", 0n])];
  const input = encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], [actions, params]);
  const data = encodeFunctionData({ abi: ROUTER, functionName: "execute", args: [toHex(0x10, { size: 1 }), [input], BigInt(Math.floor(Date.now() / 1000) + 600)] });
  await pc.waitForTransactionReceipt({ hash: await wc.sendTransaction({ to: V4.router, data }) });
}
const bought = (await pc.readContract({ address: TOKEN, abi: ERC20, functionName: "balanceOf", args: [account.address] })) - before;
if (bought <= 0n) throw new Error("nothing bought");
const burn = await wc.writeContract({ address: TOKEN, abi: ERC20, functionName: "transfer", args: [DEAD, bought] });
await pc.waitForTransactionReceipt({ hash: burn });
console.log(`burned ${formatUnits(bought, 18)} $ENGRAM: ${burn}`);
