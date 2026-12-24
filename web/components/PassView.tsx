"use client";

import {useEffect, useState} from "react";
import {Button, Copy, Problem, useAction} from "./ui";
import {download, forgetPass, importPass, makePass, passFile, savedPass, type Pass} from "@/lib/passes";

export function PassView() {
  // Storage only exists in the browser, so the saved pass is read after the first render.
  const [pass, setPass] = useState<Pass>();
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    setPass(savedPass());
    setLooked(true);
  }, []);
  const {error, run} = useAction();
  const save = (p = pass!) => download("handoff-pass.json", passFile(p));

  return (
    <section className="narrow">
      <h1>Your pass</h1>
      <p>
        A pass lets you claim without saying who you are. It has two halves. The secret half stays on this device. The
        public half goes to the charity, so it can put you on its list.
      </p>
      {!looked ? <div className="skeleton tall" /> : !pass ? (
        <div className="panel">
          <Button onClick={() => {
            const made = makePass();
            setPass(made);
            save(made);
          }}>Make my pass</Button>
          <p className="note">A backup file downloads at once. Keep it: nobody can replace a lost pass.</p>
          <label className="file">I already have a pass file
            <input type="file" accept="application/json" onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run("Reading", async () => setPass(await importPass(file)));
            }} />
          </label>
          <Problem text={error} />
        </div>
      ) : (
        <div className="panel">
          <h2>Send this public half to the charity</h2>
          <p className="commitment">{String(pass.commitment)}</p>
          <div className="row">
            <Copy text={String(pass.commitment)} label="Copy public half" />
            <Button quiet onClick={() => save()}>Save backup file</Button>
          </div>
          <p className="note">It cannot be used to claim. The charity will know it is yours, but cannot tell which claim was made with it.</p>
          <button type="button" className="link danger" onClick={() => {
            if (confirm("Remove the pass from this device? Without your backup file you can never claim with it again.")) {
              forgetPass();
              setPass(undefined);
            }
          }}>Remove pass from this device</button>
        </div>
      )}
    </section>
  );
}
