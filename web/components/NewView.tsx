"use client";

// Three steps, two people: the organiser drafts, the charity signs, the organiser opens the sale.
import {useState, type ReactNode} from "react";
import {encodeAbiParameters, parseUnits, type Address as Hex} from "viem";
import {launcherFactoryAbi, portalAbi} from "@/lib/abi";
import {client, useWallet, walletClient} from "@/lib/chain";
import {packList, rootOf} from "@/lib/causes";
import {Address, Button, Copy, Problem, Tx, useAction} from "./ui";
import {LAUNCHER_FACTORY, PORTAL} from "@/lib/deployment";
import {usd} from "@/lib/format";
import {download} from "@/lib/passes";
import Link from "next/link";
import {
  checkAddress, mineSalt, parseCommitments, quoteToken, readCauseFile, termFields, typedData, writeCauseFile,
  type CauseFile,
} from "@/lib/terms";

export function NewView() {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<CauseFile>();
  const [opened, setOpened] = useState<{launcher: Hex; hash: string}>();
  const {account, connect} = useWallet();
  const {busy, error, run} = useAction();
  const [form, setForm] = useState({name: "", symbol: "", price: "320", tickets: "10", days: "7", charity: "", list: ""});
  const set = (key: keyof typeof form) => (e: {target: {value: string}}) => setForm({...form, [key]: e.target.value});

  const load = (picked: File | undefined) => {
    if (picked) void run("Reading", async () => setFile(readCauseFile(await picked.text())));
  };
  const picker = (label: string) => (
    <label className="file">{label}
      <input type="file" accept="application/json" onChange={(e) => load(e.target.files?.[0])} />
    </label>
  );

  const draft = () => run("Connecting your wallet", async (say) => {
    const organiser = account ?? (await connect());
    const commitments = parseCommitments(form.list);
    const charity = checkAddress(form.charity.trim(), "The charity's wallet");
    const name = form.name.trim(), symbol = form.symbol.trim().toUpperCase();
    if (!name || !symbol) throw new Error("Give the cause a name and a coin symbol.");
    const ticketPrice = parseUnits(form.price, 18);
    const ticketCount = Number(form.tickets), days = Number(form.days);
    const raise = ticketPrice * BigInt(ticketCount);
    if (raise / 2n < 1500n * 10n ** 18n) throw new Error("Tickets must add up to at least 3,000 test USD, or Flap cannot open the pool.");
    if ((raise - raise / 2n) / BigInt(commitments.length) < 10n ** 18n) throw new Error("Each pass must receive at least 1 test USD.");
    if (!(days >= 1 && days <= 30)) throw new Error("The sale can run for 1 to 30 days.");
    say("Preparing the coin's address");
    setFile({organiser, commitments, terms: {
      name, symbol, meta: "", salt: await mineSalt(), quoteToken, ticketPrice, ticketCount,
      saleDuration: days * 86400, charity, passRoot: rootOf(commitments), passCount: commitments.length,
    }});
  });

  const sign = () => run("Connecting the charity's wallet", async (say) => {
    const signer = await connect();
    if (signer !== file!.terms.charity) throw new Error(`Switch your wallet to the charity's account ${file!.terms.charity}.`);
    if (rootOf(file!.commitments) !== file!.terms.passRoot) throw new Error("The list in this file does not match its root. Do not sign it.");
    say("Waiting for the signature");
    const signature = await walletClient(signer).signTypedData({account: signer, ...typedData(file!)});
    setFile({...file!, signature});
  });

  const open = () => run("Connecting the organiser's wallet", async (say) => {
    const from = await connect();
    if (from !== file!.organiser) throw new Error(`Switch your wallet to the organiser's account ${file!.organiser}.`);
    const data = encodeAbiParameters([{type: "tuple", components: termFields}, {type: "bytes"}], [file!.terms, file!.signature!]);
    const value = await client.readContract({address: PORTAL, abi: portalAbi, functionName: "SALT_LOCK_FEE"});
    say("Checking the approval");
    const request = {address: PORTAL, abi: [...portalAbi, ...launcherFactoryAbi], functionName: "newLauncher",
      args: [LAUNCHER_FACTORY, data], value, account: from} as const;
    const {result: launcher} = await client.simulateContract(request);
    const gas = ((await client.estimateContractGas(request)) * 125n) / 100n;
    say("Confirm in your wallet");
    const hash = await walletClient(from).writeContract({...request, gas});
    say("Waiting for the chain");
    if ((await client.waitForTransactionReceipt({hash})).status !== "success") throw new Error("The chain refused it.");
    setOpened({launcher, hash});
  });

  const steps = ["Organiser drafts", "Charity approves", "Organiser opens"];
  const link = opened && `${location.origin}/c/${opened.launcher}#list=${packList(file!.commitments)}`;

  return (
    <section className="narrow">
      <h1>Start a cause</h1>
      <div className="tabs steps" role="tablist">
        {steps.map((title, i) => (
          <button key={title} type="button" role="tab" aria-selected={step === i} onClick={() => setStep(i)}>{i + 1}. {title}</button>
        ))}
      </div>

      {step === 0 && (
        <div className="panel">
          <label>Cause name<input value={form.name} onChange={set("name")} maxLength={64} placeholder="School fees for twenty students" /></label>
          <label>Coin symbol<input value={form.symbol} onChange={set("symbol")} maxLength={16} placeholder="FEES20" /></label>
          <div className="grid3">
            <label>Ticket (test USD)<input value={form.price} onChange={set("price")} inputMode="decimal" /></label>
            <label>Tickets<input value={form.tickets} onChange={set("tickets")} inputMode="numeric" /></label>
            <label>Days to fill<input value={form.days} onChange={set("days")} inputMode="numeric" /></label>
          </div>
          <label>Charity's wallet address<input value={form.charity} onChange={set("charity")} placeholder="0x…" spellCheck={false} /></label>
          <label>Public halves, one per line<textarea value={form.list} onChange={set("list")} rows={6} spellCheck={false} /></label>
          <Button busy={busy} onClick={draft}>Prepare for the charity</Button>
          {file && !file.signature && (
            <Done>
              <p>Ready. Send this file to the charity.</p>
              <div className="row">
                <Button quiet onClick={() => download("handoff-to-sign.json", writeCauseFile(file))}>Download file</Button>
                <Button quiet onClick={() => setStep(1)}>The charity is here: next</Button>
              </div>
            </Done>
          )}
          <Problem text={error} />
        </div>
      )}

      {step === 1 && (
        <div className="panel">
          {picker("Load the organiser's file")}
          {file && (
            <>
              <Summary file={file} />
              <p className="warning">Sign only if you know every person behind these {file.terms.passCount} passes. Nobody can change the list afterwards, you included.</p>
              <Button busy={busy} onClick={sign}>Sign as the charity</Button>
              {file.signature && (
                <Done>
                  <p>Signed. Send this file back to the organiser.</p>
                  <div className="row">
                    <Button quiet onClick={() => download("handoff-approved.json", writeCauseFile(file))}>Download file</Button>
                    <Button quiet onClick={() => setStep(2)}>The organiser is here: next</Button>
                  </div>
                </Done>
              )}
            </>
          )}
          <Problem text={error} />
        </div>
      )}

      {step === 2 && (
        <div className="panel">
          {picker("Load the signed file")}
          {file?.signature ? (
            <>
              <Summary file={file} />
              <p className="note">Costs Flap's small salt fee in tBNB, plus gas.</p>
              <Button busy={busy} onClick={open} disabled={!!opened}>Open the sale</Button>
            </>
          ) : <p className="note">No signed file yet.</p>}
          {link && (
            <Done>
              <p>The sale is open. <Tx hash={opened!.hash} /></p>
              <p><Link href={`/c/${opened!.launcher}#list=${link.split("#list=")[1]}`}>Go to the sale page</Link></p>
              <p className="note">Send recipients this link. It carries the public list they need to claim.</p>
              <Copy text={link} label="Copy the link" />
            </Done>
          )}
          <Problem text={error} />
        </div>
      )}
    </section>
  );
}

const Done = ({children}: {children: ReactNode}) => <div className="done">{children}</div>;

function Summary({file: {terms, organiser}}: {file: CauseFile}) {
  const raise = terms.ticketPrice * BigInt(terms.ticketCount);
  return (
    <dl className="summary">
      <dt>Cause</dt><dd>{terms.name} ({terms.symbol})</dd>
      <dt>Organiser</dt><dd><Address value={organiser} /></dd>
      <dt>Charity</dt><dd><Address value={terms.charity} /></dd>
      <dt>Sale</dt><dd>{terms.ticketCount} tickets of {usd(terms.ticketPrice)} test USD, {terms.saleDuration / 86400} days</dd>
      <dt>Recipients</dt><dd>{terms.passCount} passes share {usd(raise - raise / 2n)} test USD at launch</dd>
    </dl>
  );
}
