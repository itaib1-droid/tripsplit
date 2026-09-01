"use client";

import { useEffect, useState } from "react";

type FadeInProps = {
  children: React.ReactNode;
  /** ms to wait after mount before fading in */
  delay?: number;
  /** ms the fade itself takes */
  duration?: number;
  className?: string;
};

/**
 * Starts at opacity 0 and transitions to 1 after `delay`.
 * Used for stat cards, the balance statement and the recent-expenses list —
 * content that should settle into place rather than pop in.
 */
export default function FadeIn({
  children,
  delay = 0,
  duration = 1000,
  className = "",
}: FadeInProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);

  return (
    <div
      className={`transition-opacity ${visible ? "opacity-100" : "opacity-0"} ${className}`}
      style={{ transitionDuration: `${duration}ms` }}
    >
      {children}
    </div>
  );
}
