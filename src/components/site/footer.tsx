import { siteConfig } from "@/lib/site";

import { Logo } from "./logo";

const LINKS = [
  { href: "#humanizer", label: "Humanizer" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#faq", label: "FAQ" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-3 text-sm leading-6 text-muted">{siteConfig.description}</p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="text-muted transition hover:text-ink">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs leading-5 text-muted">
          Use AI writing tools responsibly. Follow the rules of your school, publisher, or workplace on AI-assisted writing,
          and review every rewrite before you use it.
        </p>
      </div>
    </footer>
  );
}
