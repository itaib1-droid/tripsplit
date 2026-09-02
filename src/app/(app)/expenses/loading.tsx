import { SkeletonBlock, SkeletonRows } from "@/components/Skeleton";

export default function ExpensesLoading() {
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <SkeletonBlock className="h-7 w-32" />
        <SkeletonBlock className="h-3 w-16" />
      </div>
      <SkeletonBlock className="h-12 w-full" />
      <SkeletonBlock className="h-11 w-full" />
      <SkeletonRows count={6} />
    </div>
  );
}
