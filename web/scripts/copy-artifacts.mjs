// Semaphore's proving files, served from this site so no third party sees who is making a proof.
// Depths 4 to 10 cover a list of 10 to 1,024 passes.
import {copyFileSync, mkdirSync} from "node:fs";
import {fileURLToPath} from "node:url";

const from = (name) => fileURLToPath(new URL(`../node_modules/@zk-kit/semaphore-artifacts/${name}`, import.meta.url));
const to = fileURLToPath(new URL("../public/zk/", import.meta.url));
mkdirSync(to, {recursive: true});
for (let depth = 4; depth <= 10; depth++) {
  for (const ext of ["wasm", "zkey"]) copyFileSync(from(`semaphore-${depth}.${ext}`), `${to}semaphore-${depth}.${ext}`);
}
