// The relayer: it pays the gas so a recipient's new wallet needs none. It cannot change who is paid, because the
// proof names the wallet. It keeps no log of who asked. Testnet only.
import type {IncomingMessage, ServerResponse} from "node:http";
import {
  BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, getAddress, http, isAddress,
  zeroAddress,
} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {bscTestnet} from "viem/chains";
import {portalAbi, vaultAbi} from "../src/abi.js";
import {CHAIN_ID, DEFAULT_RPC_URL, PORTAL, VAULT_FACTORY} from "../src/deployment.js";

export type RelayEnv = {RELAYER_KEY?: string; RPC_URL?: string};
export type RelayResult = {status: number; body: {hash?: string; error?: string}};

const MAX_GAS = 1_000_000n;
const inFlight = new Set<string>();
const fail = (status: number, error: string): RelayResult => ({status, body: {error}});

const uint = (v: unknown) => (typeof v === "string" && /^\d{1,78}$/.test(v) ? BigInt(v) : null);

export async function relay(input: unknown, env: RelayEnv): Promise<RelayResult> {
  if (!env.RELAYER_KEY) return fail(503, "NoRelayer");
  const x = (input ?? {}) as Record<string, unknown>;
  const round = uint(x.round), depth = uint(x.depth), nullifier = uint(x.nullifier);
  const points = Array.isArray(x.points) && x.points.length === 8 ? x.points.map(uint) : null;
  if (
    round === null || depth === null || depth < 1n || depth > 32n || nullifier === null || !points ||
    points.some((p) => p === null) || typeof x.vault !== "string" || !isAddress(x.vault) ||
    typeof x.recipient !== "string" || !isAddress(x.recipient) || x.recipient === zeroAddress
  ) return fail(400, "BadRequest");
  const vault = getAddress(x.vault);
  const recipient = getAddress(x.recipient);

  const transport = http(env.RPC_URL || DEFAULT_RPC_URL);
  const client = createPublicClient({chain: bscTestnet, transport});
  if ((await client.getChainId()) !== CHAIN_ID) return fail(500, "WrongChain");

  // Only vaults that the Portal records as made by the Handoff factory. Otherwise anyone could spend our gas.
  try {
    const token = await client.readContract({address: vault, abi: vaultAbi, functionName: "taxToken"});
    const [recorded, factory] = await client.readContract(
      {address: PORTAL, abi: portalAbi, functionName: "getLaunchVault", args: [token]});
    if (recorded !== vault || factory !== getAddress(VAULT_FACTORY)) return fail(400, "NotAHandoffVault");
  } catch {
    return fail(400, "NotAHandoffVault");
  }

  const key = `${vault}:${nullifier}`;
  if (inFlight.has(key)) return fail(409, "AlreadySending");
  inFlight.add(key);
  try {
    const account = privateKeyToAccount(env.RELAYER_KEY as `0x${string}`);
    const request = {
      address: vault, abi: vaultAbi, functionName: "claim", account,
      args: [round, depth, nullifier, points as unknown as readonly [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint], recipient],
    } as const;
    // Asking first means a refused claim costs nothing, and the reason comes back to the recipient.
    await client.simulateContract(request);
    const estimate = await client.estimateContractGas(request);
    const gas = (estimate * 12n) / 10n;
    if (gas > MAX_GAS) return fail(400, "TooMuchGas");
    const wallet = createWalletClient({account, chain: bscTestnet, transport});
    const hash = await wallet.writeContract({...request, gas});
    return {status: 200, body: {hash}};
  } catch (error) {
    const reverted = error instanceof BaseError
      ? error.walk((e) => e instanceof ContractFunctionRevertedError) : null;
    if (reverted instanceof ContractFunctionRevertedError) {
      return fail(400, reverted.data?.errorName ?? "Rejected");
    }
    return fail(502, "RelayFailed");
  } finally {
    inFlight.delete(key);
  }
}

export default async function handler(req: IncomingMessage & {body?: unknown}, res: ServerResponse) {
  const send = ({status, body}: RelayResult) => {
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify(body));
  };
  if (req.method !== "POST") return send(fail(405, "PostOnly"));
  try {
    let body = req.body;
    if (body === undefined) {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 10_000) return send(fail(413, "TooLarge"));
        chunks.push(chunk as Buffer);
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } else if (typeof body === "string") {
      body = JSON.parse(body);
    }
    send(await relay(body, {RELAYER_KEY: process.env.RELAYER_KEY, RPC_URL: process.env.RPC_URL}));
  } catch {
    send(fail(400, "BadRequest"));
  }
}
