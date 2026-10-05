"use client";

import { useEffect } from "react";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";

/**
 * Route-level error boundary. Renders a calm fallback instead of a white
 * screen, and captures the error so it reaches the logs. `digest` correlates a
 * server-thrown error here with its server-side log line.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Report it (so it reaches us), not just display it.
    Sentry.captureException(error);
    console.error(
      JSON.stringify({
        level: "error",
        event: "client_error_boundary",
        message: error.message,
        digest: error.digest,
      }),
    );
  }, [error]);

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-black px-6 text-center text-white">
      <div>
        <p className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
          Something went wrong
        </p>
        <p className="mt-2 text-sm text-gray-400">
          That’s on us, not you. Try again, or head back to your trips.
        </p>
      </div>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-white px-6 py-3 font-medium text-black transition-colors hover:bg-gray-100"
        >
          Try again
        </button>
        <Link
          href="/trips"
          className="rounded-lg border border-white/20 px-6 py-3 font-medium text-white transition-colors hover:bg-white hover:text-black"
        >
          My trips
        </Link>
      </div>
      {error.digest ? (
        <p className="text-xs text-gray-600">Reference: {error.digest}</p>
      ) : null}
    </div>
  );
}
