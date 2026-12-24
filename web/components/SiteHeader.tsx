"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {useEffect, useState} from "react";

const LINKS = [
  ["/causes", "Causes"],
  ["/how-it-works", "How it works"],
  ["/privacy", "Privacy"],
  ["/contracts", "Contracts"],
  ["/pass", "My pass"],
] as const;

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const current = (href: string) => (path === href || (href === "/causes" && path.startsWith("/c/")) ? "page" : undefined);

  return (
    <header className="top">
      <Link href="/" className="brand">Handoff</Link>
      <button type="button" className="menu" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>
        {open ? "Close" : "Menu"}
      </button>
      <nav id="nav" className={open ? "open" : undefined} aria-label="Main">
        {LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
        <Link href="/new" className="button small" aria-current={current("/new")}>Start a cause</Link>
      </nav>
    </header>
  );
}
