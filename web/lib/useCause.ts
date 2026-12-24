"use client";

import {useCallback, useEffect, useState} from "react";
import {getAddress, isAddress, type Address} from "viem";
import {launcherAbi, portalAbi, usdAbi, vaultAbi} from "./abi";
import {client, errorText} from "./chain";
import {loadCauses, type Cause} from "./causes";
import {LAUNCHER_FACTORY, PORTAL, TEST_USD} from "./deployment";

export type Round = {id: bigint; share: bigint; openedAt: bigint; claims: number; closed: boolean};

export type CauseState = Awaited<ReturnType<typeof read>>;

async function read(launcher: Address) {
  // A link could point anywhere. Only contracts the Portal records as made by our factory are shown.
  const record = await client.readContract({address: PORTAL, abi: portalAbi, functionName: "getLauncher", args: [launcher]});
  if (record.launcherFactory !== getAddress(LAUNCHER_FACTORY)) throw new Error("This is not a Handoff cause.");

  const sale = <N extends "name" | "symbol" | "organiser" | "charity" | "ticketPrice" | "ticketCount" | "ticketsSold" |
    "passCount" | "passRoot" | "saleDeadline" | "launched" | "token" | "vault">(functionName: N) =>
    client.readContract({address: launcher, abi: launcherAbi, functionName});
  const [name, symbol, organiser, charity, ticketPrice, ticketCount, ticketsSold, passCount, passRoot, saleDeadline,
    launched, token, vault] = await Promise.all([
    sale("name"), sale("symbol"), sale("organiser"), sale("charity"), sale("ticketPrice"), sale("ticketCount"),
    sale("ticketsSold"), sale("passCount"), sale("passRoot"), sale("saleDeadline"), sale("launched"), sale("token"),
    sale("vault"),
  ]);
  const base = {launcher, name, symbol, organiser, charity, ticketPrice, ticketCount, ticketsSold, passCount,
    passRoot, saleDeadline, launched, token, vault};
  if (!launched) return {...base, funds: undefined};

  const [totalPaid, totalClaims, reserved, roundCount, balance] = await Promise.all([
    client.readContract({address: vault, abi: vaultAbi, functionName: "totalPaid"}),
    client.readContract({address: vault, abi: vaultAbi, functionName: "totalClaims"}),
    client.readContract({address: vault, abi: vaultAbi, functionName: "reserved"}),
    client.readContract({address: vault, abi: vaultAbi, functionName: "roundCount"}),
    client.readContract({address: TEST_USD, abi: usdAbi, functionName: "balanceOf", args: [vault]}),
  ]);
  // The twelve newest rounds are enough for the page.
  const ids = Array.from({length: Number(roundCount > 12n ? 12n : roundCount)}, (_, i) => roundCount - BigInt(i)).reverse();
  const rounds: Round[] = await Promise.all(ids.map(async (id) => {
    const [share, openedAt, claims, closed] = await client.readContract(
      {address: vault, abi: vaultAbi, functionName: "rounds", args: [id]});
    return {id, share, openedAt, claims, closed};
  }));
  // Money that has arrived but is not yet in a round, counted even if the vault has not looked yet.
  const waiting = balance - reserved;
  // Tax may not have been counted by the vault yet, so "received" is what it paid out plus what it holds.
  const received = totalPaid + balance;
  return {...base, funds: {received, paid: totalPaid, claims: totalClaims, held: balance, waiting, rounds}};
}

/** The words this site has for a cause, if it lists it. Everything else is read from the chain. */
export function useCauseInfo(address: string) {
  const [info, setInfo] = useState<Cause>();
  useEffect(() => void loadCauses().then((all) =>
    setInfo(all.find((c) => c.launcher.toLowerCase() === address.toLowerCase()))), [address]);
  return info;
}

export function useCause(address: string | undefined) {
  const [state, setState] = useState<CauseState>();
  const [error, setError] = useState<string>();

  const refresh = useCallback(async () => {
    if (!address || !isAddress(address)) return setError("That is not an address.");
    try {
      setState(await read(getAddress(address)));
      setError(undefined);
    } catch (e) {
      setError(errorText(e));
    }
  }, [address]);

  useEffect(() => {
    setState(undefined);
    void refresh();
    const timer = setInterval(() => void refresh(), 8000);
    return () => clearInterval(timer);
  }, [refresh]);

  return {state, error: state ? undefined : error, refresh};
}
