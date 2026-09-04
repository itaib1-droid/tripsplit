import { SkeletonBlock } from "@/components/Skeleton";

export default function SettleLoading() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-7 w-28" />
      <SkeletonBlock className="h-24 w-full" />
      <SkeletonBlock className="h-11 w-full" />
      <SkeletonBlock className="h-11 w-full" />
    </div>
  );
}
