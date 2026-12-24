// A pass is a Semaphore identity. Its secret is created here and never sent anywhere.
import {Identity} from "@semaphore-protocol/identity";

const KEY = "handoff.pass";

export type Pass = {secret: string; commitment: bigint};

const open = (secret: string): Pass => ({secret, commitment: Identity.import(secret).commitment});

export function savedPass(): Pass | undefined {
  try {
    const secret = localStorage.getItem(KEY);
    return secret ? open(secret) : undefined;
  } catch {
    return undefined;
  }
}

export function makePass(): Pass {
  const pass = open(new Identity().export());
  localStorage.setItem(KEY, pass.secret);
  return pass;
}

export function forgetPass() {
  localStorage.removeItem(KEY);
}

export const passFile = (pass: Pass) =>
  JSON.stringify({type: "handoff-pass", secret: pass.secret, commitment: pass.commitment.toString()}, null, 2);

export async function importPass(file: File): Promise<Pass> {
  const data = JSON.parse(await file.text()) as {type?: string; secret?: string};
  if (data.type !== "handoff-pass" || !data.secret) throw new Error("That is not a Handoff pass file.");
  const pass = open(data.secret);
  localStorage.setItem(KEY, pass.secret);
  return pass;
}

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], {type: "application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
