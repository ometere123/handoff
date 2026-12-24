"use client";

import {useEffect, useState} from "react";
import {BaseError, ContractFunctionRevertedError, type Address as Hex} from "viem";
import {launcherAbi, usdAbi, vaultAbi} from "@/lib/abi";
import {client, errorText, send, useWallet} from "@/lib/chain";
import {loadList} from "@/lib/causes";
import {Cards} from "./Cards";
import {Address, Button, Figure, Problem, Tx, useAction} from "./ui";
import {TEST_USD} from "@/lib/deployment";
import {timeLeft, usd, whole} from "@/lib/format";
import Link from "next/link";
import {useCause, useCauseInfo, type CauseState} from "@/lib/useCause";

type Props = {sale: CauseState; refresh: () => Promise<void>};

export function CauseView({launcher}: {launcher: string}) {
  const {state: sale, error, refresh} = useCause(launcher);
  const cause = useCauseInfo(launcher);

  // A link from the organiser carries the list of public halves. Keep it, so claiming works later.
  const root = sale?.passRoot;
  useEffect(() => {
    if (root !== undefined) void loadList(root);
  }, [root]);

  if (error) return <section className="narrow"><h1>Cannot show this cause.</h1><Problem text={error} /></section>;
  if (!sale) return <section className="narrow"><div className="skeleton tall" /><div className="skeleton" /></section>;

  return (
    <>
      <section className="cause-head">
        <h1>{cause?.title ?? sale.name}</h1>
        {cause && <p className="story">{cause.story}</p>}
        <p className="meta">
          List of {sale.passCount} passes approved by {cause ? `${cause.charityName}, ` : "charity "}
          <Address value={sale.charity} />. Opened by <Address value={sale.organiser} />.
          {cause?.demo && <em> Demo cause: the charity and recipients are test accounts.</em>}
        </p>
      </section>
      {sale.funds ? <Launched sale={sale} refresh={refresh} /> : <Sale sale={sale} refresh={refresh} />}
    </>
  );
}

// ───────────────────────────────────────────────────────────────── before launch

function Sale({sale, refresh}: Props) {
  const {account, connect} = useWallet();
  const {busy, error, run} = useAction();
  const [done, setDone] = useState<string>();
  const [mine, setMine] = useState(0);
  const price = sale.ticketPrice;
  const raise = price * BigInt(sale.ticketCount);
  const last = sale.ticketsSold === sale.ticketCount - 1;
  const closed = Date.now() / 1000 >= Number(sale.saleDeadline);

  useEffect(() => {
    if (!account) return;
    void client.readContract({address: sale.launcher, abi: launcherAbi, functionName: "ticketsOf", args: [account]})
      .then(setMine);
  }, [account, sale.launcher, sale.ticketsSold]);

  const give = () => run("Connecting your wallet", async (say) => {
    const from = account ?? (await connect());
    const balance = await client.readContract({address: TEST_USD, abi: usdAbi, functionName: "balanceOf", args: [from]});
    if (balance < price) {
      say("Getting free test money (confirm in your wallet)");
      await send(from, {address: TEST_USD, abi: usdAbi, functionName: "mint", args: [from, price - balance]});
    }
    const allowed = await client.readContract(
      {address: TEST_USD, abi: usdAbi, functionName: "allowance", args: [from, sale.launcher]});
    if (allowed < price) {
      say(`Allowing ${usd(price)} test USD (confirm in your wallet)`);
      await send(from, {address: TEST_USD, abi: usdAbi, functionName: "approve", args: [sale.launcher, price]});
    }
    say(last ? "Giving, and launching the coin" : "Giving");
    setDone(await send(from, {address: sale.launcher, abi: launcherAbi, functionName: "buyTicket"}));
    await refresh();
  });

  const refund = () => run("Refunding", async () => {
    const from = account ?? (await connect());
    setDone(await send(from, {address: sale.launcher, abi: launcherAbi, functionName: "refund"}));
    setMine(0);
    await refresh();
  });

  return (
    <section className="sale">
      <div className="tickets" role="img" aria-label={`${sale.ticketsSold} of ${sale.ticketCount} tickets filled`}>
        {Array.from({length: Math.min(sale.ticketCount, 100)}, (_, i) => (
          <span key={i} className={i < sale.ticketsSold ? "filled" : ""} />
        ))}
      </div>
      <div className="figures">
        <Figure label="Given so far" value={usd(price * BigInt(sale.ticketsSold))} unit={`of ${usd(raise)} test USD`} />
        <Figure label="Tickets" value={String(sale.ticketsSold)} unit={`of ${sale.ticketCount}`}
          note={closed ? "The sale has closed" : timeLeft(sale.saleDeadline)} />
        <Figure label="Locked for recipients at launch" value={usd(raise - raise / 2n)} unit="test USD"
          note={`${usd((raise - raise / 2n) / BigInt(sale.passCount))} for each of ${sale.passCount} passes`} />
      </div>

      {closed ? (
        <div className="panel">
          <h2>The sale did not fill</h2>
          <p>No coin was launched. Every donor can take their money back.</p>
          <Button busy={busy} onClick={refund} disabled={!!account && mine === 0}>
            {account && mine === 0 ? "Nothing to refund for this wallet" : "Take my money back"}
          </Button>
          <Problem text={error} />
        </div>
      ) : (
        <div className="panel give">
          <div>
            <h2>Give {usd(price)} test USD</h2>
            {last && <p className="last">This is the last ticket. Giving it launches the coin and locks {usd(raise - raise / 2n)} for the recipients, in one transaction.</p>}
            <p>
              This is a donation, not an investment. Half goes to the recipients. Half starts a market for the coin, and
              you get an equal share of half the coins, worth about half of what you gave at the opening price. They can
              lose all value. If the sale does not fill in time, you get everything back.
            </p>
          </div>
          <div className="give-action">
            <Button busy={busy} onClick={give}>Fund it</Button>
            {mine > 0 && <p className="note">This wallet holds {mine} ticket{mine > 1 ? "s" : ""}.</p>}
            {done && <p className="note">Received. <Tx hash={done} /></p>}
            <Problem text={error} />
          </div>
        </div>
      )}
    </section>
  );
}

