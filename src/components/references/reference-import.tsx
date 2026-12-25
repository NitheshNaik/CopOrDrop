"use client";

import { FolderInput, Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { importablePhotos, labelFromFilename } from "@/lib/references/import-name";
import { cn } from "@/lib/utils";

const MAX_BYTES = 25 * 1024 * 1024;

type Status = "waiting" | "adding" | "added" | "duplicate" | "failed" | "stopped";
type Source = { kind: "file"; file: File } | { kind: "pin"; imageUrl: string };
interface Row {
  source: Source;
  path: string;
  label: string;
  status: Status;
  message?: string;
}

interface Picked {
  file: File;
  path: string;
  name: string;
  type: string;
}

const picked = (file: File, path?: string): Picked => ({ file, path: path || file.webkitRelativePath || file.name, name: file.name, type: file.type });

/** Every file under a dropped folder (and its subfolders), or the dropped files themselves. */
async function filesFromDrop(items: DataTransferItemList): Promise<Picked[]> {
  // Entries must be taken synchronously, before the drop event ends.
  const entries = [...items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => Boolean(e));
  const out: Picked[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push(picked(file, prefix + file.name));
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns batches; keep reading until it comes back empty.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
    }
  };
  for (const e of entries) await walk(e, "");
  return out;
}

const STATUS_TEXT: Record<Status, string> = {
  waiting: "Waiting",
  adding: "Adding…",
  added: "Added",
  duplicate: "Already on your board",
  failed: "Couldn’t add",
  stopped: "Not added",
};

