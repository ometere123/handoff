"use client";

import {useRouter} from "next/navigation";
import {useState} from "react";
import {isAddress} from "viem";

export function OpenByAddress() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState(false);
  return (
    <form className="lookup" onSubmit={(e) => {
      e.preventDefault();
      if (isAddress(value.trim())) router.push(`/c/${value.trim()}`);
      else setWrong(true);
    }}>
      <label>Sale address
        <input value={value} placeholder="0x…" spellCheck={false} autoComplete="off"
          onChange={(e) => (setValue(e.target.value), setWrong(false))} />
      </label>
      <button type="submit" className="button quiet">Open</button>
      {wrong && <p className="problem" role="alert">That is not an address.</p>}
    </form>
  );
}
