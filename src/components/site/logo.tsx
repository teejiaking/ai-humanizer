import { siteConfig } from "@/lib/site";

export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden focusable="false">
      <rect width="32" height="32" rx="9" fill="#513cea" />
      <path d="M11 9.5v13M21 9.5v13M11 16h10" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="25" cy="7" r="2.5" fill="#cd94fc" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      <span className="text-xl font-extrabold tracking-tight text-ink">{siteConfig.name}</span>
    </span>
  );
}
