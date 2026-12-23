// The whole path on chain: charity signs, donors buy, the last ticket launches on Flap, a recipient claims with a
// proof made in a browser, trading tax fills a second round, and the same pass claims again.
//
//   npm ci && (cd ../.. && forge build) && npm run build
//   node e2e.mjs                              # BNB testnet, using the key in ../../.env
//   RPC_URL=http://127.0.0.1:8555 node e2e.mjs  # a local `anvil --fork-url ...` rehearsal
//
// The script's wallet plays the organiser, nine donors, the relayer and the trader. The charity (signs only, holds
// nothing), the tenth donor and each receiving wallet are new wallets.
import {createServer} from "node:http";
import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {Group} from "@semaphore-protocol/group";
import {
  concat, createPublicClient, createWalletClient, encodeAbiParameters, formatEther, getContractAddress, http,
  keccak256, parseAbi, parseEther, toHex,
} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import {bscTestnet} from "viem/chains";

const {chromium} = createRequire(import.meta.url)("playwright");
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

const env = Object.fromEntries(readFileSync(path("../../.env"), "utf8").split("\n")
  .filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const rpc = process.env.RPC_URL ?? env.BSC_TESTNET_RPC_URL;
const local = /127\.0\.0\.1|localhost/.test(rpc);

const PORTAL = "0x000042108465206185A077Edc3F3fd2b49060000";
const TEST_USD = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
const TOKEN_IMPL = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";
const ROUTER = "0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3";
const VERIFIER = JSON.parse(readFileSync(path("result-testnet.json"), "utf8")).verifier; // Semaphore's, from spike 2
const PRICE = parseEther("320");
const TICKETS = 10;
const PASSES = 20;
const CLAIMING_PASS = 7;

const artifact = (name) => JSON.parse(readFileSync(path(`../../out/${name}.sol/${name}.json`), "utf8"));
const [vaultFactoryArtifact, factoryArtifact, launcherArtifact, vaultArtifact] =
  ["HandoffVaultFactory", "HandoffLauncherFactory", "HandoffLauncher", "HandoffVault"].map(artifact);
const usdAbi = parseAbi([
  "function mint(address,uint256)", "function approve(address,uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);
const portalAbi = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address,bytes) payable returns (address)",
]);
const routerAbi = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)",
]);
const taxAbi = parseAbi([
  "function taxProcessor() view returns (address)", "function marketQuoteBalance() view returns (uint256)",
  "function dispatch()",
]);

const transport = http(rpc);
const pub = createPublicClient({chain: bscTestnet, transport});
const client = (account) => createWalletClient({account, chain: bscTestnet, transport});
const main = client(privateKeyToAccount(env.PRIVATE_KEY));
const charity = privateKeyToAccount(generatePrivateKey());
const lastDonor = client(privateKeyToAccount(generatePrivateKey()));
if (await pub.getChainId() !== 97) throw new Error("not BNB testnet (97)");
const gasPrice = 100_000_000n; // 0.1 gwei

const txs = {};
/** Sends one call, with head room on the gas estimate, and waits for it. */
async function send(label, wallet, request, expect = "success") {
  const gas = request.gas ?? (await pub.estimateContractGas({...request, account: wallet.account, gasPrice})) * 13n / 10n;
  const hash = await wallet.writeContract({...request, gas, gasPrice});
  return settle(label, hash, expect);
}
async function settle(label, hash, expect = "success") {
  const receipt = await pub.waitForTransactionReceipt({hash});
  if (receipt.status !== expect) throw new Error(`${label}: expected ${expect}, got ${receipt.status} (${hash})`);
  txs[label] = {hash, gas: Number(receipt.gasUsed)};
  console.log(`${label.padEnd(24)} ${receipt.status.padEnd(8)} ${hash}`);
  return receipt;
}
const read = (address, abi, functionName, args = []) => pub.readContract({address, abi, functionName, args});
const usdOf = (who) => read(TEST_USD, usdAbi, "balanceOf", [who]);
const check = (ok, what) => { if (!ok) throw new Error(`check failed: ${what}`); };

