// Opens a fresh demo sale with nine of its ten tickets sold, so "Fund it" on the page is the one that launches.
//
//   npm run seed                      # BNB testnet, using the key in ../.env
//   npm run seed -- 1234… 5678…       # put these public halves, made on real devices, on the list
//
// It writes the public files the site serves (public/causes.json, public/lists/) and, into the git-ignored .demo/
// folder, the twenty recipient pass files. The charity is a new test key that only signs.
import {mkdirSync, writeFileSync} from "node:fs";
import {fileURLToPath, pathToFileURL} from "node:url";
import {Group} from "@semaphore-protocol/group";
import {Identity} from "@semaphore-protocol/identity";
import {
  concat, createPublicClient, createWalletClient, encodeAbiParameters, http, keccak256, parseEther, toHex,
} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import {bscTestnet} from "viem/chains";
import {launcherAbi, portalAbi, usdAbi} from "../src/abi.ts";
import {DEFAULT_RPC_URL, LAUNCHER_FACTORY, PORTAL, TEST_USD, TOKEN_IMPL} from "../src/deployment.ts";
import {readEnv} from "./env.mjs";

const PRICE = parseEther("320");
const TICKETS = 10;
const PASSES = 20;
const gasPrice = 100_000_000n;

export async function seed({rpc, key, include = [], log = console.log}) {
  const transport = http(rpc);
  const client = createPublicClient({chain: bscTestnet, transport});
  const organiser = privateKeyToAccount(key);
  const wallet = createWalletClient({account: organiser, chain: bscTestnet, transport});
  if ((await client.getChainId()) !== 97) throw new Error("not BNB testnet (97)");
  const send = async (label, request) => {
    const gas = ((await client.estimateContractGas({...request, account: organiser, gasPrice})) * 13n) / 10n;
    const hash = await wallet.writeContract({...request, gas, gasPrice});
    const receipt = await client.waitForTransactionReceipt({hash});
    if (receipt.status !== "success") throw new Error(`${label} failed: ${hash}`);
    log(`${label.padEnd(14)} ${hash}`);
    return hash;
  };

  const charity = privateKeyToAccount(generatePrivateKey());
  const passes = Array.from({length: PASSES}, () => new Identity());
  // Public halves made elsewhere (on a real phone, say) take the first places; their secrets never come here.
  const commitments = [...include.map(BigInt), ...passes.slice(include.length).map((p) => p.commitment)];
  const root = new Group(commitments).root;

  const codeHash = keccak256(concat(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", TOKEN_IMPL, "0x5af43d82803e903d91602b57fd5bf3"]));
  const base = BigInt(generatePrivateKey()) >> 8n;
  let salt;
  for (let i = 0n; ; i++) {
    salt = toHex(base + i, {size: 32});
    if (keccak256(concat(["0xff", PORTAL, salt, codeHash])).endsWith("7777")) break;
  }

  const terms = {
    name: "Fees for Twenty", symbol: "FEES20", meta: "", salt, quoteToken: TEST_USD, ticketPrice: PRICE,
    ticketCount: TICKETS, saleDuration: 30 * 86400, charity: charity.address, passRoot: root, passCount: PASSES,
  };
  const fields = [
    ["name", "string"], ["symbol", "string"], ["meta", "string"], ["salt", "bytes32"], ["quoteToken", "address"],
    ["ticketPrice", "uint256"], ["ticketCount", "uint32"], ["saleDuration", "uint32"], ["charity", "address"],
    ["passRoot", "uint256"], ["passCount", "uint32"],
  ].map(([name, type]) => ({name, type}));
  const signature = await charity.signTypedData({
    domain: {name: "Handoff", version: "1", chainId: 97, verifyingContract: LAUNCHER_FACTORY},
    types: {Approval: [{name: "organiser", type: "address"}, ...fields]},
    primaryType: "Approval",
    message: {organiser: organiser.address, ...terms},
  });

  const data = encodeAbiParameters([{type: "tuple", components: fields}, {type: "bytes"}], [terms, signature]);
  const value = await client.readContract({address: PORTAL, abi: portalAbi, functionName: "SALT_LOCK_FEE"});
  const create = {address: PORTAL, abi: portalAbi, functionName: "newLauncher", args: [LAUNCHER_FACTORY, data], value};
  const {result: launcher} = await client.simulateContract({...create, account: organiser});
  await send("open sale", create);

  const usd = {address: TEST_USD, abi: usdAbi};
  await send("test money", {...usd, functionName: "mint", args: [organiser.address, PRICE * 9n]});
  await send("approve", {...usd, functionName: "approve", args: [launcher, PRICE * 9n]});
  for (let i = 1; i <= 9; i++) await send(`ticket ${i}`, {address: launcher, abi: launcherAbi, functionName: "buyTicket"});

  return {
    cause: {
      launcher, title: "School fees for twenty students", charityName: "the demo charity", demo: true,
      story: "Twenty students need help with school fees, and none of them should have to be named to get it. This is a demonstration with test money.",
    },
    root: root.toString(),
    commitments: commitments.map(String),
    passFiles: passes.slice(include.length).map((p) =>
      JSON.stringify({type: "handoff-pass", secret: p.export(), commitment: p.commitment.toString()}, null, 2)),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const env = readEnv();
  if (!env.PRIVATE_KEY) throw new Error("Put a testnet-only PRIVATE_KEY in ../.env");
  const out = await seed({rpc: env.BSC_TESTNET_RPC_URL || DEFAULT_RPC_URL, key: env.PRIVATE_KEY, include: process.argv.slice(2)});
  const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
  mkdirSync(here("public/lists"), {recursive: true});
  mkdirSync(here(`.demo/${out.cause.launcher}`), {recursive: true});
  writeFileSync(here("public/causes.json"), `${JSON.stringify([out.cause], null, 2)}\n`);
  writeFileSync(here(`public/lists/${out.root}.json`), `${JSON.stringify({commitments: out.commitments})}\n`);
  out.passFiles.forEach((file, i) => writeFileSync(here(`.demo/${out.cause.launcher}/pass-${i + 1}.json`), file, {mode: 0o600}));
  console.log(`\nSale page: /c/${out.cause.launcher}\n${out.passFiles.length} recipient pass files are in web/.demo/${out.cause.launcher}/`);
}
