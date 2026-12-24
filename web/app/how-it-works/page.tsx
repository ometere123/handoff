import type {Metadata} from "next";
import Link from "next/link";

export const metadata: Metadata = {title: "How it works"};

export default function HowItWorksPage() {
  return (
    <>
      <section className="page-head">
        <h1>How it works</h1>
        <p>Four people take part: the recipient, the charity, the organiser and the donor.</p>
      </section>

      <section className="steps">
        <ol>
          <li>
            <h2>Recipients make passes</h2>
            <p>Each person makes a pass on their own device and sends the charity its public half. The secret half never leaves the device.</p>
            <Link href="/pass">Make a pass</Link>
          </li>
          <li>
            <h2>The charity approves the list</h2>
            <p>It signs the list together with the sale's terms and the organiser's wallet. The list is then fixed: no contract function changes it.</p>
          </li>
          <li>
            <h2>The organiser opens the sale</h2>
            <p>The sale goes through Flap's Portal. The contract refuses terms the charity did not sign, so nobody can borrow a charity's name.</p>
            <Link href="/new">Start a cause</Link>
          </li>
          <li>
            <h2>Donors fill the tickets</h2>
            <p>Every ticket costs the same. The last one launches the coin in the same transaction. If the sale does not fill in time, each donor takes their money back.</p>
          </li>
          <li>
            <h2>Recipients claim</h2>
            <p>The device proves "I hold one of these passes and have not claimed this round" without saying which. A relayer pays the gas, so the receiving wallet can be brand new and empty.</p>
          </li>
        </ol>
      </section>

      <section>
        <h2>Where the money goes at launch</h2>
        <p>The demo sale: ten tickets of 320 test USD.</p>
        <div className="flow">
          <div className="flow-from"><b>3,200</b><span>given by donors</span></div>
          <div className="flow-to">
            <div><b>1,600</b><span>locked for recipients, 80 for each of 20 passes</span></div>
            <div><b>1,600</b><span>into the coin's market. Donors get half the coins.</span></div>
          </div>
        </div>
        <p className="note">A donor gets coins worth about half of what they gave at the opening price. The other half is a gift. The coins can lose all value.</p>
      </section>

      <section>
        <h2>After launch</h2>
        <p>For a year, each trade of the coin pays a 3% tax. Of that tax:</p>
        <div className="split" role="img" aria-label="72% to recipients, 18% burned, 10% to Flap">
          <span style={{flexGrow: 72}}><b>72%</b> to recipients</span>
          <span style={{flexGrow: 18}}><b>18%</b> burned</span>
          <span style={{flexGrow: 10}}><b>10%</b> to Flap</span>
        </div>
        <p>
          When at least 1 test USD per pass has arrived, anyone can open a new round. A share nobody claims within 90 days
          goes back into the pot for a later round. It never goes to the organiser.
        </p>
        <p className="note">Trading may be quiet. The half locked at launch is the part that can be relied on.</p>
      </section>
    </>
  );
}
