"use client";

import Link from "next/link";
import AnimatedHeading from "./AnimatedHeading";
import FadeIn from "./FadeIn";

/**
 * Landing hero — Section 6.2.
 *
 * Background: public/hero.mp4 — aerial Bali coastline (dramatic cliffs and
 * turquoise water), sourced from Pexels (clip 6981336, Mikhail Nilov) under the
 * Pexels license (free, commercial use, no attribution required). Plays raw,
 * no overlay, per the spec. The radial gradient behind it is the fallback shown
 * while the video loads or if it cannot play.
 *
 * Copy (headline / subheading / tag) is easy to change — edit the strings and
 * keep the classes and animation timings exactly as they are.
 */
export default function Hero() {
  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden">
      {/* Placeholder backdrop — visible until public/hero.mp4 exists. */}
      <div
        aria-hidden
        className="absolute inset-0 h-full w-full bg-[radial-gradient(120%_120%_at_20%_10%,#2a2a2a_0%,#0d0d0d_45%,#000000_100%)]"
      />

      <video
        className="absolute inset-0 h-full w-full object-cover"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        src="/hero.mp4"
      />

      <div className="safe-top relative flex min-h-[100dvh] flex-col px-6 md:px-12 lg:px-16">
        <nav className="liquid-glass flex items-center justify-between rounded-xl px-4 py-2">
          <span className="text-2xl font-semibold tracking-tight">TripSplit</span>
          <Link
            href="/login"
            className="rounded-lg bg-white px-6 py-2 text-sm font-medium text-black transition-colors hover:bg-gray-100"
          >
            Log In
          </Link>
        </nav>

        <div className="flex flex-1 flex-col justify-end pb-12 lg:grid lg:grid-cols-2 lg:items-end lg:pb-16">
          <div>
            <AnimatedHeading
              text={"Split expenses.\nEnjoy the trip."}
              className="mb-4 text-4xl font-normal md:text-5xl lg:text-6xl xl:text-7xl"
              style={{ letterSpacing: "-0.04em" }}
            />

            <FadeIn delay={800} duration={1000}>
              <p className="mb-5 text-base text-gray-300 md:text-lg">
                Track shared costs with your travel partner, in real time,
                wherever you go.
              </p>
            </FadeIn>

            <FadeIn delay={1200} duration={1000}>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/signup"
                  className="rounded-lg bg-white px-8 py-3 font-medium text-black transition-colors hover:bg-gray-100"
                >
                  Sign Up
                </Link>
                <Link
                  href="/login"
                  className="liquid-glass rounded-lg border border-white/20 px-8 py-3 font-medium text-white transition-colors hover:bg-white hover:text-black"
                >
                  Log In
                </Link>
              </div>
            </FadeIn>
          </div>

          <div className="mt-10 lg:mt-0 lg:flex lg:justify-end">
            <FadeIn delay={1400} duration={1000}>
              <div className="liquid-glass inline-block rounded-xl border border-white/20 px-6 py-3">
                <span className="text-lg font-light md:text-xl lg:text-2xl">
                  Track. Split. Settle.
                </span>
              </div>
            </FadeIn>
          </div>
        </div>
      </div>
    </div>
  );
}
