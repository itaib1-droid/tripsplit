/** Monochrome shimmer blocks for loading states. */
export function SkeletonBlock({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-white/10 ${className}`}
      aria-hidden
    />
  );
}

export function SkeletonCard({ className = "" }: { className?: string }) {
  return <div className={`liquid-glass rounded-xl p-4 ${className}`}>
    <SkeletonBlock className="h-4 w-24" />
    <SkeletonBlock className="mt-3 h-6 w-32" />
  </div>;
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="liquid-glass flex items-center gap-3 rounded-xl p-3">
          <SkeletonBlock className="h-9 w-9 rounded-lg" />
          <div className="flex-1">
            <SkeletonBlock className="h-4 w-2/3" />
            <SkeletonBlock className="mt-2 h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
