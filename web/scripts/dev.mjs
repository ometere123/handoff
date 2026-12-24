// Runs the site on this machine only. The local relayer may use the testnet key in the repository's .env.
import {spawn} from "node:child_process";
import {readEnv} from "./env.mjs";
import "./copy-artifacts.mjs";

process.env.RELAYER_KEY ??= readEnv().PRIVATE_KEY;
const next = new URL("../node_modules/next/dist/bin/next", import.meta.url).pathname;
spawn(process.execPath, [next, "dev", "-H", "127.0.0.1", ...process.argv.slice(2)], {stdio: "inherit"})
  .on("exit", (code) => process.exit(code ?? 0));
