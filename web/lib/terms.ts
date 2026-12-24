// The sale terms a charity signs, and the file that carries them between organiser and charity.
import {concat, getAddress, isAddress, keccak256, toHex, type Address, type Hex} from "viem";
import {LAUNCHER_FACTORY, CHAIN_ID, PORTAL, TEST_USD, TOKEN_IMPL} from "./deployment";

const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export const termFields = [
  ["name", "string"], ["symbol", "string"], ["meta", "string"], ["salt", "bytes32"], ["quoteToken", "address"],
  ["ticketPrice", "uint256"], ["ticketCount", "uint32"], ["saleDuration", "uint32"], ["charity", "address"],
  ["passRoot", "uint256"], ["passCount", "uint32"],
].map(([name, type]) => ({name: name!, type: type!}));

export type Terms = {
  name: string; symbol: string; meta: string; salt: Hex; quoteToken: Address; ticketPrice: bigint;
  ticketCount: number; saleDuration: number; charity: Address; passRoot: bigint; passCount: number;
};

export type CauseFile = {organiser: Address; terms: Terms; commitments: bigint[]; signature?: Hex};

export const typedData = (file: CauseFile) => ({
  domain: {name: "Handoff", version: "1", chainId: CHAIN_ID, verifyingContract: LAUNCHER_FACTORY as Address},
  types: {Approval: [{name: "organiser", type: "address"}, ...termFields]},
  primaryType: "Approval" as const,
  message: {organiser: file.organiser, ...file.terms},
});

export const writeCauseFile = (file: CauseFile) =>
  JSON.stringify({type: "handoff-cause", ...file}, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);

export function readCauseFile(text: string): CauseFile {
  const data = JSON.parse(text);
  if (data.type !== "handoff-cause") throw new Error("That is not a Handoff cause file.");
  return {
    organiser: getAddress(data.organiser),
    terms: {...data.terms, ticketPrice: BigInt(data.terms.ticketPrice), passRoot: BigInt(data.terms.passRoot)},
    commitments: data.commitments.map(BigInt),
    signature: data.signature,
  };
}

export function parseCommitments(text: string): bigint[] {
  const words = text.split(/[\s,;"]+/).filter(Boolean);
  if (words.some((w) => !/^\d{10,78}$/.test(w))) throw new Error("Each public half is a long number, one per line.");
  const list = words.map(BigInt);
  if (list.some((c) => c === 0n || c >= FIELD)) throw new Error("One of those numbers is not a public half.");
  if (new Set(list).size !== list.length) throw new Error("A public half appears twice.");
  if (list.length < 10 || list.length > 1024) throw new Error(`This site takes 10 to 1,024 passes. You gave ${list.length}.`);
  return list;
}

/** Flap requires a token address ending in 7777. This looks for a salt that gives one. */
export async function mineSalt(): Promise<Hex> {
  const code = concat(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", TOKEN_IMPL, "0x5af43d82803e903d91602b57fd5bf3"]);
  const codeHash = keccak256(code);
  const base = BigInt(toHex(crypto.getRandomValues(new Uint8Array(31))));
  for (let i = 0n; ; i++) {
    const salt = toHex(base + i, {size: 32});
    if (keccak256(concat(["0xff", PORTAL, salt, codeHash])).endsWith("7777")) return salt;
    if (i % 2000n === 1999n) await new Promise((done) => setTimeout(done));
  }
}

export function checkAddress(value: string, what: string): Address {
  if (!isAddress(value)) throw new Error(`${what} is not an address.`);
  return getAddress(value);
}

export const quoteToken = TEST_USD as Address;
