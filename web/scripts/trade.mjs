// Buys the cause's coin and sells half, so that trading tax reaches the vault. Testnet money.
//
//   npm run trade -- 0xSaleAddress
import {pathToFileURL} from "node:url";
import {createPublicClient, createWalletClient, http, parseAbi, parseEther} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {bscTestnet} from "viem/chains";
import {launcherAbi, usdAbi} from "../src/abi.ts";
import {DEFAULT_RPC_URL, ROUTER, TEST_USD} from "../src/deployment.ts";
import {readEnv} from "./env.mjs";

const routerAbi = parseAbi(["function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)"]);
const taxAbi = parseAbi(["function taxProcessor() view returns (address)", "function marketQuoteBalance() view returns (uint256)", "function dispatch()"]);
const gasPrice = 100_000_000n;

export async function trade({rpc, key, launcher, amount = parseEther("2000"), log = console.log}) {
  const transport = http(rpc);
  const client = createPublicClient({chain: bscTestnet, transport});
  const account = privateKeyToAccount(key);
  const wallet = createWalletClient({account, chain: bscTestnet, transport});
  const send = async (label, request) => {
    const gas = ((await client.estimateContractGas({...request, account, gasPrice})) * 13n) / 10n;
    const hash = await wallet.writeContract({...request, gas, gasPrice});
    if ((await client.waitForTransactionReceipt({hash})).status !== "success") throw new Error(`${label} failed: ${hash}`);
    log(`${label.padEnd(14)} ${hash}`);
  };
  const token = await client.readContract({address: launcher, abi: launcherAbi, functionName: "token"});
  const usd = {address: TEST_USD, abi: usdAbi};
  const coin = {address: token, abi: usdAbi};
  const swap = (label, from, to, value) => send(label, {address: ROUTER, abi: routerAbi,
    functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
    args: [value, 0n, [from, to], account.address, BigInt(Math.floor(Date.now() / 1000) + 86400)]});

  await send("test money", {...usd, functionName: "mint", args: [account.address, amount]});
  await send("approve USD", {...usd, functionName: "approve", args: [ROUTER, amount]});
  const before = await client.readContract({...coin, functionName: "balanceOf", args: [account.address]});
  await swap("buy", TEST_USD, token, amount);
  const bought = (await client.readContract({...coin, functionName: "balanceOf", args: [account.address]})) - before;
  await send("approve coin", {...coin, functionName: "approve", args: [ROUTER, bought / 2n]});
  await swap("sell half", token, TEST_USD, bought / 2n);

  // Flap's keeper usually pays the vault within seconds. If the tax is still waiting, anyone may pay it in.
  const processor = await client.readContract({address: token, abi: taxAbi, functionName: "taxProcessor"});
  if ((await client.readContract({address: processor, abi: taxAbi, functionName: "marketQuoteBalance"})) > 0n) {
    await send("pay the vault", {address: processor, abi: taxAbi, functionName: "dispatch"});
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const env = readEnv();
  const launcher = process.argv[2];
  if (!env.PRIVATE_KEY || !launcher) throw new Error("usage: npm run trade -- 0xSaleAddress (with PRIVATE_KEY in ../.env)");
  await trade({rpc: env.BSC_TESTNET_RPC_URL || DEFAULT_RPC_URL, key: env.PRIVATE_KEY, launcher});
}
