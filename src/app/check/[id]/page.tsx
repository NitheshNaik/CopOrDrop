import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckDetails } from "@/components/check/check-details";
import { CouncilPanel } from "@/components/check/council-panel";
import { EaseTape } from "@/components/fit/ease-tape";
import { CheckActions, DecisionBar } from "@/components/check/decision-bar";
import { AiRefresh } from "@/components/references/ai-refresh";
import { linkHost } from "@/lib/candidates/link";
import { loadCheck, type CheckView, type PieceRef } from "@/lib/candidates/load";
import { getDb } from "@/lib/db/client";
import { styleWeights } from "@/lib/db/schema";
import type { CandidateEvaluation } from "@/lib/engine/candidate";
import { resolveWeights } from "@/lib/engine/weights";
import { formatInr, formatInrRange } from "@/lib/invest/format";
import { garmentUrl } from "@/lib/media/url";
import { cn } from "@/lib/utils";
import { isUuid } from "@/lib/wardrobe/queries";
import { CATEGORY_LABELS, OCCASION_BANDS, OCCASION_LABELS, subCategoryLabel } from "@/lib/wardrobe/taxonomy";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check a buy · CopOrDrop" };

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const BAND = { strong: "Strong buy", consider: "Worth considering", pass: "Probably pass" } as const;
const CONFIDENCE = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" } as const;
const KIND = { buy: "Buy", tailor: "Tailor", dye: "Re-dye" } as const;
const DIM = { chest: "Chest", waist: "Waist", seat: "Seat", shoulder: "Shoulder", sleeve: "Sleeve", inseam: "Inseam" } as const;

