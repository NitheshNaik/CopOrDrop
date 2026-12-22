"use client";

import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface ImportResult {
  imported: number;
  skippedExisting: number;
  skippedDuplicatePhoto: number;
  invalid: number;
  missingPhotos: number;
}

function summarize(r: ImportResult): string {
  const parts = [`Imported ${r.imported} ${r.imported === 1 ? "garment" : "garments"}`];
  if (r.skippedExisting) parts.push(`${r.skippedExisting} already in your closet`);
  if (r.skippedDuplicatePhoto) parts.push(`${r.skippedDuplicatePhoto} with a photo you already have`);
  if (r.invalid) parts.push(`${r.invalid} couldn’t be read`);
  return parts.join(" · ");
}

export function ExportImportMenu() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function importFile(file: File) {
    setBusy(true);
    const id = toast.loading("Importing…");
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: await file.text(),
      });
      const body = (await res.json()) as ImportResult & { error?: string };
      if (!res.ok) {
        toast.error(body.error ?? "Import failed.", { id });
        return;
      }
      toast.success(summarize(body), {
        id,
        description: body.missingPhotos
          ? `${body.missingPhotos} photos are missing from media/. Restore them with npm run restore.`
          : undefined,
      });
      startTransition(() => router.refresh());
    } catch {
      toast.error("Import failed. Is the app server running?", { id });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Export or import wardrobe" disabled={busy}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <a href="/api/export" download>
              Export wardrobe (JSON)
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => inputRef.current?.click()}>Import from JSON…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importFile(f);
        }}
      />
    </>
  );
}
