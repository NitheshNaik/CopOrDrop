import { Scissors } from "lucide-react";
import Image from "next/image";
import { garmentUrl } from "@/lib/media/url";
import type { OptionView } from "@/lib/invest/report";
import { cn } from "@/lib/utils";

/** Swatch for a staple to buy, or the garment's own photo for tailoring and dyeing. */
export function OptionVisual({ option, size = "md" }: { option: Pick<OptionView, "kind" | "hex" | "imagePath" | "title">; size?: "sm" | "md" }) {
  const box = size === "sm" ? "size-10" : "size-16";
  if (option.imagePath) {
    return (
      <span className={cn("relative block shrink-0 overflow-hidden rounded-sm bg-secondary", box)}>
        <Image src={garmentUrl(option.imagePath)} alt="" fill sizes="64px" className="object-contain p-1 cutout-shadow" />
        {option.kind === "tailor" && <Scissors aria-hidden className="absolute right-0.5 bottom-0.5 size-3.5 rounded-full bg-background p-0.5" />}
      </span>
    );
  }
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-sm bg-secondary", box)} aria-hidden>
      <span className={cn("rounded-full ring-1 ring-foreground/25", size === "sm" ? "size-6" : "size-9")} style={{ backgroundColor: option.hex ?? "transparent" }} />
    </span>
  );
}