// The browser harness, served from this machine only.
const files = {
  "/": ["index.html", "text/html"],
  "/page.js": ["dist/page.js", "text/javascript"],
  "/semaphore-5.wasm": ["node_modules/@zk-kit/semaphore-artifacts/semaphore-5.wasm", "application/wasm"],
  "/semaphore-5.zkey": ["node_modules/@zk-kit/semaphore-artifacts/semaphore-5.zkey", "application/octet-stream"],
};
const server = createServer((req, res) => {
  const entry = files[req.url];
  if (!entry) return res.writeHead(404).end();
  res.writeHead(200, {"content-type": entry[1]}).end(readFileSync(path(entry[0])));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  await page.route("**/*", (route) =>
    route.request().url().startsWith(origin) || route.request().url().startsWith("blob:") ? route.continue() : route.abort());
  await page.goto(origin);
  await page.waitForFunction(() => window.ready);

  // 1. Recipients make passes. The charity sees only the public halves.
  const commitments = await page.evaluate((n) => window.createPasses(n), PASSES);
  const root = new Group(commitments.map(BigInt)).root;

  // 2. Factories. Each names the other, so the second address is worked out first.
  const me = main.account.address;
  const nonce = await pub.getTransactionCount({address: me});
  const predicted = getContractAddress({from: me, nonce: BigInt(nonce) + 1n});
  const deploy = async (label, a, args) => (await settle(label,
    await main.deployContract({abi: a.abi, bytecode: a.bytecode.object, args, gasPrice}))).contractAddress;
  const vaultFactory = await deploy("deploy vault factory", vaultFactoryArtifact, [predicted, VERIFIER]);
  const factory = await deploy("deploy launcher factory", factoryArtifact, [vaultFactory]);
  check(factory.toLowerCase() === predicted.toLowerCase(), "factory pairing");

  // 3. The charity signs the terms for this organiser. The salt makes the token address end in 0x7777.
  const initCode = concat(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", TOKEN_IMPL, "0x5af43d82803e903d91602b57fd5bf3"]);
  const bytecodeHash = keccak256(initCode);
  let salt;
  for (let i = 0n; ; i++) {
    salt = keccak256(concat([factory, toHex(BigInt(nonce), {size: 32}), toHex(i, {size: 32})]));
    if (getContractAddress({opcode: "CREATE2", from: PORTAL, salt, bytecodeHash}).toLowerCase().endsWith("7777")) break;
  }
  const terms = {
    name: "Fees for Twenty", symbol: "FEES20", meta: "", salt, quoteToken: TEST_USD, ticketPrice: PRICE,
    ticketCount: TICKETS, saleDuration: 7 * 24 * 3600, charity: charity.address, passRoot: root, passCount: PASSES,
  };
  const fields = [
    ["name", "string"], ["symbol", "string"], ["meta", "string"], ["salt", "bytes32"], ["quoteToken", "address"],
    ["ticketPrice", "uint256"], ["ticketCount", "uint32"], ["saleDuration", "uint32"], ["charity", "address"],
    ["passRoot", "uint256"], ["passCount", "uint32"],
  ].map(([name, type]) => ({name, type}));
  const signature = await charity.signTypedData({
    domain: {name: "Handoff", version: "1", chainId: 97, verifyingContract: factory},
    types: {Approval: [{name: "organiser", type: "address"}, ...fields]},
    primaryType: "Approval",
    message: {organiser: me, ...terms},
  });

  // 4. The organiser creates the Launcher through Flap's Portal.
  const data = encodeAbiParameters(
    [{type: "tuple", components: fields}, {type: "bytes"}], [terms, signature]);
  const fee = await read(PORTAL, portalAbi, "SALT_LOCK_FEE");
  const create = {address: PORTAL, abi: portalAbi, functionName: "newLauncher", args: [factory, data], value: fee};
  const {result: launcher} = await pub.simulateContract({...create, account: main.account});
  await send("create launcher", main, create);

  // 5. Donors buy tickets. The tenth launches the token.
  const usd = {address: TEST_USD, abi: usdAbi};
  const sale = {address: launcher, abi: launcherArtifact.abi};
  await send("mint for nine donors", main, {...usd, functionName: "mint", args: [me, PRICE * 9n]});
  await send("approve", main, {...usd, functionName: "approve", args: [launcher, PRICE * 9n]});
  for (let i = 1; i <= 9; i++) await send(`ticket ${i}`, main, {...sale, functionName: "buyTicket"});

  await settle("gas for last donor", await main.sendTransaction(
    {to: lastDonor.account.address, value: parseEther("0.002"), gasPrice}));
  await send("mint for last donor", lastDonor, {...usd, functionName: "mint", args: [lastDonor.account.address, PRICE]});
  await send("last donor approves", lastDonor, {...usd, functionName: "approve", args: [launcher, PRICE]});
  await send("ticket 10: launch", lastDonor, {...sale, functionName: "buyTicket"});

  const [token, pool, vault] = await Promise.all(["token", "pool", "vault"].map((f) => read(launcher, launcherArtifact.abi, f)));
  const vaultRead = (fn, args) => read(vault, vaultArtifact.abi, fn, args);
  check(await usdOf(pool) === parseEther("1600"), "1,600 in the pool");
  check(await usdOf(vault) === parseEther("1600"), "1,600 in the vault");
  check((await vaultRead("rounds", [1n]))[0] === parseEther("80"), "80 per pass");
  console.log(`token ${token}\npool  ${pool}\nvault ${vault}`);
  await send("donor takes coins", lastDonor, {...sale, functionName: "claimTokens"});

  // 6. One pass claims round 1 to a new wallet. The script's wallet only relays.
  async function claimRound(round, label) {
    const recipient = privateKeyToAccount(generatePrivateKey()).address;
    const proof = await page.evaluate((input) => window.proveClaim(input),
      {passIndex: CLAIMING_PASS, commitments, chainId: 97, contract: vault, round, recipient});
    const args = [BigInt(round), BigInt(proof.depth), BigInt(proof.nullifier), proof.points.map(BigInt), recipient];
    const request = {address: vault, abi: vaultArtifact.abi, functionName: "claim", args};
    const receipt = await send(label, main, request);
    const [got, bnb] = await Promise.all([usdOf(recipient), pub.getBalance({address: recipient})]);
    console.log(`  ${recipient} holds ${formatEther(got)} test USD and ${formatEther(bnb)} BNB; proof ${proof.milliseconds} ms`);
    check(bnb === 0n && got > 0n, "paid to a wallet with no gas");
    return {request, recipient, got, proofMilliseconds: proof.milliseconds, block: receipt.blockNumber};
  }
  const first = await claimRound(1, "claim round 1");
  await send("same pass again", main, {...first.request, gas: 300_000n}, "reverted");

  // 7. Trading fills the next round.
  const swap = (label, from, to, amount) => send(label, main, {address: ROUTER, abi: routerAbi,
    functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
    args: [amount, 0n, [from, to], me, BigInt(Math.floor(Date.now() / 1000) + 3600)]});
  await send("mint for trader", main, {...usd, functionName: "mint", args: [me, parseEther("2000")]});
  await send("approve router (USD)", main, {...usd, functionName: "approve", args: [ROUTER, parseEther("2000")]});
  await swap("trade: buy", TEST_USD, token, parseEther("2000"));
  const bought = await read(token, usdAbi, "balanceOf", [me]);
  await send("approve router (coin)", main, {address: token, abi: usdAbi, functionName: "approve", args: [ROUTER, bought]});
  await swap("trade: sell half", token, TEST_USD, bought / 2n);

  // Flap's keeper usually pays the vault within seconds; if not, anyone may.
  const processor = await read(token, taxAbi, "taxProcessor");
  await sleep(local ? 0 : 20_000);
  const waiting = await read(processor, taxAbi, "marketQuoteBalance");
  if (waiting > 0n) await send("pay tax into vault", main, {address: processor, abi: taxAbi, functionName: "dispatch"});
  else console.log("  the keeper had already paid the vault");

  await send("open round 2", main, {address: vault, abi: vaultArtifact.abi, functionName: "openRound"});
  const share2 = (await vaultRead("rounds", [2n]))[0];
  const second = await claimRound(2, "claim round 2");
  check(second.got === share2, "round 2 share");

  const totals = Object.fromEntries(await Promise.all(["totalReceived", "totalPaid", "reserved", "unallocated"]
    .map(async (f) => [f, formatEther(await vaultRead(f))])));
  console.log(totals, `organiser's vault payments: none (no function can pay them)`);

  const result = {
    chainId: 97, verifier: VERIFIER, vaultFactory, launcherFactory: factory, launcher, token, pool, vault,
    charity: charity.address, passRoot: root.toString(), round2Share: formatEther(share2),
    proofMilliseconds: [first.proofMilliseconds, second.proofMilliseconds], totals, transactions: txs,
  };
  if (!local) writeFileSync(path("e2e-testnet.json"), JSON.stringify(result, null, 2) + "\n");
} finally {
  await browser.close();
  server.close();
}
