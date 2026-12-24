"use client";

import Link from "next/link";
import {useEffect, useState} from "react";
import {loadCauses, type Cause} from "@/lib/causes";
import {usd} from "@/lib/format";
import {useCause} from "@/lib/useCause";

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

export function CauseList() {
  const [causes, setCauses] = useState<Cause[]>();
  useEffect(() => void loadCauses().then(setCauses), []);

  if (causes === undefined) return <div className="skeleton" />;
  if (causes.length === 0) return <p>No causes are listed yet. <Link href="/new">Start one.</Link></p>;
  return <div className="cause-list">{causes.map((c) => <CauseRow key={c.launcher} cause={c} />)}</div>;
}
