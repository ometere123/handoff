// Writes real proofs for the Foundry tests. The pass seeds here are public test data, never real passes.
import {writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {Identity} from "@semaphore-protocol/identity";
import {Group} from "@semaphore-protocol/group";
import {generateProof} from "@semaphore-protocol/proof";
import {encodeAbiParameters, keccak256} from "viem";

const artifact = (name) => fileURLToPath(new URL(`node_modules/@zk-kit/semaphore-artifacts/${name}`, import.meta.url));
const artifacts = {wasm: artifact("semaphore-5.wasm"), zkey: artifact("semaphore-5.zkey")};

const CHAIN_ID = 97n;
const CONTRACT = "0x00000000000000000000000000000000000c1a1e";
const ROUND = 1n;
const RECIPIENT = "0x000000000000000000000000000000000000a111";

const scope = BigInt(keccak256(encodeAbiParameters(
  [{type: "uint256"}, {type: "address"}, {type: "uint256"}], [CHAIN_ID, CONTRACT, ROUND])));
const message = BigInt(keccak256(encodeAbiParameters(
  [{type: "uint256"}, {type: "address"}, {type: "uint256"}, {type: "address"}], [CHAIN_ID, CONTRACT, ROUND, RECIPIENT])));

const passes = Array.from({length: 20}, (_, i) => new Identity(`test-pass-${i}`));
const group = new Group(passes.map((p) => p.commitment));
const outsider = new Identity("not-on-the-list");
const forgedGroup = new Group([...passes.slice(0, 19).map((p) => p.commitment), outsider.commitment]);

async function prove(pass, tree) {
  const p = await generateProof(pass, tree, message, scope, 5, artifacts);
  return {nullifier: p.nullifier, points: p.points};
}

const fixture = {
  contractAddress: CONTRACT,
  recipient: RECIPIENT,
  root: group.root.toString(),
  first: await prove(passes[3], group),
  // The same pass again: a fresh proof, the same nullifier.
  firstAgain: await prove(passes[3], group),
  second: await prove(passes[11], group),
  outsider: await prove(outsider, forgedGroup),
};
writeFileSync(new URL("../../test/fixtures/passclaim.json", import.meta.url), JSON.stringify(fixture, null, 2) + "\n");

// HandoffVault: the same passes, one proof per pass and round, for a vault at its own fixed address.
const VAULT = "0x00000000000000000000000000000000000c1a1f";
const vaultScope = (round) => BigInt(keccak256(encodeAbiParameters(
  [{type: "uint256"}, {type: "address"}, {type: "uint256"}], [CHAIN_ID, VAULT, round])));
const vaultMessage = (round) => BigInt(keccak256(encodeAbiParameters(
  [{type: "uint256"}, {type: "address"}, {type: "uint256"}, {type: "address"}], [CHAIN_ID, VAULT, round, RECIPIENT])));
async function proveRound(pass, round) {
  const p = await generateProof(pass, group, vaultMessage(round), vaultScope(round), 5, artifacts);
  return {nullifier: p.nullifier, points: p.points};
}
const vaultFixture = {
  contractAddress: VAULT,
  recipient: RECIPIENT,
  root: group.root.toString(),
  round1Pass3: await proveRound(passes[3], 1n),
  round1Pass11: await proveRound(passes[11], 1n),
  round1Pass17: await proveRound(passes[17], 1n),
  round2Pass3: await proveRound(passes[3], 2n),
};
writeFileSync(new URL("../../test/fixtures/handoffvault.json", import.meta.url), JSON.stringify(vaultFixture, null, 2) + "\n");
console.log("fixtures written");
process.exit(0); // snarkjs keeps its worker threads alive
