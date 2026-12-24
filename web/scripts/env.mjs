import {readFileSync} from "node:fs";

/** The repository's git-ignored .env: the testnet RPC and a testnet-only key. */
export function readEnv() {
  try {
    return Object.fromEntries(readFileSync(new URL("../../.env", import.meta.url), "utf8").split("\n")
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
  } catch {
    return {};
  }
}
