"use client";

export default function ErrorPage({reset}: {error: Error; reset: () => void}) {
  return (
    <section className="narrow">
      <h1>Something broke.</h1>
      <p>Nothing was sent. Try the page again.</p>
      <button type="button" className="button" onClick={reset}>Try again</button>
    </section>
  );
}
