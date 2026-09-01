"use client";

import { useEffect, useState } from "react";

type AnimatedHeadingProps = {
  /** Use \n to split into lines. */
  text: string;
  className?: string;
  style?: React.CSSProperties;
};

/**
 * Splits text into lines, then characters, and staggers each character in from
 * the left. Reserved for one headline moment at a time — the landing hero and
 * the balance statement on Home.
 */
export default function AnimatedHeading({
  text,
  className = "",
  style,
}: AnimatedHeadingProps) {
  const [mounted, setMounted] = useState(false);
  const lines = text.split("\n");

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <h1 className={className} style={style}>
      {lines.map((line, lineIndex) => (
        <span key={lineIndex} className="block">
          {line.split("").map((char, charIndex) => (
            <span
              key={charIndex}
              className="inline-block"
              style={{
                opacity: mounted ? 1 : 0,
                transform: mounted ? "translateX(0)" : "translateX(-18px)",
                transition: "opacity 500ms ease-out, transform 500ms ease-out",
                transitionDelay: `${lineIndex * line.length * 30 + charIndex * 30}ms`,
              }}
            >
              {char === " " ? "\u00A0" : char}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}
