import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { NewCheckDialog } from "@/components/check/new-check-dialog";
import { loadChecks, type CheckListEntry } from "@/lib/candidates/load";
import { formatInr } from "@/lib/invest/format";
import { garmentUrl } from "@/lib/media/url";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check a buy · CopOrDrop" };

const STATUS = { evaluating: "Deciding", promoted: "In closet, 30-day test", passed: "Passed" } as const;

export default async function CheckPage() {
  const checks = await loadChecks();
  const open = checks.filter((c) => c.status === "evaluating");
  const decided = checks.filter((c) => c.status !== "evaluating");
  return (
    <div className="mx-auto grid max-w-[1440px] gap-12 px-5 py-10 sm:px-8">
      <PageHeader
        title="Check a buy"
        description="See what a garment would do for your closet before you pay for it: new outfits, fit, colour, and cheaper ways to get the same result. Your closet stays untouched until you decide."
        actions={<NewCheckDialog />}
      />

      {checks.length === 0 ? (
        <div className="grid max-w-xl gap-3 border-y border-border py-10">
          <p className="font-heading text-2xl">Nothing to check yet</p>
          <p className="text-sm text-muted-foreground">Save a product photo from a shop page, add the price, and see whether it earns its place.</p>
        </div>
      ) : (
        <>
          {open.length > 0 && <CheckList title="Deciding" checks={open} />}
          {decided.length > 0 && <CheckList title="Decided" checks={decided} muted />}
        </>
      )}
    </div>
  );
}

function CheckList({ title, checks, muted = false }: { title: string; checks: CheckListEntry[]; muted?: boolean }) {
  return (
    <section aria-label={title} className="grid gap-4">
      <h2 className="font-heading text-2xl">{title}</h2>
      <ul className="divide-y divide-border border-y border-border">
        {checks.map((c) => (
          <li key={c.id}>
            <Link
              href={`/check/${c.id}`}
              className="group grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-5 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className={cn("relative size-16 overflow-hidden rounded-sm bg-muted", muted && "opacity-70")}>
                <Image src={garmentUrl(c.imagePath)} alt="" fill sizes="64px" className="object-contain p-1 cutout-shadow" />
              </span>
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate font-medium group-hover:underline group-hover:underline-offset-4">{c.name}</span>
                <span className="text-xs text-muted-foreground">
                  {[STATUS[c.status], c.priceInr !== null && formatInr(c.priceInr), c.outfitDelta !== null && `+${c.outfitDelta} outfits`]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              {c.suitabilityPct !== null && <span className="font-heading text-3xl tabular-nums">{c.suitabilityPct}%</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