export function ReferenceImport() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"list" | "link">("list");
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [boardTitle, setBoardTitle] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [running, setRunning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const stopRef = useRef(false);
  const folderInput = useRef<HTMLInputElement>(null);
  const filesInput = useRef<HTMLInputElement>(null);

  const started = rows.some((r) => r.status !== "waiting");
  const done = rows.filter((r) => ["added", "duplicate", "failed", "stopped"].includes(r.status)).length;
  const added = rows.filter((r) => r.status === "added").length;

  // React has no typed prop for folder picking; set the attribute directly.
  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  const load = useCallback((files: Picked[]) => {
    const { photos, skipped: other } = importablePhotos(files, (f) => f.path);
    setRows(
      photos.map(({ file, path }, i) => {
        const tooBig = file.size > MAX_BYTES;
        return { source: { kind: "file", file }, path, label: labelFromFilename(file.name, i), status: tooBig ? "failed" : "waiting", message: tooBig ? "Larger than 25 MB" : undefined };
      }),
    );
    setSkipped(other.length);
    setBoardTitle(null);
    setMode("list");
    setOpen(true);
  }, []);
  const fromInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    load([...(e.target.files ?? [])].map((f) => picked(f)));
    e.target.value = ""; // Picking the same folder again should still fire.
  };

  // Dropping a folder or photos anywhere on the References page opens the import.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const over = (e: DragEvent) => {
      if (!hasFiles(e) || document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = async (e: DragEvent) => {
      setDragging(false);
      if (!hasFiles(e) || document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      load(await filesFromDrop(e.dataTransfer!.items));
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [load]);

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function run() {
    stopRef.current = false;
    setRunning(true);
    // One at a time: the server queues each photo for the single AI worker anyway.
    for (let i = 0; i < rows.length; i++) {
      if (rows[i]!.status !== "waiting") continue;
      if (stopRef.current) {
        set(i, { status: "stopped" });
        continue;
      }
      set(i, { status: "adding" });
      try {
        const row = rows[i]!;
        let res: Response;
        if (row.source.kind === "file") {
          const body = new FormData();
          body.set("photo", row.source.file);
          body.set("fields", JSON.stringify({ label: row.label, occasion_tag: null }));
          res = await fetch("/api/references", { method: "POST", body });
        } else {
          // The app server downloads the pin image from Pinterest and saves it like an upload.
          res = await fetch("/api/references/pinterest/pin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageUrl: row.source.imageUrl, label: row.label }),
          });
        }
        const data = (await res.json().catch(() => ({}))) as { reference?: { id: string }; duplicate?: boolean; errors?: Record<string, string> };
        if (!res.ok || !data.reference) set(i, { status: "failed", message: Object.values(data.errors ?? {})[0] ?? "The app server refused it" });
        else set(i, { status: data.duplicate ? "duplicate" : "added" });
      } catch {
        set(i, { status: "failed", message: "Lost contact with the app server" });
      }
    }
    setRunning(false);
    router.refresh();
  }

  const close = (o: boolean) => {
    if (running || finding) return; // Stop first; closing mid-import would hide what happened.
    setOpen(o);
    if (!o) {
      setRows([]);
      setSkipped(0);
      setLink("");
      setLinkError(null);
      setBoardTitle(null);
    }
  };

  async function findPins(e: React.FormEvent) {
    e.preventDefault();
    if (finding) return;
    if (!link.trim()) return setLinkError("Paste a board link");
    setFinding(true);
    setLinkError(null);
    try {
      const res = await fetch("/api/references/pinterest/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        board?: { title: string };
        pins?: { imageUrl: string; pinUrl: string | null; label: string }[];
        error?: string;
      };
      if (!res.ok || !data.pins) return setLinkError(data.error ?? "Couldn’t read that board");
      setRows(data.pins.map((p) => ({ source: { kind: "pin", imageUrl: p.imageUrl }, path: p.pinUrl ?? p.imageUrl, label: p.label, status: "waiting" })));
      setSkipped(0);
      setBoardTitle(data.board?.title ?? "Pinterest board");
      setMode("list");
    } catch {
      setLinkError("Lost contact with the app server");
    } finally {
      setFinding(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setRows([]);
          setMode("link");
          setOpen(true);
        }}
      >
        <Link2 aria-hidden />
        Import a board
      </Button>
      <Button type="button" variant="outline" onClick={() => folderInput.current?.click()}>
        <FolderInput aria-hidden />
        Import a folder
      </Button>
      <input ref={folderInput} type="file" multiple hidden onChange={fromInput} />
      <input
        ref={filesInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onChange={fromInput}
      />

      {dragging && (
        <div aria-hidden className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-md border-4 border-dashed border-primary bg-background/80">
          <p className="font-heading text-3xl">Drop a folder or photos to import</p>
        </div>
      )}

      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="sm:max-w-2xl">
          {mode === "link" ? (
            <BoardLinkForm link={link} error={linkError} finding={finding} onLink={setLink} onSubmit={findPins} />
          ) : (
            <>
          <DialogHeader>
            <DialogTitle className="font-heading text-2xl">{boardTitle ? `Import from “${boardTitle}”` : "Import references"}</DialogTitle>
            <DialogDescription>
              {rows.length === 0
                ? "No JPEG, PNG or WebP photos found there."
                : started
                  ? `${done} of ${rows.length} done, ${added} added. Each one is read by the local AI in turn, which can take a while.`
                  : boardTitle
                    ? `${rows.length} pin${rows.length === 1 ? "" : "s"} found. Pinterest’s board feed may list only the newest pins. Names come from the pins; rename any later. The AI guesses each occasion.`
                    : `${rows.length} photo${rows.length === 1 ? "" : "s"} ready to pin. Names come from the file names; rename any later. The AI guesses each occasion.`}
              {skipped > 0 && ` ${skipped} other file${skipped === 1 ? "" : "s"} skipped.`}
            </DialogDescription>
          </DialogHeader>

          {rows.length > 0 && (
            <ul className="grid max-h-[50vh] gap-0 overflow-y-auto border-y border-border" aria-live="polite">
              {rows.map((r) => (
                <li key={r.path} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 border-b border-border py-2 last:border-b-0">
                  <span className="grid min-w-0">
                    <span className="truncate font-medium">{r.label}</span>
                    <span className="truncate text-xs text-muted-foreground">{r.path}</span>
                  </span>
                  <span
                    className={cn(
                      "text-sm",
                      r.status === "added" && "font-bold text-answer",
                      r.status === "failed" && "text-destructive",
                      ["waiting", "stopped", "duplicate"].includes(r.status) && "text-muted-foreground",
                    )}
                    title={r.message}
                  >
                    {STATUS_TEXT[r.status]}
                    {r.message && `: ${r.message}`}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <DialogFooter className="gap-3">
            {!started && !boardTitle && (
              <Button type="button" variant="ghost" onClick={() => filesInput.current?.click()}>
                Choose photos instead
              </Button>
            )}
            {running ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  stopRef.current = true;
                }}
              >
                Stop after this one
              </Button>
            ) : started ? (
              <Button type="button" onClick={() => close(false)}>
                Done
              </Button>
            ) : (
              <Button type="button" disabled={!rows.some((r) => r.status === "waiting")} onClick={run}>
                {(() => {
                  const n = rows.filter((r) => r.status === "waiting").length;
                  return `Import ${n} ${boardTitle ? "pin" : "photo"}${n === 1 ? "" : "s"}`;
                })()}
              </Button>
            )}
          </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function BoardLinkForm({
  link,
  error,
  finding,
  onLink,
  onSubmit,
}: {
  link: string;
  error: string | null;
  finding: boolean;
  onLink: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle className="font-heading text-2xl">Import a Pinterest board</DialogTitle>
        <DialogDescription>
          Paste a public board’s link. The app asks Pinterest for the board’s feed and lists its pins for you to confirm. Only the link goes to Pinterest.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5" data-invalid={error ? "true" : undefined}>
        <label htmlFor="board-link" className="text-sm font-bold">
          Board link
        </label>
        <Input
          id="board-link"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://pinterest.com/you/board-name/"
          value={link}
          aria-invalid={Boolean(error)}
          aria-describedby="board-link-hint"
          onChange={(e) => onLink(e.target.value)}
        />
        <p id="board-link-hint" role={error ? "alert" : undefined} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
          {error ?? "Secret boards can’t be read this way: save those pins to a folder and drop it here instead."}
        </p>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={finding}>
          {finding ? "Asking Pinterest…" : "Find pins"}
        </Button>
      </DialogFooter>
    </form>
  );
}
