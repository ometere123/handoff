// Spike 2 end to end: make a proof in a real browser, then check it on chain.
//
//   npm ci && (cd ../.. && forge build) && npm run build
//   node run.mjs                              # BNB testnet, using the key in ../../.env
//   RPC_URL=http://127.0.0.1:8555 node run.mjs  # a local `anvil --fork-url ...` rehearsal
//
// The script's wallet plays the charity (deploys and funds) and the relayer (submits claims). The receiving
// wallet is new, holds no BNB and signs nothing.
import {createServer} from "node:http";
import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {Group} from "@semaphore-protocol/group";
import {createPublicClient, createWalletClient, http, parseAbi, parseEther, formatEther} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import {bscTestnet} from "viem/chains";

const {chromium} = createRequire(import.meta.url)("playwright");
const path = (p) => fileURLToPath(new URL(p, import.meta.url));

const env = Object.fromEntries(readFileSync(path("../../.env"), "utf8").split("\n")
  .filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const rpc = process.env.RPC_URL ?? env.BSC_TESTNET_RPC_URL;
const local = /127\.0\.0\.1|localhost/.test(rpc);

const TEST_USD = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
const PASSES = 20;
const SHARE = parseEther("80");
const ROUND = 1;
const CLAIMING_PASS = 7;

const artifact = (name) => JSON.parse(readFileSync(path(`../../out/${name}.sol/${name}.json`), "utf8"));
const claim = artifact("PassClaim");
const verifierArtifact = artifact("SemaphoreVerifier");
const usdAbi = parseAbi(["function mint(address,uint256)", "function balanceOf(address) view returns (uint256)"]);

const account = privateKeyToAccount(env.PRIVATE_KEY);
const pub = createPublicClient({chain: bscTestnet, transport: http(rpc)});
const wallet = createWalletClient({account, chain: bscTestnet, transport: http(rpc)});
if (await pub.getChainId() !== 97) throw new Error("not BNB testnet (97)");
const gasPrice = 100_000_000n; // 0.1 gwei

const txs = {};
async function send(label, hashPromise, expect = "success") {
  const hash = await hashPromise;
  const receipt = await pub.waitForTransactionReceipt({hash});
  if (receipt.status !== expect) throw new Error(`${label}: expected ${expect}, got ${receipt.status} (${hash})`);
  txs[label] = {hash, gas: Number(receipt.gasUsed)};
  console.log(`${label.padEnd(16)} ${receipt.status.padEnd(8)} ${hash}`);
  return receipt;
}
/** The name of the contract error a call would revert with, without sending anything. */
async function refusal(args) {
  try {
    await pub.simulateContract({address: claims, abi: claim.abi, functionName: "claim", args, account});
  } catch (e) {
    return e.walk((x) => x.data?.errorName)?.data.errorName ?? e.shortMessage;
  }
  throw new Error("expected the claim to be refused");
}

// Serve the harness and the proving files from this machine only.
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
let claims;
try {
  const page = await browser.newPage();
  const outside = [];
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith("blob:")) return route.continue();
    outside.push(url);
    return route.abort();
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(origin);
  await page.waitForFunction(() => window.ready);

  // Recipients make passes; the charity sees the public halves and fixes their root on chain.
  const commitments = await page.evaluate((n) => window.createPasses(n), PASSES);
  const root = new Group(commitments.map(BigInt)).root;

  const deploy = (a, args) => wallet.deployContract({abi: a.abi, bytecode: a.bytecode.object, args, gasPrice});
  const verifier = (await send("deploy verifier", deploy(verifierArtifact, []))).contractAddress;
  claims = (await send("deploy claims", deploy(claim, [verifier, TEST_USD, root, BigInt(PASSES), SHARE]))).contractAddress;
  await send("fund claims", wallet.writeContract(
    {address: TEST_USD, abi: usdAbi, functionName: "mint", args: [claims, SHARE * BigInt(PASSES)], gasPrice}));

  const recipient = privateKeyToAccount(generatePrivateKey()).address;
  const proof = await page.evaluate((input) => window.proveClaim(input),
    {passIndex: CLAIMING_PASS, commitments, chainId: 97, contract: claims, round: ROUND, recipient});
  console.log(`proof made in the browser in ${proof.milliseconds} ms (tree depth ${proof.depth})`);

  const args = [BigInt(proof.depth), BigInt(proof.nullifier), proof.points.map(BigInt), recipient];

  // A relayer that swaps in its own wallet gets nothing.
  const redirected = await refusal([...args.slice(0, 3), account.address]);
  console.log(`redirect to the relayer: refused (${redirected})`);
  if (redirected !== "InvalidProof") throw new Error("unexpected refusal");

  await send("claim", wallet.writeContract({address: claims, abi: claim.abi, functionName: "claim", args, gasPrice}));

  const [usd, bnb] = await Promise.all([
    pub.readContract({address: TEST_USD, abi: usdAbi, functionName: "balanceOf", args: [recipient]}),
    pub.getBalance({address: recipient}),
  ]);
  console.log(`receiving wallet ${recipient}: ${formatEther(usd)} test USD, ${formatEther(bnb)} BNB`);
  if (usd !== SHARE || bnb !== 0n) throw new Error("unexpected balances");

  const replayed = await refusal(args);
  console.log(`same pass again: refused (${replayed})`);
  if (replayed !== "AlreadyClaimed") throw new Error("unexpected refusal");
  // Send it anyway, so the refusal is on the record. A fixed gas limit skips the estimate that would stop it.
  await send("second claim", wallet.writeContract(
    {address: claims, abi: claim.abi, functionName: "claim", args, gasPrice, gas: 200_000n}), "reverted");

  if (outside.length) throw new Error(`the page tried to reach: ${outside.join(", ")}`);

  const result = {
    chainId: 97, verifier, claims, root: root.toString(), passes: PASSES, share: "80",
    recipient, proofMilliseconds: proof.milliseconds, transactions: txs,
  };
  if (!local) writeFileSync(path("result-testnet.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({verifier, claims}));
} finally {
  await browser.close();
  server.close();
}
