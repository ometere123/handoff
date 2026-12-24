"use client";

import {useEffect, useState} from "react";
import {isAddress, zeroAddress, type Address as Hex} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import {client, reason} from "@/lib/chain";
import {loadList} from "@/lib/causes";
import {Button, Problem, Tx, useAction} from "./ui";
import {usd} from "@/lib/format";
import {download, importPass, savedPass, type Pass} from "@/lib/passes";
import Link from "next/link";
import {useCause, useCauseInfo} from "@/lib/useCause";

const WINDOW = 90 * 24 * 3600;

type Outcome = {paid: true; amount: string; hash: string; seconds: string} | {paid: false; why: string};

export function ClaimView({launcher}: {launcher: string}) {
  const {state: sale, error: loadError} = useCause(launcher);
  const info = useCauseInfo(launcher);
  const [pass, setPass] = useState<Pass>();
  useEffect(() => setPass(savedPass()), []);
  const [list, setList] = useState<bigint[] | null>();
  const [to, setTo] = useState("");
  const [fresh, setFresh] = useState<{key: string; address: Hex}>();
  const [picked, setPicked] = useState<bigint>();
  const [outcome, setOutcome] = useState<Outcome>();
  const {busy, error, run} = useAction();
  const root = sale?.passRoot;

  useEffect(() => {
    if (root !== undefined) void loadList(root).then((l) => setList(l ?? null));
  }, [root]);

  if (loadError) return <section className="narrow"><h1>Cannot show this cause.</h1><Problem text={loadError} /></section>;
  if (!sale || list === undefined) return <section className="narrow"><div className="skeleton tall" /></section>;

  const back = <p><Link href={`/c/${launcher}`}>Back to the cause</Link></p>;
  const rounds = (sale.funds?.rounds ?? []).filter(
    (r) => !r.closed && Date.now() / 1000 < Number(r.openedAt) + WINDOW && r.claims < sale.passCount);
  const round = rounds.find((r) => r.id === picked) ?? rounds.at(-1);
  const onList = !!pass && !!list?.includes(pass.commitment);
  const valid = isAddress(to) && to !== zeroAddress;

  const loader = (
    <label className="file">Load my pass file
      <input type="file" accept="application/json" onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void run("Reading", async () => setPass(await importPass(file)));
      }} />
    </label>
  );

  const claim = () => run("Making your proof on this device", async (say) => {
    setOutcome(undefined);
    const {prove} = await import("@/lib/prove");
    const proof = await prove(pass!.secret, list!, sale.vault, round!.id, to as Hex);
    say("Sending it through the relayer");
    const response = await fetch("/api/relay", {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({vault: sale.vault, round: String(round!.id), recipient: to,
        depth: proof.depth, nullifier: proof.nullifier, points: proof.points}),
    });
    const answer = (await response.json().catch(() => ({error: "RelayFailed"}))) as {hash?: Hex; error?: string};
    if (!answer.hash) return setOutcome({paid: false, why: reason(answer.error ?? "RelayFailed")});
    say("Waiting for the chain");
    const receipt = await client.waitForTransactionReceipt({hash: answer.hash});
    if (receipt.status !== "success") return setOutcome({paid: false, why: "The chain refused the claim."});
    setOutcome({paid: true, amount: usd(round!.share), hash: answer.hash, seconds: (proof.milliseconds / 1000).toFixed(1)});
  });

  const newWallet = () => {
    const key = generatePrivateKey();
    const {address} = privateKeyToAccount(key);
    setFresh({key, address});
    setTo(address);
    download(`handoff-wallet-${address.slice(2, 8)}.json`, JSON.stringify({address, privateKey: key}, null, 2));
  };

  return (
    <section className="narrow claim">
      <h1>Claim your share</h1>
      <p className="meta">{info?.title ?? sale.name}. Nothing here says which pass is yours.</p>

      {!sale.funds ? <p>The sale has not filled yet. There is nothing to claim until it does.</p>
        : list === null ? <p>This page needs the list of public halves for this cause. Open the claim link the organiser sent you: it carries the list.</p>
          : !pass ? (
            <div className="panel">
              <h2>No pass on this device</h2>
              <p>Load the pass file you saved. It stays on this device.</p>
              {loader}
              <p className="note">Never had one? <Link href="/pass">Make a pass</Link> before the charity signs its list.</p>
              <Problem text={error} />
            </div>
          ) : !onList ? (
            <div className="panel">
              <h2>This pass is not on this list</h2>
              <p>The charity approved {sale.passCount} passes for this cause, and yours is not one of them.</p>
              {loader}
              <p className="note">Loading another pass replaces the one saved here. Keep its backup file.</p>
              <Problem text={error} />
            </div>
          ) : !round ? <p>There is no open round to claim from right now.</p> : (
            <div className="panel">
              <p className="share">{usd(round.share)} <small>test USD, round {String(round.id)}</small></p>
              {rounds.length > 1 && (
                <label>Round
                  <select value={String(round.id)} onChange={(e) => setPicked(BigInt(e.target.value))}>
                    {rounds.map((r) => <option key={String(r.id)} value={String(r.id)}>Round {String(r.id)}, {usd(r.share)} test USD</option>)}
                  </select>
                </label>
              )}
              <label>Wallet to receive it
                <input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="0x…" spellCheck={false} autoComplete="off" />
              </label>
              <p className="note">Use a wallet nobody knows is yours. It needs no money for gas.</p>
              {fresh?.address === to
                ? <p className="warning">New wallet made. Its key was just saved to your downloads. Anyone with that file can take the money, and if you lose it, the money is gone.</p>
                : <button type="button" className="link" onClick={newWallet}>Make a new wallet for me</button>}
              <Button busy={busy} onClick={claim} disabled={!valid}>Claim {usd(round.share)} test USD</Button>
              <Problem text={error} />
            </div>
          )}
      <div aria-live="polite">
        {outcome && (outcome.paid ? (
          <div className="outcome paid">
            <span className="stamp big">Paid</span>
            <p><b>{outcome.amount} test USD sent.</b> Proof made in {outcome.seconds} s on this device. <Tx hash={outcome.hash} /></p>
          </div>
        ) : (
          <div className="outcome rejected">
            <span className="stamp big">Rejected</span>
            <p>{outcome.why}</p>
          </div>
        ))}
      </div>
      {back}
    </section>
  );
}
