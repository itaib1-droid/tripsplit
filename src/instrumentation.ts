import * as Sentry from "@sentry/nextjs";

// Loads the right Sentry init for the active server runtime.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

// Reports errors thrown in server components, route handlers and server actions.
export const onRequestError = Sentry.captureRequestError;
