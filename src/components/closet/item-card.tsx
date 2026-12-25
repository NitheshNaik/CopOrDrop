import Image from "next/image";
import Link from "next/link";
import type { WardrobeItem } from "@/lib/db/schema";
import type { ItemAiStatus } from "@/lib/ai/jobs";
import { JOB_LABELS } from "@/lib/ai/labels";
import { mediaUrl } from "@/lib/media/url";
import { CATEGORY_LABELS, subCategoryLabel } from "@/lib/wardrobe/taxonomy";
import { dominantHex, swatchStyle } from "@/lib/ui/swatch";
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
        onClick={onOpen}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "group block rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60",
        )}
      >
        <div
          className={cn(
            "relative aspect-[4/5] overflow-hidden rounded-md bg-muted ring-1 ring-border transition-shadow",
            // Swatch tile: tinted from the garment's own colour; hover only strengthens the hairline.
            selected
              ? "after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-md after:ring-2 after:ring-foreground after:ring-inset"
              : "group-hover:ring-foreground/40",
          )}
          style={swatchStyle(dominantHex(item.colorsLab))}
        >
          <Image
            src={mediaUrl(item.cutoutImagePath ?? item.originalImagePath)}
            alt={item.name}
            fill
            sizes="(min-width: 1280px) 16vw, (min-width: 1024px) 22vw, (min-width: 640px) 30vw, 46vw"
            loading={eager ? "eager" : "lazy"}
            className="object-contain p-2"
          />
        </div>
        <div className="mt-2.5 grid gap-0.5">
          <p className={cn("line-clamp-2 text-sm leading-snug", selected && "font-medium")}>{item.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {CATEGORY_LABELS[item.category]}
            {type ? ` · ${type}` : ""}
          </p>
          {notes.length > 0 && <p className="text-xs text-oxblood">{notes.join(" · ")}</p>}
          {working && <p className="text-xs text-muted-foreground">{JOB_LABELS[working].busy}</p>}
          {!working && failed && <p className="text-xs text-destructive">{JOB_LABELS[failed].failed}</p>}
        </div>
      </Link>
    </li>
  );
}
