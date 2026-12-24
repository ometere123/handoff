import Link from "next/link";
import {SOURCE_URL} from "@/lib/content";

export function SiteFooter() {
  return (
    <footer>
      <div className="foot-about">
        <Link href="/" className="brand">Handoff</Link>
        <p>Launch a coin for a cause. Everyone can check the money arrived. Nobody can see who received it.</p>
      </div>
      <div>
        <h3>Use it</h3>
        <Link href="/causes">Causes</Link>
        <Link href="/pass">My pass</Link>
        <Link href="/new">Start a cause</Link>
      </div>
      <div>
        <h3>Understand it</h3>
        <Link href="/how-it-works">How it works</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/contracts">Contracts</Link>
        <a href={SOURCE_URL} target="_blank" rel="noreferrer">Source code</a>
      </div>
      <p className="foot-note">BNB testnet only, with test money. Unaudited. A donation, not an investment.</p>
    </footer>
  );
}
