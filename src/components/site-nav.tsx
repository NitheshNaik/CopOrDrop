"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

// Daily use up front: outfits every day, the closet when clothes change, a buy check when shopping.
const PRIMARY = [
  { href: "/outfits", label: "Outfits" },
  { href: "/closet", label: "Closet" },
  { href: "/check", label: "Check a buy" },
] as const;

// Occasional: set up once (Fit) or visited now and then.
const MORE = [
  { href: "/invest", label: "Invest" },
  { href: "/references", label: "References" },
  { href: "/taste", label: "Taste" },
  { href: "/fit", label: "Fit" },
] as const;

const linkClass = (active: boolean) =>
  cn(
    "rounded-sm px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    active ? "text-foreground underline decoration-answer decoration-2 underline-offset-[6px]" : "text-muted-foreground hover:text-foreground",
  );

export function SiteNav() {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const activeMore = MORE.find((l) => isActive(l.href));
  return (
    <nav aria-label="Main">
      <ul className="flex items-center gap-1">
        {PRIMARY.map((l) => (
          <li key={l.href}>
            <Link href={l.href} aria-current={isActive(l.href) ? "page" : undefined} className={linkClass(isActive(l.href))}>
              {l.label}
            </Link>
          </li>
        ))}
        <li>
          <DropdownMenu>
            <DropdownMenuTrigger className={cn(linkClass(Boolean(activeMore)), "inline-flex items-center gap-1")}>
              {activeMore?.label ?? "More"}
              <ChevronDown aria-hidden className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {MORE.map((l) => (
                <DropdownMenuItem key={l.href} asChild>
                  <Link href={l.href} aria-current={isActive(l.href) ? "page" : undefined}>
                    {l.label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      </ul>
    </nav>
  );
}
