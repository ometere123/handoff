import Link from "next/link";

export default function NotFound() {
  return (
    <section className="narrow">
      <h1>Nothing here.</h1>
      <p>The page you asked for does not exist.</p>
      <Link href="/" className="button">Go to the start</Link>
    </section>
  );
}
