import type { Metadata } from "next";
import Link from "next/link";
import { DismissMenu, RestoreButton } from "@/components/invest/dismiss-menu";
import { OptionVisual } from "@/components/invest/option-visual";
import { RoiBadges } from "@/components/invest/roi-badges";
import { investReport } from "@/lib/invest/load";
import { formatInrRange } from "@/lib/invest/format";
import type { GapView } from "@/lib/invest/report";
import { DISMISS_REASON_LABELS } from "@/lib/invest/vocab";
import { OCCASION_BANDS, OCCASION_LABELS } from "@/lib/wardrobe/taxonomy";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invest next · CopOrDrop" };

const anchor = (key: string) => key.replace(/[^a-z0-9]+/gi, "-");
const VERDICT = { tailor: "Tailor it", replace: "Replace it", tailor_or_replace: "Your call" } as const;

export default async function InvestPage() {
  const r = await investReport();

  if (r.itemCount === 0) {
    return (
      <div className="mx-auto grid max-w-[1440px] gap-4 px-5 py-10 sm:px-8">
        <h1 className="font-serif text-5xl tracking-tight">Invest next</h1>
        <p className="max-w-prose text-lg text-muted-foreground">
          {r.narrative.headline}{" "}
          <Link href="/closet" className="text-foreground underline underline-offset-4">
            Go to the closet
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-[1440px] gap-14 px-5 py-10 sm:px-8">
      <header className="grid max-w-4xl gap-4">
        <h1 className="font-serif text-5xl tracking-tight">Invest next</h1>
        <p className="font-serif text-2xl text-pretty">{r.narrative.headline}</p>
        {r.narrative.lines.filter((l) => !/^\d\./.test(l)).map((l) => (
          <p key={l} className="text-sm text-pretty text-muted-foreground">
            {l}
          </p>
        ))}
        {!r.hasProfile && (
          <p className="text-sm text-muted-foreground">
            <Link href="/fit" className="text-foreground underline underline-offset-4">
              Add your measurements
            </Link>{" "}
            to compare tailoring with buying new.
          </p>
        )}
      </header>

      {r.top.length > 0 && (
        <section aria-labelledby="top-heading" className="grid gap-4">
          <SectionHead id="top-heading" title="Best moves right now" note="Essential gaps first, then the most impact for the money." />
          <ol className="divide-y divide-border border-y border-border">
            {r.top.map((o, i) => (
              <li key={o.key} id={anchor(o.key)} className="grid scroll-mt-24 grid-cols-[2.5rem_4rem_minmax(0,1fr)_auto] items-start gap-5 py-6">
                <span className="font-serif text-4xl leading-none text-muted-foreground tabular-nums">{i + 1}</span>
                <OptionVisual option={o} />
                <div className="grid min-w-0 gap-2">
                  <h3 className="font-serif text-2xl leading-tight">
                    {o.title}
                    {o.functional && <span className="ml-3 align-middle font-sans text-xs text-oxblood">Essential</span>}
                  </h3>
                  <RoiBadges option={o} />
                  <ul className="grid gap-0.5 text-sm text-pretty text-muted-foreground">
                    {o.detail.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </div>
                <DismissMenu suggestionKey={o.key} title={o.title} />
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="grid gap-12 lg:grid-cols-2">
        <GapList id="essential" title="Essential gaps" empty="Nothing essential is missing." gaps={r.functional} />
        <GapList id="nice" title="Nice to have" empty="No obvious extras to chase." gaps={r.niceToHave} />
      </div>

      {r.orphans.length > 0 && (
        <section aria-labelledby="orphans-heading" className="grid gap-4">
          <SectionHead id="orphans-heading" title="Pieces without a look" note="Owned, but nothing in the closet completes them yet." />
          <ul className="divide-y divide-border border-y border-border">
            {r.orphans.map((o) => (
              <li key={o.id} className="grid gap-3 py-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
                <div className="flex min-w-0 gap-3">
                  <OptionVisual option={{ kind: "buy", hex: null, imagePath: o.imagePath, title: o.name }} size="sm" />
                  <div className="grid min-w-0 gap-0.5">
                    <Link href={`/closet?item=${o.id}`} className="truncate text-sm font-medium underline-offset-4 hover:underline">
                      {o.name}
                    </Link>
                    <p className="text-xs text-pretty text-muted-foreground">{o.reason}</p>
                  </div>
                </div>
                {o.fixes.length ? (
                  <ul className="grid gap-2">
                    {o.fixes.map((f) => (
                      <li key={f.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                        <span>{f.kind === "dye" ? f.title : `Re-pair with ${f.title.charAt(0).toLowerCase()}${f.title.slice(1)}`}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{formatInrRange(f.costInr)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No staple in the catalogue rescues it. Consider passing it on.</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.tailorVsBuy.length > 0 && (
        <section aria-labelledby="tvb-heading" className="grid gap-4">
          <SectionHead id="tvb-heading" title="Tailor or replace" note="From your measurements and the garment measurements you’ve entered." />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-4 font-medium">Garment</th>
                  <th scope="col" className="py-2 pr-4 font-medium">What’s off</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Tailor</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Replace</th>
                  <th scope="col" className="py-2 font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {r.tailorVsBuy.map((t) => (
                  <tr key={t.itemId} className="border-b border-border align-top">
                    <th scope="row" className="py-3 pr-4 text-left font-normal">
                      <Link href={`/closet?item=${t.itemId}`} className="underline-offset-4 hover:underline">
                        {t.name}
                      </Link>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {t.layer ? "Layers over" : "In"} {t.looks} looks
                      </span>
                    </th>
                    <td className="py-3 pr-4 text-muted-foreground">
                      <ul className="grid gap-0.5">
                        {t.issues.map((i) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ul>
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums">{t.tailor ? formatInrRange(t.tailor.cost) : <span className="text-muted-foreground">Can’t</span>}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">
                      {t.replace ? (
                        <>
                          {formatInrRange(t.replace.cost)}
                          <span className="block text-xs text-muted-foreground">{t.replace.name}</span>
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                    <td className="py-3">
                      <span className={cn("font-medium", t.verdict === "tailor" ? "text-sage" : t.verdict === "replace" ? "text-oxblood" : "")}>{VERDICT[t.verdict]}</span>
                      <span className="block max-w-xs text-xs text-pretty text-muted-foreground">{t.why}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section aria-labelledby="coverage-heading" className="grid gap-4">
        <SectionHead
          id="coverage-heading"
          title="Coverage"
          note={`${r.coverage.totalLooks} distinct top + bottom + shoe looks. Pieces with no occasion set count for every occasion.`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">Occasion</th>
                {["Looks", "Rain-ready", "Tops", "Bottoms", "Shoes", "Layers", "Dupattas"].map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4 text-right font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {OCCASION_BANDS.map((o) => {
                const s = r.coverage.slotCounts[o];
                return (
                  <tr key={o} className="border-b border-border">
                    <th scope="row" className="py-2 pr-4 text-left font-normal">{OCCASION_LABELS[o]}</th>
                    <Cell n={r.coverage.looks[o]} strong />
                    <Cell n={r.coverage.rainReadyLooks[o]} />
                    <Cell n={s.top} />
                    <Cell n={s.bottom} />
                    <Cell n={s.shoes} />
                    <Cell n={s.layer} />
                    <Cell n={s.drape} />
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <PaletteBar neutral={r.coverage.palette.neutral} accent={r.coverage.palette.accent} />
      </section>

      {r.ideas.length > 0 && (
        <section aria-labelledby="ideas-heading" className="grid gap-4">
          <SectionHead id="ideas-heading" title="Other ideas" note="Ranked the same way, with smaller payoffs." />
          <ul className="divide-y divide-border border-y border-border">
            {r.ideas.map((o) => (
              <li key={o.key} id={anchor(o.key)} className="grid scroll-mt-24 grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-4 py-3">
                <OptionVisual option={o} size="sm" />
                <div className="grid min-w-0 gap-1">
                  <span className="truncate text-sm font-medium">{o.title}</span>
                  <RoiBadges option={o} />
                </div>
                <DismissMenu suggestionKey={o.key} title={o.title} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.dismissed.length > 0 && (
        <section aria-labelledby="hidden-heading" className="grid gap-3">
          <h2 id="hidden-heading" className="text-sm font-semibold">Hidden suggestions</h2>
          <ul className="grid gap-1.5">
            {r.dismissed.map((d) => (
              <li key={d.key} className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span>{d.title}</span>
                <span className="text-xs text-muted-foreground">{DISMISS_REASON_LABELS[d.reason]}</span>
                <RestoreButton suggestionKey={d.key} title={d.title} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="max-w-prose text-xs text-pretty text-muted-foreground">
        Impact counts each new look as 1, a look a layer or dupatta finishes as 0.4, a rescued piece as 3, an essential gap closed as 8 and any
        other gap as 2. Prices are rough Indian retail and tailor ranges, not quotes.
      </p>
    </div>
  );
}

function SectionHead({ id, title, note }: { id: string; title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
      <h2 id={id} className="font-serif text-3xl">{title}</h2>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function GapList({ id, title, empty, gaps }: { id: string; title: string; empty: string; gaps: GapView[] }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="grid content-start gap-4">
      <SectionHead id={`${id}-heading`} title={title} />
      {gaps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {gaps.map((g) => (
            <li key={g.key} className="grid gap-1 py-3">
              <span className="text-sm">{g.text}</span>
              <FixLine gap={g} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const NO_FIX: Record<GapView["kind"], string> = {
  occasion: "Nothing in the staple catalogue completes it alone; tag more pieces for this occasion or add a couple of basics.",
  rain: "Rubber floaters or other waterproof sandals would cover this.",
  layer: "Complete a few looks first: a layer only counts once there's something to wear it over.",
  variety: "More pieces tagged for this occasion would widen it.",
  palette: "Look for the balance next time you shop.",
};

function FixLine({ gap }: { gap: GapView }) {
  const fix = gap.fix;
  if (!fix) return <span className="text-xs text-muted-foreground">{NO_FIX[gap.kind]}</span>;
  return (
    <span className="text-xs text-muted-foreground">
      Best fix:{" "}
      <a href={`#${anchor(fix.key)}`} className="text-foreground underline underline-offset-4">
        {fix.title}
      </a>{" "}
      <span className="tabular-nums">({formatInrRange(fix.costInr)})</span>
    </span>
  );
}

function Cell({ n, strong }: { n: number; strong?: boolean }) {
  return <td className={cn("py-2 pr-4 text-right", n === 0 ? "text-oxblood" : strong ? "font-medium" : "text-muted-foreground")}>{n}</td>;
}

function PaletteBar({ neutral, accent }: { neutral: number; accent: number }) {
  const total = neutral + accent;
  if (!total) return null;
  const pct = Math.round((neutral / total) * 100);
  return (
    <div className="grid max-w-md gap-1.5">
      <div className="flex h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${neutral} neutral anchors and ${accent} colour accents`}>
        <span className="bg-foreground/70" style={{ width: `${pct}%` }} />
        <span className="bg-oxblood/70" style={{ width: `${100 - pct}%` }} />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {neutral} neutral anchors · {accent} colour accents (tops, bottoms and layers)
      </p>
    </div>
  );
}