// ───────────────────────────────────────────────────────────────── after launch

function Launched({sale, refresh}: Props) {
  const funds = sale.funds!;
  const {account, connect} = useWallet();
  const {busy, error, run} = useAction();
  const [picked, setPicked] = useState<bigint>();
  const [opened, setOpened] = useState<string>();
  const round = funds.rounds.find((r) => r.id === picked) ?? funds.rounds.at(-1);
  const canOpen = funds.waiting / BigInt(sale.passCount) >= 10n ** 18n;

  const openRound = () => run("Opening the round", async () => {
    const from = account ?? (await connect());
    setOpened(await send(from, {address: sale.vault, abi: vaultAbi, functionName: "openRound"}));
    setPicked(undefined);
    await refresh();
  });

  return (
    <>
      <section>
        <div className="figures four">
          <Figure label="Reached the vault" value={usd(funds.received)} unit="test USD" />
          <Figure label="Claimed by recipients" value={usd(funds.paid)} unit="test USD"
            note={`${funds.claims} claim${funds.claims === 1 ? "" : "s"}`} />
          <Figure label="Waiting for them" value={usd(funds.held)} unit="test USD" />
          <Figure label="Paid to the organiser" value="0" note="No function can pay them" />
        </div>
        <p className="proof-links">
          Check it yourself: <Address value={sale.vault} label="vault" />, <Address value={sale.token} label="coin" />,{" "}
          <Address value={sale.launcher} label="sale" />.
        </p>
      </section>

      {round && (
        <section>
          <div className="row">
            <h2>Round {String(round.id)}: {usd(round.share)} test USD each</h2>
            {funds.rounds.length > 1 && (
              <div className="tabs" role="tablist">
                {funds.rounds.map((r) => (
                  <button key={String(r.id)} type="button" role="tab" aria-selected={r.id === round.id}
                    onClick={() => setPicked(r.id)}>Round {String(r.id)}</button>
                ))}
              </div>
            )}
          </div>
          {sale.passCount <= 100
            ? <Cards key={String(round.id)} count={sale.passCount} paid={round.claims} share={usd(round.share)} />
            : <p className="count"><strong>{round.claims}</strong> of {sale.passCount} paid</p>}
          <p><Link href={`/c/${sale.launcher}/claim${location.hash}`} className="button">Claim my share</Link></p>
        </section>
      )}

      <section className="two">
        <div className="panel">
          <h2>Can the organiser take it?</h2>
          <TakeIt sale={sale} />
        </div>
        <div className="panel">
          <h2>It keeps going</h2>
          <p>For a year after launch, every trade of the coin pays a 3% tax, and most of it comes to this vault. When there is at least 1 test USD per pass, anyone can open the next round.</p>
          <p className="waiting">{usd(funds.waiting)} <small>test USD not yet in a round</small></p>
          <Button busy={busy} onClick={openRound} disabled={!canOpen}>
            {canOpen ? `Open round ${funds.rounds.length ? Number(funds.rounds.at(-1)!.id) + 1 : 1}` : "Not enough yet"}
          </Button>
          {opened && <p className="note">Opened. <Tx hash={opened} /></p>}
          <Problem text={error} />
        </div>
      </section>

      <Coins sale={sale} />
    </>
  );
}

