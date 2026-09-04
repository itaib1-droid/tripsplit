import Link from "next/link";

/** The always-visible + button on Home and Expenses. */
export default function AddExpenseButton({ tripId }: { tripId: string }) {
  return (
    <Link
      href={`/trips/${tripId}/expenses/new`}
      aria-label="Add expense"
      className="fixed bottom-24 right-[max(1rem,calc(50%-13rem))] z-50 flex h-14 w-14 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform hover:scale-105 active:scale-95"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
    </Link>
  );
}
