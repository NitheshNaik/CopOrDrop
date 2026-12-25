import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AiRefresh } from "@/components/references/ai-refresh";
import { ReferenceSettings } from "@/components/references/reference-settings";
import { SignatureEditor } from "@/components/references/signature-editor";
import { loadReference, type MatchView } from "@/lib/references/board";
import { garmentUrl, mediaUrl } from "@/lib/media/url";
import { isUuid } from "@/lib/wardrobe/queries";
import { OCCASION_LABELS } from "@/lib/wardrobe/taxonomy";
import { SLOT_LABELS } from "@/lib/wear/vocab";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reference · CopOrDrop" };

const ACTIVE = ["queued", "running"];

export default async function ReferencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const r = await loadReference(id);
  if (!r) notFound();

  const pending = ACTIVE.includes(r.ai.reference_tag?.status ?? "") || ACTIVE.includes(r.ai.cutout?.status ?? "");
  const failed = r.ai.reference_tag?.status === "failed" && !r.pieces.length;
  const best = r.matches[0];
  const outfitsHref = `/outfits?${new URLSearchParams({ occasion: r.occasionTag ?? "casual_hangout", inspired: r.id })}`;

  return (
    <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-10 sm:px-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/references" className="underline-offset-4 hover:text-foreground hover:underline">
          References
        </Link>
        <span aria-hidden> / </span>
        <span className="break-words text-foreground">{r.label}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-16">
        <div className="grid content-start gap-4">
          <div className="relative aspect-[4/5] overflow-hidden bg-muted">
            <Image src={mediaUrl(r.imagePath)} alt={`Reference outfit: ${r.label}`} fill priority sizes="(min-width: 1024px) 26rem, 100vw" className="object-cover" />
          </div>
          <ReferenceSettings id={r.id} label={r.label} occasion={r.occasionTag} weight={r.weight} />
        </div>

        <div className="grid content-start gap-12">
          <header className="grid gap-3">
            <h1 className="display text-5xl text-balance">{r.label}</h1>
            {r.occasionTag && <p className="text-sm text-muted-foreground">{OCCASION_LABELS[r.occasionTag]}</p>}
            <AiRefresh pending={pending} />
          </header>

          <section aria-labelledby="sig-heading" className="grid gap-4">
            <h2 id="sig-heading" className="font-heading text-2xl">
              The outfit
            </h2>
            {failed && (
              <p className="text-sm text-oxblood">The AI couldn’t read this photo. Describe the outfit below and it will be matched the same way.</p>
            )}
            {pending && !r.pieces.length ? (
              <p className="text-sm text-muted-foreground">Reading the garments and colours…</p>
            ) : (
              <SignatureEditor key={JSON.stringify(r.pieces) + r.vibes.join()} id={r.id} pieces={r.pieces} vibes={r.vibes} confirmed={r.confirmed} />
            )}
          </section>

          {r.pieces.length > 0 && (
            <section aria-labelledby="match-heading" className="grid gap-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="match-heading" className="font-heading text-2xl">
                  Closest in your closet
                </h2>
                {best && (
                  <Link href={outfitsHref} className="text-sm underline underline-offset-4">
                    Use as inspiration in Outfits
                  </Link>
                )}
              </div>
              {r.matches.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No complete outfit in your closet resembles this yet. The pieces below would get you there.
                </p>
              ) : (
                <ol className="grid gap-8">
                  {r.matches.map((m, i) => (
                    <li key={m.pieces.map((p) => p.id).join()}>
                      <Match m={m} rank={i} />
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {r.pieces.length > 0 && (
            <section aria-labelledby="gap-heading" className="grid gap-4">
              <h2 id="gap-heading" className="font-heading text-2xl">
                Gap to replicate
              </h2>
              {r.gaps.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing missing: you can wear this look with what you own.</p>
              ) : (
                <ul className="divide-y divide-border border-y border-border">
                  {r.gaps.map((g) => (
                    <li key={g.slot} className="grid grid-cols-[1.5rem_1fr_auto] items-start gap-4 py-4">
                      <span aria-hidden className="mt-0.5 size-6 rounded-none border-2 border-border" style={{ backgroundColor: g.want.hex }} />
                      <div className="grid gap-1">
                        <p className="font-medium">{g.description.charAt(0).toUpperCase() + g.description.slice(1)}</p>
                        <p className="text-sm text-muted-foreground">
                          {g.closest ? `Closest you own: ${g.closest}` : `Nothing like it in your ${SLOT_LABELS[g.slot].toLowerCase()} yet`}
                        </p>
                      </div>
                      <p className="text-right text-sm">
                        {g.unlocks > 0 ? (
                          <>
                            <span className="font-heading text-xl tabular-nums">+{g.unlocks}</span>
                            <span className="block text-xs text-muted-foreground">{g.unlocks === 1 ? "new look" : "new looks"}</span>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">For this look only</span>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">
                “New looks” counts complete outfits it would add to your whole closet, not just this one.{" "}
                <Link href="/invest" className="underline underline-offset-4">
                  Compare with your other gaps
                </Link>
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Match({ m, rank }: { m: MatchView; rank: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-[7.5rem_1fr] sm:gap-6">
      <div className="grid content-start gap-1">
        <p className={cn("tabular-nums", rank === 0 ? "figure text-5xl text-answer" : "font-heading text-3xl text-muted-foreground")}>{Math.round(m.score * 100)}%</p>
        <p className="text-xs text-muted-foreground">{rank === 0 ? "Best match" : `Option ${rank + 1}`}</p>
      </div>
      <div className="grid gap-3">
        <ul className="flex flex-wrap gap-2">
          {m.pieces.map((p) => (
            <li key={p.id} className="relative size-20 overflow-hidden rounded-sm border border-border bg-muted" title={p.name}>
              {p.imagePath && <Image src={garmentUrl(p.imagePath)} alt={p.name} fill sizes="80px" className="object-contain p-1 cutout-shadow" />}
            </li>
          ))}
        </ul>
        <ul className="grid gap-1 text-sm">
          {m.slots.map((s) => (
            <li key={s.slot} className="flex gap-2">
              <span className="w-16 shrink-0 text-muted-foreground">{SLOT_LABELS[s.slot]}</span>
              <span className={cn(!s.itemName && "text-oxblood")}>
                {s.itemName ? `${s.itemName}` : "Nothing similar"}
                {s.itemName && <span className="text-muted-foreground">, {Math.round(s.score * 100)}%</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