/** Asks the live vault, as the organiser, to hand over a share. Nothing is sent; the vault just answers. */
function TakeIt({sale}: {sale: CauseState}) {
  const [answer, setAnswer] = useState<string>();
  const {busy, error, run} = useAction();
  const round = sale.funds!.rounds.at(-1);

  const attempt = () => run("Asking the vault", async () => {
    setAnswer(undefined);
    try {
      await client.simulateContract({
        address: sale.vault, abi: vaultAbi, functionName: "claim", account: sale.organiser as Hex,
        // A made-up proof: the organiser holds no approved pass.
        args: [round!.id, 4n, BigInt(Date.now()), [0n, 0n, 0n, 0n, 0n, 0n, 0n, 0n], sale.organiser],
      });
      setAnswer("Accepted. Something is wrong: please report this.");
    } catch (e) {
      const reverted = e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError);
      if (!reverted) throw new Error(errorText(e));
      setAnswer(`Rejected. ${errorText(e)}`);
    }
  });

  return (
    <>
      <p>The vault has no owner and no withdraw function. The only way money leaves is a valid proof from an approved pass.</p>
      <Button quiet busy={busy} onClick={attempt} disabled={!round}>Try to take it as the organiser</Button>
      {answer && <p className="verdict">{answer}</p>}
      {answer && <p className="note">Checked against the live contract. Nothing was sent.</p>}
      <Problem text={error} />
    </>
  );
}

function Coins({sale}: {sale: CauseState}) {
  const {account, connect} = useWallet();
  const {busy, error, run} = useAction();
  const [mine, setMine] = useState<{tickets: number; taken: boolean}>();
  const [done, setDone] = useState<string>();

  useEffect(() => {
    if (!account) return;
    void Promise.all([
      client.readContract({address: sale.launcher, abi: launcherAbi, functionName: "ticketsOf", args: [account]}),
      client.readContract({address: sale.launcher, abi: launcherAbi, functionName: "tokensClaimed", args: [account]}),
    ]).then(([tickets, taken]) => setMine({tickets, taken}));
  }, [account, sale.launcher, done]);

  const take = () => run("Sending your coins", async () => {
    const from = account ?? (await connect());
    setDone(await send(from, {address: sale.launcher, abi: launcherAbi, functionName: "claimTokens"}));
  });

  const coins = mine ? (500_000n * 10n ** 18n * BigInt(mine.tickets)) / BigInt(sale.ticketCount) : 0n;
  return (
    <section className="coins">
      <p><b>Gave a ticket?</b> Your share of the coins is waiting.</p>
      {!account ? <Button quiet busy={busy} onClick={() => void run("Connecting", async () => void (await connect()))}>Connect my wallet</Button>
        : !mine ? <span className="note">Checking</span>
          : mine.tickets === 0 ? <span className="note">This wallet gave no ticket.</span>
            : mine.taken ? <span className="note">You have taken your coins. {done && <Tx hash={done} />}</span>
              : <Button quiet busy={busy} onClick={take}>Take {whole(coins)} {sale.symbol}</Button>}
      <Problem text={error} />
    </section>
  );
}
