import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The multi-trip restructure moved the old top-level routes under
  // /trips/[tripId]. Installed PWAs captured start_url "/home" at install time,
  // and old bookmarks point at the former routes — redirect them into the new
  // app so nothing 404s without a reinstall. 307 (temporary): don't let
  // browsers cache these permanently.
  async redirects() {
    return [
      { source: "/home", destination: "/trips", permanent: false },
      { source: "/expenses", destination: "/trips", permanent: false },
      { source: "/expenses/:path*", destination: "/trips", permanent: false },
      { source: "/settle", destination: "/trips", permanent: false },
      { source: "/settings", destination: "/trips", permanent: false },
      { source: "/setup", destination: "/pair", permanent: false },
    ];
  },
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
