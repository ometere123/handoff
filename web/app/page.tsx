import Link from "next/link";
import {CauseList} from "@/components/CauseList";

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>Help someone without putting their name on a list.</h1>
        <p>
          Handoff launches a coin for a cause. Half the money is locked for people a charity has approved. Every payment
          to them is public, and nobody can tell whose it was.
        </p>
        <div className="actions">
          <Link href="/causes" className="button">See the causes</Link>
          <Link href="/how-it-works" className="button quiet">How it works</Link>
        </div>
      </section>

      <section>
        <h2>The choice nobody should have to make</h2>
        <div className="dilemma">
          <div className="panel">
            <h3>Publish the names</h3>
            <p>Donors can check where the money went. The people who got it can be shamed, or made a target.</p>
          </div>
          <div className="panel">
            <h3>Ask for trust</h3>
            <p>Recipients stay safe. Donors have no way to know the money ever arrived.</p>
          </div>
        </div>
        <p className="answer-line">Handoff publishes the payments and keeps the names out of it.</p>
      </section>

      <section>
        <div className="row">
          <h2>Live on testnet</h2>
          <Link href="/causes">All causes</Link>
        </div>
        <CauseList />
      </section>

      <section className="how">
        <h2>Four steps</h2>
        <ol>
          <li><b>Make a pass</b> Each recipient makes one on their own phone. Only its public half leaves it.</li>
          <li><b>Approve the list</b> A charity signs the public halves. Nobody can add to the list afterwards.</li>
          <li><b>Fill the tickets</b> The last one launches a coin on Flap and locks half the money for the recipients.</li>
          <li><b>Claim a share</b> Each pass takes one equal share a round, to any wallet, with no gas.</li>
        </ol>
      </section>

      <section className="two">
        <div className="panel">
          <h2>Receiving help?</h2>
          <p>Make your pass before the charity signs its list. It takes a few seconds and asks for nothing about you.</p>
          <Link href="/pass" className="button quiet">Make my pass</Link>
        </div>
        <div className="panel">
          <h2>Raising money?</h2>
          <p>Draft the sale, have the charity sign it, and open it. You can never withdraw what donors give.</p>
          <Link href="/new" className="button quiet">Start a cause</Link>
        </div>
      </section>
    </>
  );
}
