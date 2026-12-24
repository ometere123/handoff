import type {Metadata} from "next";

export const metadata: Metadata = {title: "Privacy"};

const ROWS = [
  ["How much was raised, paid and claimed", "Yes", "Yes", "Yes"],
  ["A donor's paying wallet", "Yes", "Yes", "Yes"],
  ["The list of public halves", "Yes", "Yes", "Yes"],
  ["Which person holds which public half", "No", "Yes", "No"],
  ["The wallet a claim was paid to", "Yes", "Yes", "Yes"],
  ["Which recipient made which claim", "No", "No", "No"],
  ["A recipient's IP address when claiming", "No", "No", "Yes"],
] as const;

export default function PrivacyPage() {
  return (
    <>
      <section className="page-head">
        <h1>Who can see what</h1>
        <p>Handoff hides one thing well: which approved person received which payment. It does not hide everything.</p>
      </section>

      <section>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th scope="col">Fact</th><th scope="col">Anyone</th><th scope="col">The charity</th><th scope="col">The relayer</th></tr>
            </thead>
            <tbody>
              {ROWS.map(([fact, ...cells]) => (
                <tr key={fact}>
                  <th scope="row">{fact}</th>
                  {cells.map((cell, i) => <td key={i} className={cell === "Yes" ? "seen" : undefined}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>What a claim proves</h2>
        <ul>
          <li>The pass is on the list the charity signed.</li>
          <li>It has not claimed this round. Each pass leaves a one-time tag, different in every round.</li>
          <li>The money goes to the wallet the recipient chose. Whoever submits the claim cannot change it.</li>
        </ul>
        <p>The proof is made with <a href="https://semaphore.pse.dev" target="_blank" rel="noreferrer">Semaphore v4</a>, on the recipient's own device.</p>
      </section>

      <section>
        <h2>Ways you could still be found</h2>
        <ul>
          <li>Sending the money on to a wallet known to be yours.</li>
          <li>Claiming at a time only you could have.</li>
          <li>A short list. A claim hides among the passes on one list and no more.</li>
          <li>The relayer and the network node can see your IP address. A VPN or Tor hides it from them.</li>
        </ul>
        <p>The charity is trusted to list real people. A proof shows money went to approved passes, not that each pass is a person.</p>
      </section>
    </>
  );
}
