// The private claim, made on this device: "I hold one of the approved passes, and this is my one claim for this
// round", without saying which pass.
import {Group} from "@semaphore-protocol/group";
import {Identity} from "@semaphore-protocol/identity";
import {generateProof} from "@semaphore-protocol/proof";
import {encodeAbiParameters, keccak256, type Address} from "viem";
import {CHAIN_ID} from "./deployment";

export async function prove(secret: string, list: bigint[], vault: Address, round: bigint, recipient: Address) {
  const scope = BigInt(keccak256(encodeAbiParameters(
    [{type: "uint256"}, {type: "address"}, {type: "uint256"}], [BigInt(CHAIN_ID), vault, round])));
  const message = BigInt(keccak256(encodeAbiParameters(
    [{type: "uint256"}, {type: "address"}, {type: "uint256"}, {type: "address"}],
    [BigInt(CHAIN_ID), vault, round, recipient])));
  const group = new Group(list);
  if (group.depth < 4 || group.depth > 10) throw new Error("This site proves lists of 10 to 1,024 passes.");
  const zk = (ext: string) => new URL(`/zk/semaphore-${group.depth}.${ext}`, location.origin).href;
  const started = performance.now();
  const proof = await generateProof(Identity.import(secret), group, message, scope, group.depth,
    {wasm: zk("wasm"), zkey: zk("zkey")});
  return {
    depth: String(group.depth),
    nullifier: proof.nullifier,
    points: proof.points.map(String),
    milliseconds: Math.round(performance.now() - started),
  };
}
