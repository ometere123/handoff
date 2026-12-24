import {useEffect, useState} from "react";
import {loadCauses, type Cause} from "../causes";
import {usd} from "../format";
import {Link} from "../router";
import {useCause} from "../useCause";

function CauseRow({cause}: {cause: Cause}) {
  const {state} = useCause(cause.launcher);
  const status = !state ? "Loading"
    : state.funds ? `${usd(state.funds.paid)} of ${usd(state.funds.received)} test USD claimed`
      : `${state.ticketsSold} of ${state.ticketCount} tickets filled`;
  return (
    <Link href={`/c/${cause.launcher}`} className="cause-row">
      <span>
        <b>{cause.title}</b>
        <small>{cause.demo ? "Demo cause with test accounts" : `Approved by ${cause.charityName}`}</small>
      </span>
      <span className="cause-status">{status}</span>
    </Link>
  );
}

export function Home() {
  const [causes, setCauses] = useState<Cause[]>();
  useEffect(() => void loadCauses().then(setCauses), []);

  return (
    <>
      <section className="hero">
        <h1>Help someone without putting their name on a list.</h1>
        <p>
          Publish who got the money and you expose them. Hide it and donors have to take your word.
          Handoff shows every payment on chain, and nobody can tell whose it was.
        </p>
      </section>

      <section>
        <h2>Causes</h2>
        {causes === undefined ? <div className="skeleton" />
          : causes.length === 0 ? <p>No causes are listed yet. <Link href="/new">Start one.</Link></p>
            : <div className="cause-list">{causes.map((c) => <CauseRow key={c.launcher} cause={c} />)}</div>}
      </section>

      <section className="how">
        <h2>How it works</h2>
        <ol>
          <li><b>Make a pass</b> Each recipient makes one on their own phone. Only its public half leaves it.</li>
          <li><b>Approve the list</b> A charity signs the public halves. Nobody can add to the list afterwards.</li>
          <li><b>Fill the tickets</b> The last one launches a coin on Flap and locks half the money for the recipients.</li>
          <li><b>Claim a share</b> Each pass takes one equal share a round, to any wallet, with no gas. Trading tax pays later rounds.</li>
        </ol>
      </section>

      <section className="limits">
        <h2>What it does not hide</h2>
        <ul>
          <li>Donors' wallets are public, and so is every wallet that receives a share.</li>
          <li>The charity knows who is on its list, and is trusted to list real people.</li>
          <li>A claim hides among the passes on one list. A short list is a small crowd.</li>
          <li>Sending the money on to a wallet known to be yours, or claiming at a telling time, can give you away.</li>
          <li>The relayer and the network node can see your IP address.</li>
        </ul>
      </section>
    </>
  );
}
