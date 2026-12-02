import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8", className)} aria-hidden="true">
      <defs>
        <linearGradient id="dandly-logo" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#dandly-logo)" />
      <path
        d="M8 11.5A2.5 2.5 0 0 1 10.5 9h3.6c.7 0 1.3.3 1.8.8l1.1 1.2h4.5A2.5 2.5 0 0 1 24 13.5v7A2.5 2.5 0 0 1 21.5 23h-11A2.5 2.5 0 0 1 8 20.5v-9Z"
        fill="white"
        fillOpacity="0.95"
      />
      <path d="M16 20v-5m0 0-2 2m2-2 2 2" stroke="#6366F1" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5 font-bold text-lg tracking-tight", className)}>
      <LogoMark />
      DandLY
    </Link>
  );
}
