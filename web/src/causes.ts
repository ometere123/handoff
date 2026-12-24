// The public halves of a cause's passes. The vault stores only their Merkle root, and a proof needs the list.
// The list identifies nobody, so it can be published. Whatever its source, it is checked against the root.
import {Group} from "@semaphore-protocol/group";
import {fromHex, toHex} from "viem";

export type Cause = {launcher: `0x${string}`; title: string; story: string; charityName: string; demo?: boolean};

export async function loadCauses(): Promise<Cause[]> {
  try {
    const response = await fetch("/causes.json", {cache: "no-store"});
    return response.ok ? await response.json() : [];
  } catch {
    return [];
  }
}

export const rootOf = (commitments: bigint[]) => new Group(commitments).root;

/** Packs a list into a link fragment. Browsers never send the fragment to a server. */
export function packList(commitments: bigint[]): string {
  const bytes = new Uint8Array(commitments.length * 32);
  commitments.forEach((c, i) => bytes.set(fromHex(toHex(c, {size: 32}), "bytes"), i * 32));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function unpackList(packed: string): bigint[] {
  const raw = atob(packed.replaceAll("-", "+").replaceAll("_", "/"));
  const list: bigint[] = [];
  for (let i = 0; i + 32 <= raw.length; i += 32) {
    list.push(BigInt(toHex(Uint8Array.from(raw.slice(i, i + 32), (ch) => ch.charCodeAt(0)))));
  }
  return list;
}

export async function loadList(root: bigint): Promise<bigint[] | undefined> {
  const stored = `handoff.list.${root}`;
  const matches = (list: bigint[]) => list.length > 0 && rootOf(list) === root;
  const fragment = new URLSearchParams(location.hash.slice(1)).get("list");
  const candidates: (() => Promise<bigint[]>)[] = [
    async () => unpackList(fragment ?? ""),
    async () => unpackList(localStorage.getItem(stored) ?? ""),
    async () => ((await (await fetch(`/lists/${root}.json`)).json()) as {commitments: string[]}).commitments.map(BigInt),
  ];
  for (const candidate of candidates) {
    try {
      const list = await candidate();
      if (matches(list)) {
        localStorage.setItem(stored, packList(list));
        return list;
      }
    } catch {
      // try the next source
    }
  }
  return undefined;
}
