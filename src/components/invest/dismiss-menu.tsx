"use client";

import { EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DISMISS_REASON_LABELS, DISMISS_REASONS, type DismissReason } from "@/lib/invest/vocab";

const headers = { "Content-Type": "application/json" };

export async function restoreSuggestion(key: string): Promise<boolean> {
  const res = await fetch(`/api/invest/dismissals?key=${encodeURIComponent(key)}`, { method: "DELETE" });
  return res.ok;
}

/** Hide a suggestion (with undo). Hidden suggestions are listed at the bottom of the report. */
export function DismissMenu({ suggestionKey, title }: { suggestionKey: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function hide(reason: DismissReason) {
    const res = await fetch("/api/invest/dismissals", { method: "POST", headers, body: JSON.stringify({ key: suggestionKey, reason }) });
    if (!res.ok) {
      toast.error("Couldn’t hide that. Try again.");
      return;
    }
    startTransition(() => router.refresh());
    toast(`Hid “${title}”`, {
      action: {
        label: "Undo",
        onClick: async () => {
          if (await restoreSuggestion(suggestionKey)) startTransition(() => router.refresh());
          else toast.error("Couldn’t bring it back.");
        },
      },
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" disabled={pending} aria-label={`Hide ${title}`} className="text-muted-foreground">
          <EyeOff aria-hidden /> Hide
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Why hide it?</DropdownMenuLabel>
        {DISMISS_REASONS.map((r) => (
          <DropdownMenuItem key={r} onSelect={() => void hide(r)}>
            {DISMISS_REASON_LABELS[r]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function RestoreButton({ suggestionKey, title }: { suggestionKey: string; title: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
      onClick={async () => {
        if (await restoreSuggestion(suggestionKey)) {
          toast(`“${title}” is back in the report`);
          startTransition(() => router.refresh());
        } else toast.error("Couldn’t bring it back.");
      }}
    >
      Bring back
    </button>
  );
}
