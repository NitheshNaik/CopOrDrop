"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { isPhotoMode, PHOTO_MODE_LABELS, PHOTO_MODES, type PhotoMode } from "@/lib/wardrobe/taxonomy";
import { pillClass } from "./item-form";

/** Remove the background, or keep a photo that's already cropped exactly as it is. */
export function PhotoModeChoice({
  value,
  onChange,
  disabled,
  className,
}: {
  value: PhotoMode;
  onChange: (mode: PhotoMode) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <fieldset className={cn("grid gap-2", className)} disabled={disabled}>
      <legend className="mb-1 text-sm font-medium">Photo</legend>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(v) => isPhotoMode(v) && onChange(v)}
        aria-label="Photo"
        className="flex w-full flex-wrap gap-2"
        spacing={2}
      >
        {PHOTO_MODES.map((m) => (
          <ToggleGroupItem key={m} value={m} className={cn(pillClass, "min-h-8 py-1 text-[13px]")}>
            {PHOTO_MODE_LABELS[m]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-xs text-pretty text-muted-foreground">
        {value === "original"
          ? "Your photo is used as it is, with only an empty transparent border trimmed off. Colours are read from the whole photo. Best for photos already cropped close or on a transparent background."
          : "The background and anyone wearing it are removed, so only the garment is left."}
      </p>
    </fieldset>
  );
}
