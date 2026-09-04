import { SkeletonBlock, SkeletonRows } from "@/components/Skeleton";

export default function TripsLoading() {
  return (
    <div className="mx-auto min-h-[100dvh] max-w-md px-4 pt-10">
      <SkeletonBlock className="h-8 w-40" />
      <div className="mt-6">
        <SkeletonBlock className="h-12 w-full" />
      </div>
      <div className="mt-6">
        <SkeletonRows count={4} />
      </div>
    </div>
  );
}
