import type { Metadata, Viewport } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import PWA from "@/components/PWA";
import OfflineBanner from "@/components/OfflineBanner";
import OfflineQueueProvider from "@/components/OfflineQueueProvider";
import OfflineQueueStatus from "@/components/OfflineQueueStatus";
import "./globals.css";

export const metadata: Metadata = {
  title: "TripSplit",
  description:
    "Expense splitting for two people on a trip. Always know who owes whom.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TripSplit",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin=""
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased">
        <OfflineQueueProvider>
          {children}
          <OfflineQueueStatus />
        </OfflineQueueProvider>
        <OfflineBanner />
        <PWA />
        <SpeedInsights />
      </body>
    </html>
  );
}