export default async function CheckDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [view, sp, weightRows] = await Promise.all([loadCheck(id), searchParams, getDb().select({ key: styleWeights.key, value: styleWeights.value }).from(styleWeights)]);
  if (!view) notFound();
  const tab = sp.tab === "council" ? "council" : "verdict";
  const c = view.candidate;
  const decided = c.status !== "evaluating";
  const e = view.evaluation;

  return (
    <div className="mx-auto grid max-w-[1440px] gap-8 px-5 py-10 sm:px-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/check" className="underline-offset-4 hover:text-foreground hover:underline">
          Check a buy
        </Link>
        <span aria-hidden> / </span>
        <span className="break-words text-foreground">{c.name}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-14">
        <aside className="grid content-start gap-5">
          <div className="relative aspect-[4/5] overflow-hidden rounded-sm bg-muted">
            <Image src={garmentUrl(c.cutoutPath ?? c.imagePath)} alt={c.name} fill priority sizes="(min-width: 1024px) 24rem, 100vw" className="object-contain p-4 cutout-shadow" />
          </div>
          <div className="grid gap-1">
            <h1 className="display text-4xl text-balance">{c.name}</h1>
            <p className="text-sm text-muted-foreground">
              {[c.subCategory ? sentence(subCategoryLabel(c.subCategory)) : CATEGORY_LABELS[c.category], c.priceInr !== null && formatInr(c.priceInr)]
                .filter(Boolean)
                .join(", ")}
            </p>
            {c.productUrl && (
              <a
                href={c.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 justify-self-start py-1 text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="truncate">View on {linkHost(c.productUrl)}</span>
                <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
            {c.colorsLab.length > 0 && (
              <ul className="mt-1 flex gap-1.5" aria-label="Colours">
                {c.colorsLab.slice(0, 4).map((col) => (
                  <li key={col.hex} className="size-4 rounded-none border-2 border-border" style={{ backgroundColor: col.hex }} title={col.hex} />
                ))}
              </ul>
            )}
          </div>
          <AiRefresh pending={view.reading} />
          {view.ai.tag?.status === "failed" && <p className="text-xs text-muted-foreground">The AI couldn’t tag this photo. Fill in the details yourself.</p>}
          {!decided && (
            <CheckDetails
              key={c.updatedAt.toISOString()}
              id={c.id}
              price={c.priceInr}
              productUrl={c.productUrl}
              photoMode={c.photoMode}
              source={{
                name: c.name,
                category: c.category,
                subCategory: c.subCategory,
                occasionBands: c.occasionBands,
                visualWeight: c.visualWeight,
                craftOrigin: c.craftOrigin,
                tailoringNote: null,
                wearTestStatus: "trial_30d",
                garmentSpecs: {
                  measurements_cm: c.garmentSpecs.measurements_cm ?? {},
                  size: c.garmentSpecs.size ?? null,
                  fabric: c.garmentSpecs.fabric ?? {},
                },
              }}
            />
          )}
          <CheckActions id={c.id} decided={decided} />
        </aside>

        <div className="grid content-start gap-8">
          <nav aria-label="Check views" className="flex gap-6 border-b border-border">
            {(
              [
                ["verdict", "Verdict"],
                ["council", "Council of Free Chats"],
              ] as const
            ).map(([key, label]) => (
              <Link
                key={key}
                aria-current={tab === key ? "page" : undefined}
                href={key === "verdict" ? `/check/${c.id}` : `/check/${c.id}?tab=council`}
                scroll={false}
                className={cn(
                  "-mb-px border-b-2 pb-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  tab === key ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
                {key === "council" && view.merge.counted > 0 && <span className="ml-1.5 text-xs tabular-nums">({view.merge.counted})</span>}
              </Link>
            ))}
          </nav>

          {tab === "verdict" ? (
            <Verdict view={view} e={e} decided={decided} />
          ) : (
            <CouncilPanel
              candidateId={c.id}
              candidateCategory={c.category}
              hasProfile={view.hasProfile}
              reviews={view.reviews.map((r) => ({
                id: r.id,
                provider: r.provider,
                rawText: r.rawText,
                parseMethod: r.parseMethod,
                verdict: r.verdict,
                verdictConfirmed: r.verdictConfirmed,
                confidence: r.confidence,
                pros: r.pros,
                risks: r.risks,
                swapSuggestion: r.swapSuggestion,
                notes: r.notes,
              }))}
              merge={view.merge}
              choice={view.choice}
              rules={view.rules.map((r) => ({
                id: r.id,
                insight: r.insight,
                weightKey: r.weightKey,
                before: r.before,
                after: r.after,
                appliedAt: r.appliedAt.toISOString(),
                revertedAt: r.revertedAt?.toISOString() ?? null,
                scoped: r.scoped,
                scopeCategory: r.scopeCategory,
                scopeOccasion: r.scopeOccasion,
              }))}
              weights={resolveWeights(weightRows)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function Verdict({ view, e, decided }: { view: CheckView; e: CandidateEvaluation; decided: boolean }) {
  const c = view.candidate;
  const piece = (id: string): PieceRef | null => (id === "candidate" ? { id, name: c.name, imagePath: c.cutoutPath ?? c.imagePath } : (view.pieces[id] ?? null));
  const sub: [string, number | null, string][] = [
    ["Colour fit", e.subscores.color, "How well it goes with what you own"],
    ["Fit", e.subscores.ease, view.hasProfile ? "Its measurements against yours" : "Add your measurements on the Fit page"],
    ["Your taste", e.subscores.taste, view.tasteCount < 10 ? "Starts counting after 10 Taste picks" : "Like the looks you pick"],
    ["Outfit gain", e.subscores.gain, "New outfits, rescued pieces and gaps closed"],
  ];
  const changed = OCCASION_BANDS.filter((o) => e.diff.byOccasion[o].after !== e.diff.byOccasion[o].before);

  return (
    <div className="grid gap-12">
      <section aria-label="Verdict" className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:gap-12">
        <div className="grid content-start gap-1">
          <p className="flex items-baseline gap-2">
            <span className={cn("figure text-7xl", e.band === "pass" ? "text-lead" : "text-answer")}>{e.suitabilityPct}%</span>
            <span className="text-sm text-muted-foreground">suitable</span>
          </p>
          <p className={cn("font-heading text-2xl", e.band === "pass" && "text-oxblood")}>{BAND[e.band]}</p>
          <p className="text-xs text-muted-foreground">{CONFIDENCE[e.confidence]}</p>
        </div>
        <div className="grid content-start gap-4">
          <dl className="grid gap-2">
            {sub.map(([label, v, hint]) => (
              <div key={label} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 text-sm" title={hint}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="h-1.5 overflow-hidden rounded-none bg-secondary" aria-hidden>
                  {v !== null && <span className="block h-full rounded-none bg-answer" style={{ width: `${v}%` }} />}
                </dd>
                <dd className="text-right tabular-nums">{v === null ? <span className="text-muted-foreground">n/a</span> : v}</dd>
              </div>
            ))}
          </dl>
          {e.caveats.length > 0 && (
            <ul className="grid gap-1 text-sm text-muted-foreground">
              {e.caveats.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          {e.alternativeFirst && <p className="text-sm text-oxblood">Another route below does more for the money. Look at it before you buy.</p>}
        </div>
      </section>

      {decided ? (
        <p className="border-y border-border py-4 text-sm">
          {c.status === "promoted" ? (
            <>
              Moved to your closet on a 30-day wear test.{" "}
              {c.promotedItemId && (
                <Link href={`/closet?item=${c.promotedItemId}`} className="underline underline-offset-4">
                  Open it in the closet
                </Link>
              )}
            </>
          ) : (
            "You passed on this one. The numbers below are as they were when you decided."
          )}
        </p>
      ) : (
        <DecisionBar id={c.id} reading={view.reading} />
      )}

      <section aria-labelledby="diff-heading" className="grid gap-5">
        <h2 id="diff-heading" className="font-heading text-2xl">
          Before and after
        </h2>
        <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Stat label="Outfits" before={e.diff.looksBefore} after={e.diff.looksAfter} />
          <Stat label="Rain-ready outfits" before={e.diff.rainReadyBefore} after={e.diff.rainReadyAfter} />
          <Stat label="Pieces" before={e.diff.itemsBefore} after={e.diff.itemsAfter} />
          {e.diff.finishes > 0 && (
            <div className="grid gap-1">
              <dt className="text-xs text-muted-foreground">Outfits it can layer over</dt>
              <dd className="font-heading text-3xl tabular-nums">{e.diff.finishes}</dd>
            </div>
          )}
        </dl>
        {changed.length > 0 && (
          <table className="w-full max-w-xl text-sm">
            <caption className="sr-only">Outfits by occasion, before and after</caption>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="py-1 font-normal">
                  Occasion
                </th>
                <th scope="col" className="py-1 text-right font-normal">
                  Now
                </th>
                <th scope="col" className="py-1 text-right font-normal">
                  With it
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {changed.map((o) => {
                const v = e.diff.byOccasion[o];
                return (
                  <tr key={o}>
                    <th scope="row" className="py-2 text-left font-normal">
                      {OCCASION_LABELS[o]}
                    </th>
                    <td className="py-2 text-right tabular-nums">{v.before}</td>
                    <td className={cn("py-2 text-right tabular-nums", v.after > v.before && "font-medium")}>
                      {v.after}
                      {v.after > v.before && <span className="ml-1 text-xs text-sage">+{v.after - v.before}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {e.diff.rescuedItemIds.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm">Finally gives these something to pair with:</p>
            <Thumbs pieces={e.diff.rescuedItemIds.map(piece).filter((p): p is PieceRef => p !== null)} />
          </div>
        )}
        {e.diff.closesGaps.length > 0 && (
          <ul className="grid gap-1 text-sm">
            {e.diff.closesGaps.map((g) => (
              <li key={g.key}>
                Fixes: {g.text.charAt(0).toLowerCase() + g.text.slice(1)}
                {g.functional && <span className="ml-1 text-xs text-muted-foreground">(essential)</span>}
              </li>
            ))}
          </ul>
        )}
        {e.diff.outfitDelta === 0 && e.diff.finishes === 0 && (
          <p className="text-sm text-muted-foreground">It doesn’t complete any new outfit with what you own today.</p>
        )}
      </section>

      {e.looks.length > 0 && (
        <section aria-labelledby="looks-heading" className="grid gap-4">
          <h2 id="looks-heading" className="font-heading text-2xl">
            Outfits it would join
          </h2>
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {e.looks.map((l) => (
              <li key={l.key} className="grid gap-2">
                <Thumbs size="sm" pieces={l.itemIds.map(piece).filter((p): p is PieceRef => p !== null)} highlight="candidate" />
                <p className="text-xs text-muted-foreground">
                  {OCCASION_LABELS[l.occasion]}, colour {Math.round(l.color * 100)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {e.ease.checks.length > 0 && (
        <section aria-labelledby="fit-heading" className="grid gap-3">
          <h2 id="fit-heading" className="font-heading text-2xl">
            Fit
          </h2>
          <ul className="grid max-w-xl text-sm">
            {e.ease.checks.map((x) => (
              <li key={x.dim} className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-4 border-b border-border py-2">
                <span>{DIM[x.dim]}</span>
                <EaseTape ease={x.ease} band={x.band} status={x.status} className="max-w-48" />
                <span className={cn("text-right tabular-nums", x.status === "tight" && "text-oxblood")}>
                  {x.ease > 0 ? "+" : ""}
                  {x.ease} cm, {x.status === "ok" ? "comfortable" : x.status}
                </span>
              </li>
            ))}
          </ul>
          {e.ease.tailoring.length > 0 && (
            <ul className="grid gap-1 text-sm text-muted-foreground">
              {e.ease.tailoring.map((t) => (
                <li key={t.text}>Tailor: {t.text}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="alt-heading" className="grid gap-4">
        <h2 id="alt-heading" className="font-heading text-2xl">
          Alternatives first
        </h2>
        {e.alternatives.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing you own can be tailored or re-dyed to do the same job.</p>
        ) : (
          <ol className="divide-y divide-border border-y border-border">
            <li className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-4 py-3 text-sm">
              <span className="text-xs text-muted-foreground">This buy</span>
              <span className="font-medium">{c.name}</span>
              <span className="text-right tabular-nums">
                {c.priceInr !== null ? formatInr(c.priceInr) : "No price"}
                {e.valuePer1000 !== null && <span className="block text-xs text-muted-foreground">{e.valuePer1000} value per ₹1,000</span>}
              </span>
            </li>
            {e.alternatives.map((a) => (
              <li key={a.key} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-4 py-3 text-sm">
                <span className="text-xs text-muted-foreground">{KIND[a.kind]}</span>
                <span className="grid gap-0.5">
                  <span className="font-medium">
                    {a.title}
                    {a.kind === "buy" && <span className="font-normal text-muted-foreground"> (typical price)</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{a.detail[0]}</span>
                </span>
                <span className="text-right tabular-nums">
                  {formatInrRange(a.costInr)}
                  <span className="block text-xs text-muted-foreground">{a.valuePer1000} value per ₹1,000</span>
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="text-xs text-muted-foreground">
          “Value” counts new outfits, rescued pieces and gaps closed, the same way as on{" "}
          <Link href="/invest" className="underline underline-offset-4">
            Invest
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

function Stat({ label, before, after }: { label: string; before: number; after: number }) {
  const delta = after - before;
  return (
    <div className="grid gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-2 tabular-nums">
        <span className="text-muted-foreground">{before}</span>
        <span aria-hidden className="text-muted-foreground">
          →
        </span>
        <span className="sr-only">to</span>
        <span className="font-heading text-3xl">{after}</span>
        {delta > 0 && <span className="text-sm text-sage">+{delta}</span>}
      </dd>
    </div>
  );
}

function Thumbs({ pieces, highlight, size = "md" }: { pieces: PieceRef[]; highlight?: string; size?: "sm" | "md" }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {pieces.map((p) => (
        <li
          key={p.id}
          className={cn("relative overflow-hidden rounded-sm border bg-muted", size === "sm" ? "size-16" : "size-20", p.id === highlight ? "border-foreground" : "border-border")}
          title={p.name}
        >
          {p.imagePath && <Image src={garmentUrl(p.imagePath)} alt={p.name} fill sizes={size === "sm" ? "64px" : "80px"} className="object-contain p-1 cutout-shadow" />}
        </li>
      ))}
    </ul>
  );
}
