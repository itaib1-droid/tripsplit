import { SkeletonBlock, SkeletonCard } from "@/components/Skeleton";

export default function SettingsLoading() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-7 w-28" />
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </div>
  );
}
