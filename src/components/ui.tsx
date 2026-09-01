import Link from "next/link";
import { initials } from "@/lib/colors";

export function GlassCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`liquid-glass rounded-xl p-4 ${className}`}>{children}</div>
  );
}

export function PrimaryButton({
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`rounded-lg bg-white px-6 py-3 font-medium text-black transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

export function GlassButton({
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`liquid-glass rounded-lg border border-white/20 px-6 py-3 font-medium text-white transition-colors hover:bg-white hover:text-black disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}

export const inputClass =
  "w-full rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-white " +
  "placeholder:text-gray-500 outline-none transition-colors " +
  "focus:border-white/50 focus:bg-white/10";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-gray-300">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-gray-500">{hint}</span> : null}
    </label>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-sm text-white"
    >
      {children}
    </p>
  );
}

export function Avatar({
  name,
  color,
  size = 28,
}: {
  name: string;
  color: string;
  size?: number;
}) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-medium text-black"
      style={{
        backgroundColor: color,
        width: size,
        height: size,
        fontSize: size * 0.4,
      }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="relative flex min-h-[100svh] flex-col bg-[radial-gradient(120%_120%_at_20%_10%,#1c1c1c_0%,#0a0a0a_45%,#000000_100%)] px-6 pt-6 md:px-12 lg:px-16">
      <nav className="liquid-glass flex items-center justify-between rounded-xl px-4 py-2">
        <Link href="/" className="text-2xl font-semibold tracking-tight">
          TripSplit
        </Link>
      </nav>

      <div className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-sm">
          <h1
            className="mb-2 text-3xl font-normal md:text-4xl"
            style={{ letterSpacing: "-0.04em" }}
          >
            {title}
          </h1>
          {subtitle ? (
            <p className="mb-6 text-sm text-gray-300">{subtitle}</p>
          ) : (
            <div className="mb-6" />
          )}
          {children}
          {footer ? <div className="mt-6 text-sm text-gray-300">{footer}</div> : null}
        </div>
      </div>
    </main>
  );
}
