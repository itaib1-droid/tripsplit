import Link from "next/link";

/**
 * Slim top bar inside a trip: the trip name is a one-tap route back out to the
 * Trip List, reachable from anywhere in the trip.
 */
export default function TripTopBar({ tripName }: { tripName: string }) {
  return (
    <Link
      href="/trips"
      className="liquid-glass mb-4 flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm transition-colors hover:bg-white/5"
      aria-label="Back to all trips"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0 text-gray-400"
        aria-hidden
      >
        <path d="M15 18l-6-6 6-6" />
      </svg>
      <span className="truncate font-medium">{tripName}</span>
      <span className="ml-auto shrink-0 text-xs text-gray-500">All trips</span>
    </Link>
  );
}
