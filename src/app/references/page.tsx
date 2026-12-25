import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AddReferenceDialog } from "@/components/references/add-reference-dialog";
import { AiRefresh } from "@/components/references/ai-refresh";
import { ReferenceImport } from "@/components/references/reference-import";
import { loadBoard, type ReferenceView } from "@/lib/references/board";
import { mediaUrl } from "@/lib/media/url";
import { OCCASION_LABELS } from "@/lib/wardrobe/taxonomy";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "References · CopOrDrop" };

const reading = (r: ReferenceView) => ["queued", "running"].includes(r.ai.reference_tag?.status ?? "") || ["queued", "running"].includes(r.ai.cutout?.status ?? "");

export default async function ReferencesPage() {
  const { references, itemCount } = await loadBoard();
  const pending = references.some(reading);

  return (
    <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-10 sm:px-8">
      <PageHeader
        title="References"
        description="Pin looks you love. Each one is matched against your closet: how close you can get today, and the one or two pieces that would close the gap."
        actions={
          <div className="flex flex-wrap gap-3">
            <ReferenceImport />
            <AddReferenceDialog />
          </div>
        }
      >
        <AiRefresh pending={pending} />
      </PageHeader>

      {references.length === 0 ? (
        <div className="grid max-w-xl gap-3 border-y border-border py-10">
          <p className="font-heading text-2xl">Nothing pinned yet</p>
          <p className="text-sm text-muted-foreground">
            Add a screenshot of an outfit you’d like to wear: a wedding look, a street-style photo, a kurta set from a shop page. Import a public Pinterest board from its link, or drop a folder of saved photos anywhere on this page.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 xl:grid-cols-4">
          {references.map((r) => (
            <li key={r.id}>
              <ReferenceCard r={r} hasCloset={itemCount > 0} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReferenceCard({ r, hasCloset }: { r: ReferenceView; hasCloset: boolean }) {
  const best = r.matches[0];
  const failed = r.ai.reference_tag?.status === "failed" && !r.pieces.length;
  return (
    <Link
      href={`/references/${r.id}`}
      className="group grid gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-muted">
        <Image
          src={mediaUrl(r.imagePath)}
          alt=""
          fill
          sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw"
          className="object-cover"
        />
        {r.weight === 1.5 && (
          <span className="absolute top-2 left-2 rounded-sm bg-background/90 px-1.5 py-0.5 text-xs">Favourite</span>
        )}
        {r.weight === 0 && <span className="absolute top-2 left-2 rounded-sm bg-background/90 px-1.5 py-0.5 text-xs">Muted</span>}
      </div>
      <div className="grid gap-0.5">
        <p className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-medium group-hover:underline group-hover:underline-offset-4">{r.label}</span>
          {best && <span className="shrink-0 font-heading text-xl tabular-nums">{Math.round(best.score * 100)}%</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {failed
            ? "Couldn’t read this photo. Open it to describe the outfit."
            : reading(r) && !r.pieces.length
              ? "Reading the outfit…"
              : !hasCloset
                ? "Add garments to compare"
                : best
                  ? [r.occasionTag && OCCASION_LABELS[r.occasionTag], r.gaps.length ? `${r.gaps.length} to find` : "You own this look"].filter(Boolean).join(", ")
                  : r.gaps.length
                    ? `No complete look yet, ${r.gaps.length} to find`
                    : "No match yet"}
        </p>
      </div>
    </Link>
  );
}
