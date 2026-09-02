import { SkeletonBlock, SkeletonCard, SkeletonRows } from "@/components/Skeleton";

export default function HomeLoading() {
  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <SkeletonBlock className="h-4 w-24" />
        <SkeletonBlock className="h-3 w-16" />
      </div>
      <SkeletonBlock className="h-10 w-3/4" />
      <div className="grid grid-cols-2 gap-2">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
      <SkeletonBlock className="h-4 w-20" />
      <SkeletonRows count={3} />
    </div>
  );
}
