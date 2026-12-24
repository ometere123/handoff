// The signature picture: one sealed card per pass, all alike. A stamp shows that a share was paid, never whose.
"use client";

import {useEffect, useLayoutEffect, useRef, useState} from "react";

type Card = {id: number; paid: boolean; tilt: number};

const shuffle = <T,>(items: T[]) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

function deal(count: number, paid: number): Card[] {
  const stamped = new Set(shuffle(Array.from({length: count}, (_, i) => i)).slice(0, paid));
  return Array.from({length: count}, (_, id) => ({id, paid: stamped.has(id), tilt: Math.round(Math.random() * 16 - 8)}));
}

export function Cards({count, paid, share}: {count: number; paid: number; share: string}) {
  const [cards, setCards] = useState(() => deal(count, paid));
  const [asked, setAsked] = useState(false);
  const [mixing, setMixing] = useState(false);
  const nodes = useRef(new Map<number, HTMLElement>());
  const before = useRef(new Map<number, DOMRect>());

  useEffect(() => {
    setCards(deal(count, paid));
  }, [count, paid]);

  // Each card glides from where it was to where it now is.
  useLayoutEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [id, node] of nodes.current) {
      const was = before.current.get(id);
      if (!was) continue;
      const now = node.getBoundingClientRect();
      node.animate([{transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)`}, {transform: "none"}],
        {duration: 420, easing: "cubic-bezier(.2,.8,.2,1)"});
    }
    before.current.clear();
  }, [cards]);

  const whoWasIt = async () => {
    setMixing(true);
    for (let i = 0; i < 3; i++) {
      for (const [id, node] of nodes.current) before.current.set(id, node.getBoundingClientRect());
      setCards((current) => {
        const flags = shuffle(current.map((c) => c.paid));
        return shuffle(current).map((c, k) => ({...c, paid: flags[k]!}));
      });
      await new Promise((done) => setTimeout(done, 460));
    }
    setMixing(false);
    setAsked(true);
  };

  return (
    <div className="cards">
      <ul className="card-grid" aria-label={`${paid} of ${count} shares paid`}>
        {cards.map((card) => (
          <li key={card.id} className={card.paid ? "card paid" : "card"}
            ref={(node) => void (node ? nodes.current.set(card.id, node) : nodes.current.delete(card.id))}>
            <svg viewBox="0 0 60 44" aria-hidden preserveAspectRatio="none"><path d="M1 1 30 25 59 1" /></svg>
            {card.paid && <span className="stamp" style={{rotate: `${card.tilt}deg`}}>Paid<b>{share}</b></span>}
          </li>
        ))}
      </ul>
      <div className="cards-ask">
        <p className="count"><strong>{paid}</strong> of {count} paid</p>
        <button type="button" className="button quiet" onClick={() => void whoWasIt()} disabled={mixing || paid === 0}>
          Who was it?
        </button>
      </div>
      <p className="answer" aria-live="polite">
        {asked && "Nobody can tell. The stamp moves each time, because nothing on the chain says which card it belongs to."}
      </p>
    </div>
  );
}
