import Image from "next/image";
import Link from "next/link";
import type { WardrobeItem } from "@/lib/db/schema";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import { JOB_LABELS } from "@/lib/ai/labels";
import { garmentUrl } from "@/lib/media/url";
import { CATEGORY_LABELS, subCategoryLabel } from "@/lib/wardrobe/taxonomy";
import { cn } from "@/lib/utils";

export function ItemCard({
  item,
  href,
  selected,
  eager,
  onOpen,
  ai,
}: {
  item: WardrobeItem;
  href: string;
  selected: boolean;
  eager: boolean;
  onOpen: () => void;
  ai?: ItemAiStatus;
}) {
  const working = (["cutout", "tag"] as const).find((k) => ai?.[k] && ["queued", "running"].includes(ai[k]!.status));
  const failed = (["cutout", "tag"] as const).find((k) => ai?.[k]?.status === "failed");
  // Same test as the panel's AI suggestions list: something is waiting for Keep, Edit or Use.
  const s = item.aiSuggestions;
  const needsReview = !working && Object.keys(s?.filled ?? {}).length + Object.keys(s?.proposals ?? {}).length > 0;
  const type = item.subCategory ? subCategoryLabel(item.subCategory) : null;
  const notes = [
    item.tailoringNote?.trim() ? "Needs tailoring" : null,
    item.wearTestStatus === "trial_30d" ? "30-day trial" : null,
  ].filter(Boolean);

  return (
    <li className="[contain-intrinsic-size:auto_22rem] [content-visibility:auto]">
      <Link
        id={`card-${item.id}`}
        href={href}
        scroll={false}
        replace
        prefetch={false}
        onClick={(e) => {
          // Ctrl/Shift-click still opens the link in a new tab or window.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          onOpen();
        }}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "group block rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60",
        )}
      >
        <div
          className={cn(
            "crt relative aspect-[4/5] overflow-hidden rounded-md border-2 border-border bg-well transition-colors",
            // One neutral tile for every garment; the cut-out's soft shadow separates it. Hover strengthens the hairline.
            selected
              ? "border-primary"
              : "group-hover:border-muted-foreground",
          )}
        >
          <Image
            src={garmentUrl(item.cutoutImagePath ?? item.originalImagePath)}
            alt={item.name}
            fill
            sizes="(min-width: 1280px) 16vw, (min-width: 1024px) 22vw, (min-width: 640px) 30vw, 46vw"
            loading={eager ? "eager" : "lazy"}
            className="cutout-shadow object-contain p-2 transition-transform duration-300 ease-(--ease-out) group-hover:scale-[1.03]"
          />
          {needsReview && (
            <span title="AI suggestions to review" className="absolute top-2.5 right-2.5 z-10 size-2 rounded-full bg-primary">
              <span className="sr-only">AI suggestions to review</span>
            </span>
          )}
        </div>
        <div className="mt-2.5 grid gap-0.5">
          <p className={cn("line-clamp-2 text-sm leading-snug font-bold", selected && "text-primary")}>{item.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {CATEGORY_LABELS[item.category]}
            {type ? `, ${type}` : ""}
          </p>
          {notes.length > 0 && <p className="text-xs text-oxblood">{notes.join(", ")}</p>}
          {working && <p className="text-xs text-muted-foreground">{JOB_LABELS[working].busy}</p>}
          {!working && failed && <p className="text-xs text-destructive">{JOB_LABELS[failed].failed}</p>}
        </div>
      </Link>
    </li>
  );
}
