import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Do not reuse a cached RSC payload for a dynamic route across
    // navigations. After an add/edit/delete/settle, tapping back to Home or
    // Expenses refetches and re-derives the balance from scratch, so the
    // numbers can never lag behind the data. Skeletons (loading.tsx) keep the
    // refetch feeling instant.
    staleTimes: {
      dynamic: 0,
    },
  },
};

export default nextConfig;
