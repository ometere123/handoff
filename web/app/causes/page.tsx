import type {Metadata} from "next";
import {CauseList} from "@/components/CauseList";
import {OpenByAddress} from "@/components/OpenByAddress";

export const metadata: Metadata = {title: "Causes"};

export default function CausesPage() {
  return (
    <>
      <section className="page-head">
        <h1>Causes</h1>
        <p>Every figure here is read from the chain when you open the page.</p>
      </section>
      <section>
        <CauseList />
      </section>
      <section>
        <h2>Have a sale address?</h2>
        <p>Any sale opened through Handoff can be viewed, listed here or not.</p>
        <OpenByAddress />
      </section>
    </>
  );
}
