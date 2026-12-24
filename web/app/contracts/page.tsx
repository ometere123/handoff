import type {Metadata} from "next";
import {SOURCE_URL, VERIFIER} from "@/lib/content";
import {EXPLORER, LAUNCHER_FACTORY, PORTAL, TEST_USD, VAULT_FACTORY} from "@/lib/deployment";

export const metadata: Metadata = {title: "Contracts"};

const CONTRACTS = [
  ["HandoffLauncherFactory", LAUNCHER_FACTORY, "Creates a sale only for terms the charity signed."],
  ["HandoffVaultFactory", VAULT_FACTORY, "Creates a vault only for a launch by one of those sales."],
  ["Semaphore verifier", VERIFIER, "Checks a recipient's proof."],
  ["Flap Portal", PORTAL, "Flap's contract, which launches the coin."],
  ["Test USD", TEST_USD, "Flap's test money. Anyone can mint it."],
] as const;

const EVIDENCE = [
  ["The last ticket launches the coin and locks half for recipients", "0x9b2ce4683b257361d98ef341482f8fb88a9ef241a3766fce13528d6f90cdc993"],
  ["A claim made from this site's claim page", "0xe462facb2b8586451db752bd4a43e7b4957361bfb6734cca5485870204da4868"],
  ["The same pass trying again, refused", "0xab19adcf67dc3e45b1085fa3326919502c35a6c2991023bcfab35d1df9c84307"],
  ["Trading tax paying a second round's claim", "0xed59868c9189e732488e04a07f31e99b90cdab47f2b2ce5b922089ee3e44408b"],
] as const;

export default function ContractsPage() {
  return (
    <>
      <section className="page-head">
        <h1>Contracts</h1>
        <p>Deployed on BNB testnet, chain 97. <a href={SOURCE_URL} target="_blank" rel="noreferrer">Read the source</a>.</p>
      </section>

      <section>
        <dl className="addresses">
          {CONTRACTS.map(([name, address, what]) => (
            <div key={name}>
              <dt>{name}<small>{what}</small></dt>
              <dd><a href={`${EXPLORER}/address/${address}`} target="_blank" rel="noreferrer">{address}</a></dd>
            </div>
          ))}
        </dl>
        <p className="note">Each cause has its own sale and vault. Their links are on the cause's page.</p>
      </section>

      <section>
        <h2>Transactions you can check</h2>
        <ul className="evidence">
          {EVIDENCE.map(([what, hash]) => (
            <li key={hash}><a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer">{what}</a></li>
          ))}
        </ul>
      </section>

      <section>
        <h2>What you are trusting</h2>
        <ul>
          <li>No Handoff contract has a function that pays the organiser, and a sale cannot be changed once opened.</li>
          <li>Flap's Guardian, and only the Guardian, can upgrade vault logic. This is Flap's recommended pattern.</li>
          <li>The contracts are unaudited, and Flap has not approved these factories.</li>
        </ul>
      </section>
    </>
  );
}
