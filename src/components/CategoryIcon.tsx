import type { CategoryId } from "@/lib/categories";

/**
 * Monochrome category icons (stroke: currentColor) — the palette stays
 * black/white; only avatar colours carry hue.
 */
const PATHS: Record<CategoryId, React.ReactNode> = {
  food: (
    <>
      <path d="M6 3v8a2 2 0 0 0 4 0V3" />
      <path d="M8 11v10" />
      <path d="M17 3c-1.7 0-3 2-3 5s1.3 4 3 4v9" />
    </>
  ),
  groceries: (
    <>
      <path d="M4 8h16l-1.5 11a2 2 0 0 1-2 1.8H7.5a2 2 0 0 1-2-1.8Z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </>
  ),
  transport: (
    <>
      <path d="M5 17h14" />
      <path d="M6 17v2M18 17v2" />
      <path d="M4 13l1.5-5A2 2 0 0 1 7.4 6.5h9.2A2 2 0 0 1 18.5 8L20 13v4H4Z" />
      <path d="M7.5 14.5h.01M16.5 14.5h.01" />
    </>
  ),
  lodging: (
    <>
      <path d="M3 18V7" />
      <path d="M3 12h18v6" />
      <path d="M7 12V9.5A1.5 1.5 0 0 1 8.5 8h3A1.5 1.5 0 0 1 13 9.5V12" />
      <path d="M21 18v-4" />
    </>
  ),
  activities: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5 10 10l-1.5 5.5L14 14Z" />
    </>
  ),
  shopping: (
    <>
      <path d="M5 7h14l-1 13H6Z" />
      <path d="M9 10V6a3 3 0 0 1 6 0v4" />
    </>
  ),
  other: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4l2.5 2.5" />
    </>
  ),
};

export default function CategoryIcon({
  category,
  size = 18,
  className = "",
}: {
  category: CategoryId;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {PATHS[category] ?? PATHS.other}
    </svg>
  );
}
