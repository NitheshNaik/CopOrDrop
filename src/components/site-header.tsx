import Link from "next/link";
import { UnitToggle } from "@/components/closet/unit-toggle";
import { HealthDot } from "@/components/health-dot";
import { SiteNav } from "@/components/site-nav";

export function SiteHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-8 px-5 sm:px-8">
        <Link
          href="/closet"
          translate="no"
          className="font-serif text-2xl font-normal tracking-tight rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          CopOrDrop
        </Link>
        <SiteNav />
        <div className="ml-auto flex items-center gap-5">
          <HealthDot />
          <UnitToggle />
        </div>
      </div>
    </header>
  );
}
