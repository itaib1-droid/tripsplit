"use client";

import { useEffect, useState } from "react";
import AnimatedHeading from "./AnimatedHeading";

const SESSION_KEY = "tripsplit:balance-animated";

/**
 * The largest element on Home.
 *
 * Section 6.3: the AnimatedHeading treatment runs once per session on first
 * load — a moment, not a tic on every render. After that it renders plainly.
 */
export default function BalanceStatement({
  text,
  className,
}: {
  text: string;
  className: string;
}) {
  const [animate, setAnimate] = useState<boolean | null>(null);

  useEffect(() => {
    let alreadyPlayed = false;
    try {
      alreadyPlayed = sessionStorage.getItem(SESSION_KEY) === "1";
      if (!alreadyPlayed) sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Private mode / storage blocked — just skip the animation.
      alreadyPlayed = true;
    }
    setAnimate(!alreadyPlayed);
  }, []);

  const lines = text.split("\n");

  // Until the effect runs, render the same markup statically so there is no
  // flash and no hydration mismatch.
  if (animate !== true) {
    return (
      <h1 className={className} style={{ letterSpacing: "-0.04em" }}>
        {lines.map((line, i) => (
          <span key={i} className="block">
            {line}
          </span>
        ))}
      </h1>
    );
  }

  return (
    <AnimatedHeading
      text={text}
      className={className}
      style={{ letterSpacing: "-0.04em" }}
    />
  );
}
