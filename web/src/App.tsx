import {Link, usePath} from "./router";
import {CausePage} from "./pages/Cause";
import {ClaimPage} from "./pages/Claim";
import {Home} from "./pages/Home";
import {NewPage} from "./pages/New";
import {PassPage} from "./pages/Pass";

export function App() {
  const path = usePath();
  const cause = /^\/c\/(0x[0-9a-fA-F]{40})(\/claim)?\/?$/.exec(path);
  return (
    <>
      <header className="top">
        <Link href="/" className="brand">Handoff</Link>
        <nav>
          <Link href="/pass">My pass</Link>
          <Link href="/new">Start a cause</Link>
        </nav>
      </header>
      <main>
        {cause ? (cause[2] ? <ClaimPage key={cause[1]} launcher={cause[1]!} /> : <CausePage key={cause[1]} launcher={cause[1]!} />)
          : path === "/pass" ? <PassPage />
            : path === "/new" ? <NewPage />
              : path === "/" ? <Home />
                : <section className="narrow"><h1>Nothing here.</h1><p><Link href="/">Go to the start</Link></p></section>}
      </main>
      <footer>
        <p>BNB testnet only, with test money. Unaudited. A donation, not an investment.</p>
        <p><a href="https://github.com/ometere123/handoff" target="_blank" rel="noreferrer">Source code</a></p>
      </footer>
    </>
  );
}
