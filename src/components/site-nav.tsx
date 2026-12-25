"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  // Most used first: outfits daily, the closet when clothes change, the rest occasionally; Fit is set once.
  { href: "/outfits", label: "Outfits" },
  { href: "/closet", label: "Closet" },
  { href: "/check", label: "Check a buy" },
  { href: "/references", label: "References" },
  { href: "/taste", label: "Taste" },
  { href: "/invest", label: "Invest" },
  { href: "/fit", label: "Fit" },
] as const;

export function SiteNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main">
      <ul className="flex items-center gap-1">
        {LINKS.map((l) => {
          const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-sm px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  active
                    ? "text-foreground underline decoration-answer decoration-2 underline-offset-[6px]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
