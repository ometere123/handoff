// Runs in the browser. Pass secrets are created here and never leave the page.
import {Identity} from "@semaphore-protocol/identity";
import {Group} from "@semaphore-protocol/group";
import {generateProof} from "@semaphore-protocol/proof";
import {encodeAbiParameters, keccak256} from "viem";

let passes = [];

/** Makes `n` passes and returns only their public halves, which is all a charity would see. */
window.createPasses = (n) => {
  passes = Array.from({length: n}, () => new Identity());
  return passes.map((p) => p.commitment.toString());
};

/** Proves "I hold one of these passes" for one claim contract, round and receiving wallet. */
window.proveClaim = async ({passIndex, commitments, chainId, contract, round, recipient}) => {
  const scope = BigInt(keccak256(encodeAbiParameters(
    [{type: "uint256"}, {type: "address"}, {type: "uint256"}],
    [BigInt(chainId), contract, BigInt(round)])));
  const message = BigInt(keccak256(encodeAbiParameters(
    [{type: "uint256"}, {type: "address"}, {type: "uint256"}, {type: "address"}],
    [BigInt(chainId), contract, BigInt(round), recipient])));
  const group = new Group(commitments.map(BigInt));
  const depth = group.depth;
  const started = performance.now();
  // Proving files are served from this origin, so nothing is fetched from a third party.
  const proof = await generateProof(passes[passIndex], group, message, scope, depth,
    {wasm: `semaphore-${depth}.wasm`, zkey: `semaphore-${depth}.zkey`});
  return {depth, nullifier: proof.nullifier, points: proof.points, milliseconds: Math.round(performance.now() - started)};
};

window.ready = true;
