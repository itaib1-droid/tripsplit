"use client";

import { useState } from "react";

/** Shows an invite link with a one-tap copy — no email provider needed. */
export default function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <input
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full truncate rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-xs text-gray-300 outline-none"
      />
      <button
        type="button"
        onClick={copy}
        className="shrink-0 rounded-lg bg-white px-3 py-2 text-xs font-medium text-black transition-colors hover:bg-gray-100"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
