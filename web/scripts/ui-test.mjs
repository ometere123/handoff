// Drives the production build (`next build` and `next start`) in a real browser against a local copy of testnet: fund the last ticket, claim, try again,
// open a second round, and start a cause through all three steps. The wallet is a stand-in that signs in Node.
//
//   npm run test:ui          # needs `anvil` on PATH and a PRIVATE_KEY with testnet gas in ../.env
//   SHOTS=dir npm run test:ui   # also save screenshots
//   LIVE=1 npm run test:ui      # the donor and recipient steps only, on real testnet
import {spawn, spawnSync} from "node:child_process";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createServer as netServer} from "node:net";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createPublicClient, createWalletClient, http, parseEther, toHex} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import {bscTestnet} from "viem/chains";
import {readEnv} from "./env.mjs";
import {seed} from "./seed.mjs";
import {trade} from "./trade.mjs";

const {chromium} = createRequire(import.meta.url)("playwright");
const env = readEnv();
const PORT = 8556;
const live = !!process.env.LIVE;
const rpc = live ? env.BSC_TESTNET_RPC_URL : `http://127.0.0.1:${PORT}`;
const root = new URL("..", import.meta.url).pathname;
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, {recursive: true});
const ok = (condition, what) => {
  if (!condition) throw new Error(`check failed: ${what}`);
  console.log(`  ok  ${what}`);
};

// A node already on this port would silently answer with stale state.
if (!live) await new Promise((done, fail) => {
  const probe = netServer().once("error", () => fail(new Error(`port ${PORT} is in use`)))
    .listen(PORT, "127.0.0.1", () => probe.close(done));
});
const anvil = live ? undefined
  : spawn("anvil", ["--fork-url", env.BSC_TESTNET_RPC_URL, "--port", String(PORT), "--silent"], {stdio: "ignore"});
