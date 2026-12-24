"use client";

import {useState, type ReactNode} from "react";
import {addressUrl, errorText, txUrl} from "@/lib/chain";
import {short} from "@/lib/format";

/** Runs one action at a time and keeps what happened, so a button never looks dead. */
export function useAction() {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const run = async (label: string, work: (say: (step: string) => void) => Promise<void>) => {
    setBusy(label);
    setError(undefined);
    try {
      await work(setBusy);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(undefined);
    }
  };
  return {busy, error, run};
}

export function Button({children, busy, quiet, ...rest}: {
  children: ReactNode; busy?: string; quiet?: boolean; disabled?: boolean; onClick?: () => void;
}) {
  return (
    <button type="button" className={quiet ? "button quiet" : "button"} {...rest} disabled={rest.disabled || !!busy}>
      {busy ? <><span className="spinner" aria-hidden />{busy}</> : children}
    </button>
  );
}

export const Problem = ({text}: {text?: string}) => (text ? <p className="problem" role="alert">{text}</p> : null);

export const Address = ({value, label}: {value: string; label?: string}) => (
  <a className="address" href={addressUrl(value)} target="_blank" rel="noreferrer">{label ?? short(value)}</a>
);

export const Tx = ({hash, label = "View on BscScan"}: {hash: string; label?: string}) => (
  <a href={txUrl(hash)} target="_blank" rel="noreferrer">{label}</a>
);

export function Figure({value, unit, label, note}: {value: string; unit?: string; label: string; note?: ReactNode}) {
  return (
    <div className="figure">
      <span className="figure-label">{label}</span>
      <span className="figure-value">{value}{unit && <small>{unit}</small>}</span>
      {note && <span className="figure-note">{note}</span>}
    </div>
  );
}

export function Copy({text, label}: {text: string; label: string}) {
  const [done, setDone] = useState(false);
  return (
    <Button quiet onClick={() => void navigator.clipboard.writeText(text).then(() => {
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    })}>{done ? "Copied" : label}</Button>
  );
}
