"use client";

import { ImagePlus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const MAX_BYTES = 25 * 1024 * 1024;
export const HEIC_MESSAGE =
  "iPhone HEIC photos aren’t supported yet. Share it as JPEG instead (iPhone: Settings → Camera → Formats → Most Compatible).";

/** Quick client-side check; the server re-checks the actual bytes. */
export function precheckPhoto(file: File): string | null {
  const name = file.name.toLowerCase();
  if (file.type.includes("heic") || file.type.includes("heif") || /\.(heic|heif)$/.test(name)) return HEIC_MESSAGE;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "Use a JPEG, PNG or WebP photo.";
  if (file.size > MAX_BYTES) return "Photos must be 25 MB or smaller.";
  if (file.size === 0) return "That file is empty.";
  return null;
}

export function PhotoPicker({
  file,
  onFile,
  error,
}: {
  file: File | null;
  onFile: (file: File | null, error: string | null) => void;
  error?: string;
}) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  const take = (f: File | undefined) => {
    if (!f) return;
    const problem = precheckPhoto(f);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = problem ? null : URL.createObjectURL(f);
    setPreview(previewRef.current);
    onFile(f, problem);
  };

  return (
    <div className="grid gap-1.5" data-invalid={error ? "true" : undefined}>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files[0]);
        }}
        className={cn(
          "relative flex aspect-[4/5] w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-md border border-dashed border-border bg-muted/60 text-center text-sm text-muted-foreground transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:border-foreground/40",
          dragging && "border-foreground bg-accent",
          error && "border-destructive",
        )}
      >
        {preview && file ? (
          // Blob previews can't go through next/image.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Selected garment photo" className="absolute inset-0 size-full object-contain" />
        ) : (
          <>
            <ImagePlus aria-hidden className="size-6" />
            <span className="px-6">
              <span className="font-medium text-foreground">Choose a photo</span> or drop it here
            </span>
            <span className="text-xs">JPEG, PNG or WebP · up to 25 MB</span>
          </>
        )}
        <input
          id={id}
          type="file"
          name="photo"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {file && <p className="truncate text-xs text-muted-foreground">{file.name}</p>}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