let server, browser;
try {
  const client = createPublicClient({chain: bscTestnet, transport: http(rpc)});
  for (let i = 0; ; i++) {
    try {
      await client.getChainId();
      break;
    } catch (e) {
      if (i > 60) throw e;
      await new Promise((done) => setTimeout(done, 500));
    }
  }
  const newKey = async () => {
    const key = generatePrivateKey();
    const to = privateKeyToAccount(key).address;
    if (!live) await client.request({method: "anvil_setBalance", params: [to, toHex(parseEther("1"))]});
    else {
      const funder = createWalletClient({account: privateKeyToAccount(env.PRIVATE_KEY), chain: bscTestnet, transport: http(rpc)});
      await client.waitForTransactionReceipt({hash: await funder.sendTransaction({to, value: parseEther("0.002")})});
    }
    return key;
  };

  console.log("seeding a sale with 9 of 10 tickets");
  const demo = await seed({rpc, key: env.PRIVATE_KEY, log: () => {}});
  const passFile = join(tmpdir(), "handoff-ui-test-pass.json");
  writeFileSync(passFile, demo.passFiles[6]);

  console.log("building and serving the site with its production security headers");
  const origin = "http://127.0.0.1:4299";
  const next = join(root, "node_modules/next/dist/bin/next");
  const siteEnv = {...process.env, NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_RPC_URL: rpc, RPC_URL: rpc,
    RELAYER_KEY: live ? env.PRIVATE_KEY : await newKey()};
  spawnSync(process.execPath, [join(root, "scripts/copy-artifacts.mjs")], {stdio: "inherit"});
  if (spawnSync(process.execPath, [next, "build"], {cwd: root, env: siteEnv, stdio: ["ignore", "ignore", "inherit"]}).status !== 0) {
    throw new Error("next build failed");
  }
  // Something already on this port would be tested in place of this build.
  await new Promise((done, fail) => {
    const probe = netServer().once("error", () => fail(new Error("port 4299 is in use")))
      .listen(4299, "127.0.0.1", () => probe.close(done));
  });
  server = spawn(process.execPath, [next, "start", "-p", "4299", "-H", "127.0.0.1"], {cwd: root, env: siteEnv, stdio: "ignore"});
  for (let i = 0; ; i++) {
    try {
      await fetch(origin);
      break;
    } catch (e) {
      if (i > 60) throw e;
      await new Promise((done) => setTimeout(done, 500));
    }
  }

  // The stand-in wallet.
  const donor = await newKey();
  const charity = live ? undefined : await newKey(), organiser = live ? undefined : await newKey();
  let current = donor;
  const rpcCall = (method, params) => client.request({method, params});
  const wallet = async (method, params = []) => {
    const account = privateKeyToAccount(current);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [account.address];
    if (method === "eth_chainId") return "0x61";
    if (method === "wallet_switchEthereumChain") return null;
    if (method === "eth_signTypedData_v4") return account.signTypedData(JSON.parse(params[1]));
    if (method === "eth_sendTransaction") {
      const [tx] = params;
      return createWalletClient({account, chain: bscTestnet, transport: http(rpc)}).sendTransaction({
        to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n, gas: tx.gas ? BigInt(tx.gas) : undefined,
      });
    }
    return rpcCall(method, params);
  };

  browser = await chromium.launch();
  const outside = [], errors = [];
  async function open(viewport = {width: 1200, height: 900}) {
    const context = await browser.newContext({viewport, deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true});
    await context.exposeFunction("__wallet", wallet);
    await context.addInitScript(() => {
      window.ethereum = {request: ({method, params}) => window.__wallet(method, params), on() {}, removeListener() {}};
    });
    const page = await context.newPage();
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (r) => {
      const url = r.url();
      if (!url.startsWith(origin) && !url.startsWith(rpc) && !/^(data|blob):/.test(url)) outside.push(url);
    });
    await page.route(`${origin}/causes.json`, (route) => route.fulfill({json: [demo.cause]}));
    await page.route(`${origin}/lists/*`, (route) => route.fulfill({json: {commitments: demo.commitments}}));
    return page;
  }
  const shot = (page, name, fullPage = true) => shots && page.screenshot({path: join(shots, `${name}.png`), fullPage, animations: "disabled"});
  const text = (page, value) => page.getByText(value).first().waitFor({timeout: 90_000});
  const button = (page, name) => page.getByRole("button", {name});
  const sale = `${origin}/c/${demo.cause.launcher}`;

  console.log("every route");
  const tour = await open();
  for (const [path, heading] of [
    ["/", "Help someone without putting their name on a list."], ["/causes", "Causes"], ["/how-it-works", "How it works"],
    ["/privacy", "Who can see what"], ["/contracts", "Contracts"], ["/pass", "Your pass"], ["/new", "Start a cause"],
  ]) {
    const response = await tour.goto(origin + path);
    await tour.getByRole("heading", {level: 1, name: heading}).waitFor();
    ok(response.status() === 200 && /nonce-/.test(response.headers()["content-security-policy"] ?? ""), `${path} loads under the security policy`);
    await shot(tour, `page${path === "/" ? "-home" : path.replaceAll("/", "-")}`);
  }
  ok((await tour.goto(`${origin}/no-such-page`)).status() === 404, "an unknown address is a 404");
  errors.length = 0; // the browser logs that 404 itself

  const mobile = await open({width: 390, height: 844});
  await mobile.goto(origin);
  await button(mobile, "Menu").click();
  await mobile.getByRole("navigation", {name: "Main"}).getByRole("link", {name: "Privacy"}).click();
  await mobile.getByRole("heading", {level: 1, name: "Who can see what"}).waitFor();
  ok(await button(mobile, "Menu").isVisible(), "the phone menu navigates and closes");
  await shot(mobile, "page-privacy-phone");
  await mobile.goto(`${origin}/how-it-works`);
  await shot(mobile, "page-how-phone");

  console.log("donor");
  const page = await open();
  await page.goto(origin);
  await text(page, "9 of 10 tickets filled");
  await shot(page, "1-home");
  await page.getByRole("link", {name: /School fees/}).click();
  await text(page, "This is the last ticket");
  await shot(page, "2-last-ticket");
  await button(page, "Fund it").click();
  await text(page, "Round 1: 80 test USD each");
  await text(page, "Paid to the organiser");
  ok((await page.locator(".card").count()) === 20 && (await page.locator(".card.paid").count()) === 0, "the last ticket launched; 20 unpaid cards");
  await button(page, /^Take 50,000 FEES20$/).or(button(page, "Connect my wallet")).first().click();
  await button(page, /Take 50,000 FEES20/).click().catch(() => {});
  await text(page, "You have taken your coins");
  ok(true, "the donor took their coins");

  console.log("recipient, on a phone");
  const phone = await open({width: 390, height: 844});
  await phone.goto(`${sale}/claim`);
  await phone.getByLabel("Load my pass file").setInputFiles(passFile);
  await text(phone, "test USD, round 1");
  await button(phone, "Make a new wallet for me").click();
  const recipient = await phone.getByLabel("Wallet to receive it").inputValue();
  await button(phone, "Claim 80 test USD").click();
  await text(phone, "80 test USD sent.");
  await shot(phone, "3-claim-paid");
  const usd = (who) => client.readContract({address: "0x190C989D5665a0e404B444b53CAE9AbCfb600157",
    abi: [{type: "function", name: "balanceOf", stateMutability: "view", inputs: [{type: "address"}], outputs: [{type: "uint256"}]}],
    functionName: "balanceOf", args: [who]});
  ok((await usd(recipient)) === parseEther("80") && (await client.getBalance({address: recipient})) === 0n,
    "80 test USD reached a wallet with no gas");
  await button(phone, "Claim 80 test USD").click();
  await text(phone, "This pass has already claimed this round.");
  await shot(phone, "4-claim-rejected");
  ok((await usd(recipient)) === parseEther("80"), "the second try was refused");

  console.log("anyone checking");
  await page.reload();
  await text(page, "1 claim");
  await page.locator(".card.paid").waitFor();
  await button(page, "Who was it?").click();
  await text(page, "Nobody can tell.");
  ok((await page.locator(".card.paid").count()) === 1, "still exactly one stamp after shuffling");
  await button(page, "Try to take it as the organiser").click();
  await text(page, "Rejected. The proof does not match");
  await shot(page, "5-after-claim");
  await phone.goto(sale);
  await phone.locator(".card.paid").waitFor({timeout: 60_000});
  await shot(phone, "6-cause-phone");

  if (live) console.log(`live sale: ${demo.cause.launcher}`);
  else {
  console.log("trading, then round 2");
  await trade({rpc, key: env.PRIVATE_KEY, launcher: demo.cause.launcher, log: () => {}});
  await page.reload();
  await button(page, "Open round 2").click();
  await text(page, "Round 2:");
  await shot(page, "7-round-two");
  await phone.goto(`${sale}/claim`);
  await text(phone, "test USD, round 2");
  await phone.getByLabel("Wallet to receive it").fill(privateKeyToAccount(generatePrivateKey()).address);
  await button(phone, /^Claim /).click();
  await text(phone, "test USD sent.");
  ok(true, "the same pass claimed round 2");

  console.log("starting a cause: organiser, charity, organiser");
  const pass = await open({width: 390, height: 844});
  await pass.goto(`${origin}/pass`);
  const download = pass.waitForEvent("download");
  await button(pass, "Make my pass").click();
  const made = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  await text(pass, made.commitment);
  await shot(pass, "8-pass");
  await pass.reload();
  await text(pass, made.commitment);
  ok(true, "a new pass is saved on the device and backed up");

  const maker = await open();
  current = organiser;
  await maker.goto(`${origin}/new`);
  await maker.getByLabel("Cause name").fill("Books for ten");
  await maker.getByLabel("Coin symbol").fill("BOOKS");
  await maker.getByLabel("Charity's wallet address").fill(privateKeyToAccount(charity).address);
  await maker.getByLabel("Public halves, one per line").fill([made.commitment, ...demo.commitments.slice(0, 9)].join("\n"));
  await button(maker, "Prepare for the charity").click();
  await button(maker, "The charity is here: next").click();
  current = charity;
  await button(maker, "Sign as the charity").click();
  await button(maker, "The organiser is here: next").click();
  current = organiser;
  await button(maker, "Open the sale").click();
  await text(maker, "The sale is open.");
  await shot(maker, "9-new-cause");
  await maker.getByRole("link", {name: "Go to the sale page"}).click();
  await text(maker, "0 of 10 tickets filled").catch(() => maker.locator(".tickets").waitFor());
  await text(maker, "Give 320 test USD");
  ok(true, "a cause was drafted, signed and opened from the page");
  }

  const unexpected = errors.filter((e) => !e.includes("Failed to load resource"));
  ok(outside.length === 0, `no request left this machine${outside.length ? `: ${outside.slice(0, 3)}` : ""}`);
  ok(unexpected.length === 0, `no page errors${unexpected.length ? `: ${unexpected.slice(0, 3)}` : ""}`);
} finally {
  await browser?.close();
  server?.kill();
  anvil?.kill();
}
process.exit(0);
