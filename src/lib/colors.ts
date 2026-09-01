/**
 * Avatar colours — the one place actual colour appears in the product
 * (Section 6.1). Everything else stays black / white / gray-300.
 */
export const AVATAR_COLORS = [
  "#FFFFFF",
  "#7DD3FC",
  "#FCA5A5",
  "#FCD34D",
  "#86EFAC",
  "#F0ABFC",
  "#FDBA74",
  "#A5B4FC",
] as const;

export const DEFAULT_AVATAR_COLORS = ["#7DD3FC", "#FCA5A5"] as const;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
