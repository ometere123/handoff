import {formatUnits} from "viem";

/** Test USD amounts, rounded down to cents so the page never shows more than the chain holds. */
export function usd(amount: bigint): string {
  const cents = amount / 10n ** 16n;
  return (Number(cents) / 100).toLocaleString("en-US", {maximumFractionDigits: 2});
}
export const whole = (amount: bigint) => Number(formatUnits(amount, 18)).toLocaleString("en-US", {maximumFractionDigits: 0});
export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

export function timeLeft(deadline: bigint, now = Date.now()): string {
  const seconds = Number(deadline) - Math.floor(now / 1000);
  if (seconds <= 0) return "closed";
  const days = Math.floor(seconds / 86400);
  if (days >= 1) return `${days} day${days > 1 ? "s" : ""} left`;
  const hours = Math.floor(seconds / 3600);
  if (hours >= 1) return `${hours} hour${hours > 1 ? "s" : ""} left`;
  return `${Math.max(1, Math.floor(seconds / 60))} minutes left`;
}
