"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISSED_KEY = "tripsplit:install-hint-dismissed";

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/**
 * Registers the service worker and offers the "add to home screen" hint on a
 * first visit: the real install prompt where the browser supports it, and the
 * Share-sheet instructions on iOS, which has no programmatic prompt.
 */
export default function PWA() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    // Never run the worker in development. Next reuses chunk FILENAMES across
    // rebuilds in dev while the contents change, so a cache-first worker hands
    // back a stale chunk and the app dies with ChunkLoadError — and because a
    // worker is origin-scoped, that survives new tabs and hard reloads. Tear
    // down anything left over from a production build on the same origin.
    if (process.env.NODE_ENV !== "production") {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          registrations.forEach((registration) => registration.unregister());
        })
        .catch(() => {});
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) => {
            keys
              .filter((key) => key.startsWith("tripsplit-"))
              .forEach((key) => caches.delete(key));
          })
          .catch(() => {});
      }
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // An unregistered worker only costs offline caching; the app still runs.
    });
  }, []);

  useEffect(() => {
    let dismissed = true;
    try {
      dismissed = localStorage.getItem(DISMISSED_KEY) === "1";
    } catch {
      dismissed = true;
    }
    if (dismissed || isStandalone()) return;

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    // iOS never fires beforeinstallprompt, so hint at the Share sheet instead.
    const ua = window.navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (isIos && isSafari) setShowIosHint(true);

    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Nothing to do — the hint simply returns next visit.
    }
    setPrompt(null);
    setShowIosHint(false);
  }

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice;
    dismiss();
  }

  if (!prompt && !showIosHint) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[60] px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="liquid-glass mx-auto flex max-w-md items-center gap-3 rounded-xl border border-white/20 px-4 py-3">
        <p className="flex-1 text-sm text-gray-300">
          {prompt ? (
            <>Add TripSplit to your home screen.</>
          ) : (
            <>
              Add to your home screen: tap Share, then{" "}
              <span className="text-white">Add to Home Screen</span>.
            </>
          )}
        </p>

        {prompt ? (
          <button
            type="button"
            onClick={install}
            className="shrink-0 rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-gray-100"
          >
            Add
          </button>
        ) : null}

        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="shrink-0 rounded-lg border border-white/20 px-3 py-2 text-sm text-gray-300 transition-colors hover:bg-white hover:text-black"
        >
          Not now
        </button>
      </div>
    </div>
  );
}
