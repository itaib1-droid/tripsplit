/**
 * Fixed full-screen Bali footage behind the whole app, so every in-app page
 * shares the landing hero's atmosphere. A dark scrim keeps the monochrome UI
 * and its numbers fully legible; the liquid-glass cards frost the moving video
 * behind them. The radial gradient underneath is the fallback while the video
 * loads or if it cannot play.
 */
export default function VideoBackground() {
  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(120%_120%_at_20%_0%,#161616_0%,#0a0a0a_40%,#000000_100%)]" />
      <video
        className="absolute inset-0 h-full w-full object-cover"
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        src="/hero.mp4"
      />
      {/* Readability scrim: a flat tint plus a top→bottom gradient that darkens
          under the content and the bottom nav. */}
      <div className="absolute inset-0 bg-black/60" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/45 to-black/75" />
    </div>
  );
}
