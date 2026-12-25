"use client";

import { Check, Copy, Download, ExternalLink, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { selectClass } from "@/components/closet/field";
import type { CouncilMerge } from "@/lib/council/merge";
import { COUNCIL_PROVIDERS, COUNCIL_VERDICTS, PROVIDER_LABELS, VERDICT_LABELS, type CouncilProvider, type CouncilVerdict } from "@/lib/council/vocab";
import { cn } from "@/lib/utils";
import { CATEGORIES, CATEGORY_LABELS, OCCASION_BANDS, OCCASION_LABELS, type Category, type OccasionBand } from "@/lib/wardrobe/taxonomy";
import { STYLE_WEIGHT_KEYS, STYLE_WEIGHT_LABELS, type StyleWeightKey } from "@/lib/wear/vocab";

export interface ReviewView {
  id: string;
  provider: CouncilProvider;
  rawText: string;
  parseMethod: string;
  verdict: CouncilVerdict | null;
  verdictConfirmed: boolean;
  confidence: number | null;
  pros: string[];
  risks: string[];
  swapSuggestion: string | null;
  notes: { drape?: string | null; fabric?: string | null; cultural_fit?: string | null } | null;
}

export interface RuleView {
  id: string;
  insight: string;
  weightKey: string;
  before: number;
  after: number;
  appliedAt: string;
  revertedAt: string | null;
  scoped: boolean;
  scopeCategory: Category | null;
  scopeOccasion: OccasionBand | null;
}

/** "kurta looks for festive day", "all looks for weddings", "the whole closet" (older rules). */
function scopeText(r: Pick<RuleView, "scoped" | "scopeCategory" | "scopeOccasion">): string {
  if (!r.scoped) return "every look (older rule)";
  const what = r.scopeCategory ? `${CATEGORY_LABELS[r.scopeCategory].toLowerCase()} looks` : "all looks";
  return r.scopeOccasion ? `${what} for ${OCCASION_LABELS[r.scopeOccasion].toLowerCase()}` : what;
}

interface Packet {
  markdown: string;
  dossier: unknown;
  images: { n: number; caption: string; url: string }[];
}

const CHAT_LINKS: Record<CouncilProvider, string> = {
  claude: "https://claude.ai/new",
  gemini: "https://gemini.google.com/app",
  chatgpt: "https://chatgpt.com/",
};

async function send(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, data: { error: "Lost contact with the app server." } };
  }
}

const firstError = (d: Record<string, unknown>) =>
  (d.errors && typeof d.errors === "object" ? Object.values(d.errors as Record<string, string>)[0] : undefined) ?? (d.error as string | undefined) ?? "Something went wrong.";

function Step({ n, title, children, note }: { n: number; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`step-${n}`} className="grid gap-4 border-t border-border pt-6">
      <div className="grid gap-1">
        <h3 id={`step-${n}`} className="font-heading text-2xl">
          <span className="text-muted-foreground tabular-nums">{n}.</span> {title}
        </h3>
        {note && <p className="max-w-prose text-sm text-pretty text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export function CouncilPanel({
  candidateId,
  reviews,
  merge,
  choice,
  rules,
  weights,
  hasProfile,
  candidateCategory,
}: {
  candidateId: string;
  candidateCategory: Category;
  reviews: ReviewView[];
  merge: CouncilMerge;
  choice: { mode: string; reviewId: string | null; verdict: CouncilVerdict | null } | null;
  rules: RuleView[];
  weights: Record<StyleWeightKey, number>;
  hasProfile: boolean;
}) {
  const router = useRouter();
  const byProvider = new Map(reviews.map((r) => [r.provider, r]));
  const counted = reviews.filter((r) => r.verdictConfirmed && r.verdict);

  return (
    <div className="grid gap-10">
      <p className="max-w-prose text-sm text-pretty text-muted-foreground">
        A second opinion on taste, drape, fabric and cultural fit from free AI chats. You copy and paste everything yourself: nothing is sent
        anywhere automatically. Their verdicts can’t change your fit or weather checks.
      </p>
      <BriefStep candidateId={candidateId} hasProfile={hasProfile} />
      <Step n={2} title="Paste the replies" note="Paste each chat’s full answer. If a reply has no JSON block, you’ll be asked to confirm the verdict.">
        <div className="grid gap-4 lg:grid-cols-3">
          {COUNCIL_PROVIDERS.map((p) => (
            <ReplyBox key={p} candidateId={candidateId} provider={p} review={byProvider.get(p) ?? null} onChange={() => router.refresh()} />
          ))}
        </div>
      </Step>
      <Step n={3} title="Verdicts" note={counted.length < 2 ? "Paste and confirm at least two replies to see a consensus." : undefined}>
        <Verdicts candidateId={candidateId} reviews={reviews} merge={merge} choice={choice} onChange={() => router.refresh()} />
      </Step>
      <Step
        n={4}
        title="Promote to a rule"
        note="Turn an insight you agree with into a small scoring change for the looks it’s about, not your whole closet. Nothing changes until you apply it, and you can undo it."
      >
        <RuleForm candidateId={candidateId} defaultCategory={candidateCategory} merge={merge} reviews={counted} weights={weights} onChange={() => router.refresh()} />
        {rules.length > 0 && <RuleList rules={rules} onChange={() => router.refresh()} />}
      </Step>
    </div>
  );
}

/* --------------------------------- Step 1 --------------------------------- */

function BriefStep({ candidateId, hasProfile }: { candidateId: string; hasProfile: boolean }) {
  const [include, setInclude] = useState(false);
  const [packet, setPacket] = useState<Packet | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  async function prepare(withBody = include) {
    setBusy(true);
    const r = await send("/api/council/export", "POST", { candidate_id: candidateId, include_measurements: withBody });
    setBusy(false);
    if (!r.ok) return void toast.error(firstError(r.data));
    setPacket(r.data as unknown as Packet);
  }

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Couldn’t copy. Select the text and copy it by hand.");
    }
  }

  async function copyImage(url: string, n: number) {
    try {
      const blob = await (await fetch(url, { cache: "no-store" })).blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(`image-${n}`);
      toast.success(`Image ${n} copied. Paste it into the chat.`);
    } catch {
      toast.error("This browser can’t copy images. Use Download instead.");
    }
  }

  return (
    <Step n={1} title="Copy the brief" note="A short write-up of the garment, the fit and what it does for your closet, plus up to 4 pictures. Location data and file names are removed.">
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-foreground"
          checked={include}
          disabled={!hasProfile}
          onChange={(e) => {
            setInclude(e.target.checked);
            if (packet) void prepare(e.target.checked);
          }}
        />
        Include my body measurements
        <span className="text-muted-foreground">{hasProfile ? "(off by default: only fit notes are shared)" : "(add them on the Fit page first)"}</span>
      </label>
      {!packet ? (
        <div>
          <Button type="button" onClick={() => prepare()} disabled={busy}>
            {busy ? "Preparing…" : "Prepare brief"}
          </Button>
        </div>
      ) : (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => copyText("Brief", packet.markdown)}>
              {copied === "Brief" ? <Check aria-hidden /> : <Copy aria-hidden />}
              Copy brief
            </Button>
            <Button type="button" variant="outline" onClick={() => copyText("dossier.json", JSON.stringify(packet.dossier, null, 2))}>
              {copied === "dossier.json" ? <Check aria-hidden /> : <Copy aria-hidden />}
              Copy dossier.json
            </Button>
            <span className="text-sm text-muted-foreground">Then open:</span>
            {COUNCIL_PROVIDERS.map((p) => (
              <a
                key={p}
                href={CHAT_LINKS[p]}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm underline underline-offset-4"
              >
                <span translate="no">{PROVIDER_LABELS[p]}</span>
                <ExternalLink aria-hidden className="size-3" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ))}
          </div>
          <details className="group rounded-sm border border-border">
            <summary className="cursor-pointer px-4 py-2 text-sm">Preview the brief</summary>
            <pre className="max-h-80 overflow-auto border-t border-border px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">{packet.markdown}</pre>
          </details>
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {packet.images.map((im) => (
              <li key={im.n} className="grid content-start gap-2">
                {/* Rendered on demand by the app; not a static asset. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={im.url} alt={im.caption} width={300} height={360} loading="lazy" className="aspect-[5/6] w-full rounded-sm bg-muted object-contain" />
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {im.n}. {im.caption}
                </p>
                <div className="flex gap-1">
                  <Button type="button" size="sm" variant="outline" onClick={() => copyImage(im.url, im.n)}>
                    {copied === `image-${im.n}` ? <Check aria-hidden /> : <Copy aria-hidden />}
                    Copy
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a href={`${im.url}?download`} download={`council-${im.n}.png`}>
                      <Download aria-hidden />
                      Download
                    </a>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Step>
  );
}

/* --------------------------------- Step 2 --------------------------------- */

function ReplyBox({ candidateId, provider, review, onChange }: { candidateId: string; provider: CouncilProvider; review: ReviewView | null; onChange: () => void }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(!review);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `reply-${provider}`;

  async function save() {
    setBusy(true);
    const r = await send("/api/council/reviews", "POST", { candidate_id: candidateId, provider, text });
    setBusy(false);
    if (!r.ok) return setError(firstError(r.data));
    setError(null);
    setText("");
    setEditing(false);
    onChange();
  }
  async function confirm(verdict: CouncilVerdict) {
    const r = await send(`/api/council/reviews/${review!.id}`, "PATCH", { verdict });
    if (!r.ok) return void toast.error(firstError(r.data));
    onChange();
  }
  async function remove() {
    if (!window.confirm(`Remove ${PROVIDER_LABELS[provider]}’s reply?`)) return;
    const r = await send(`/api/council/reviews/${review!.id}`, "DELETE");
    if (!r.ok) return void toast.error(firstError(r.data));
    setEditing(true);
    onChange();
  }

  return (
    <div className="grid content-start gap-3 rounded-sm border border-border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="font-medium" translate="no">
          {PROVIDER_LABELS[provider]}
        </h4>
        {review && !editing && (
          <span className="flex gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
              Replace
            </Button>
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={remove}>
              Remove
            </Button>
          </span>
        )}
      </div>
      {editing ? (
        <div className="grid gap-2">
          <label htmlFor={id} className="sr-only">
            {PROVIDER_LABELS[provider]} reply
          </label>
          <Textarea
            id={id}
            name={id}
            rows={7}
            autoComplete="off"
            value={text}
            placeholder={`Paste ${PROVIDER_LABELS[provider]}’s whole reply…`}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => setText(e.target.value)}
          />
          {error && (
            <p id={`${id}-error`} className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={save} disabled={busy || !text.trim()}>
              {busy ? "Reading…" : "Save reply"}
            </Button>
            {review && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            )}
          </div>
        </div>
      ) : review ? (
        <div className="grid gap-2 text-sm">
          {review.verdictConfirmed && review.verdict ? (
            <p>
              <span className="font-heading text-xl">{VERDICT_LABELS[review.verdict]}</span>
              <span className="block text-xs text-muted-foreground">
                {review.parseMethod === "json" ? "Read from the reply" : "Confirmed by you"}
                {review.confidence !== null && `, ${review.confidence}% sure`}
              </span>
            </p>
          ) : (
            <p className="text-oxblood">
              {review.verdict ? `Best guess: ${VERDICT_LABELS[review.verdict].toLowerCase()}. Is that right?` : "Couldn’t find a verdict. Which was it?"}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Set the verdict">
            {COUNCIL_VERDICTS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => confirm(v)}
                aria-pressed={review.verdictConfirmed && review.verdict === v}
                className={cn(
                  "rounded-none border-2 px-2.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  review.verdictConfirmed && review.verdict === v ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-foreground/40",
                )}
              >
                {v === "tailor_instead" ? "Tailor instead" : VERDICT_LABELS[v]}
              </button>
            ))}
          </div>
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">Show the full reply</summary>
            <p className="mt-2 max-h-56 overflow-auto text-xs whitespace-pre-wrap break-words">{review.rawText}</p>
          </details>
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------- Step 3 --------------------------------- */

function Verdicts({
  candidateId,
  reviews,
  merge,
  choice,
  onChange,
}: {
  candidateId: string;
  reviews: ReviewView[];
  merge: CouncilMerge;
  choice: { mode: string; reviewId: string | null; verdict: CouncilVerdict | null } | null;
  onChange: () => void;
}) {
  const counted = reviews.filter((r) => r.verdictConfirmed && r.verdict);
  if (!counted.length) return <p className="text-sm text-muted-foreground">No confirmed replies yet.</p>;

  async function choose(mode: "consensus" | "best_of" | "pick", reviewId: string | null = null) {
    const r = await send("/api/council/merge", "POST", { candidate_id: candidateId, mode, review_id: reviewId });
    if (!r.ok) return void toast.error(firstError(r.data));
    toast.success("Direction saved");
    onChange();
  }

  const chosen = (mode: string, reviewId: string | null = null) => choice?.mode === mode && (mode !== "pick" || choice.reviewId === reviewId);

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 lg:grid-cols-3">
        {counted.map((r) => (
          <article key={r.id} className={cn("grid min-w-0 content-start gap-3 rounded-sm border p-4 break-words", merge.bestOf === r.id ? "border-foreground" : "border-border")}>
            <header className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm text-muted-foreground">{PROVIDER_LABELS[r.provider]}</h4>
              {merge.bestOf === r.id && counted.length > 1 && <span className="rounded-none bg-answer px-1.5 py-0.5 text-xs font-bold text-accent-ink">Best of {counted.length}</span>}
            </header>
            <p className="font-heading text-2xl">{VERDICT_LABELS[r.verdict!]}</p>
            {r.confidence !== null && <p className="text-xs text-muted-foreground tabular-nums">{r.confidence}% sure</p>}
            <PointList title="For" items={r.pros} />
            <PointList title="Against" items={r.risks} />
            {r.swapSuggestion && (
              <p className="text-sm">
                <span className="text-muted-foreground">Instead: </span>
                {r.swapSuggestion}
              </p>
            )}
            {r.notes && (
              <dl className="grid gap-1 text-xs">
                {(["drape", "fabric", "cultural_fit"] as const).map((k) =>
                  r.notes?.[k] ? (
                    <div key={k}>
                      <dt className="inline text-muted-foreground">{k === "cultural_fit" ? "Cultural fit" : k[0]!.toUpperCase() + k.slice(1)}: </dt>
                      <dd className="inline">{r.notes[k]}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
            )}
            <Button type="button" size="sm" variant={chosen("pick", r.id) ? "default" : "outline"} onClick={() => choose("pick", r.id)}>
              {chosen("pick", r.id) ? "Following this one" : "Follow this one"}
            </Button>
          </article>
        ))}
      </div>

      <div className="grid gap-4 rounded-sm bg-muted/60 p-5">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <p className="font-heading text-3xl">
            {merge.counted < 2
              ? `One reply so far: ${VERDICT_LABELS[counted[0]!.verdict!].toLowerCase()}`
              : merge.consensus === "split"
                ? "Split decision"
                : merge.consensus
                  ? `Consensus: ${VERDICT_LABELS[merge.consensus]}`
                  : "Waiting"}
          </p>
          {merge.counted > 1 && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {Math.round(merge.agreement * 100)}% agree, {merge.counted} replies
              {merge.waiting.length > 0 && `, ${merge.waiting.map((p) => PROVIDER_LABELS[p]).join(", ")} to confirm`}
            </p>
          )}
        </div>
        {merge.dissent.length > 0 && (
          <p className="text-sm">
            Disagrees: {merge.dissent.map((d) => `${PROVIDER_LABELS[d.provider]} (${VERDICT_LABELS[d.verdict].toLowerCase()})`).join(", ")}
          </p>
        )}
        {merge.sharedRisks.length > 0 && <SharedList title="Warnings more than one raised" items={merge.sharedRisks} />}
        {merge.sharedPros.length > 0 && <SharedList title="Strengths more than one raised" items={merge.sharedPros} />}
        {merge.guardrails.length > 0 && (
          <ul className="grid gap-1 text-sm text-oxblood">
            {merge.guardrails.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <span className="text-sm">Your direction:</span>
          <Button
            type="button"
            size="sm"
            variant={chosen("consensus") ? "default" : "outline"}
            disabled={merge.counted < 2 || !merge.consensus || merge.consensus === "split"}
            onClick={() => choose("consensus")}
          >
            Follow the consensus
          </Button>
          <Button type="button" size="sm" variant={chosen("best_of") ? "default" : "outline"} disabled={merge.counted < 2 || !merge.bestOf} onClick={() => choose("best_of")}>
            Follow the best of {counted.length}
          </Button>
          {choice?.verdict && <span className="text-sm text-muted-foreground">Going with: {VERDICT_LABELS[choice.verdict].toLowerCase()}</span>}
        </div>
      </div>
    </div>
  );
}

function PointList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="grid gap-1">
      <p className="text-xs text-muted-foreground">{title}</p>
      <ul className="grid gap-1 text-sm">
        {items.map((t) => (
          <li key={t} className="text-pretty">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SharedList({ title, items }: { title: string; items: { text: string; providers: CouncilProvider[] }[] }) {
  return (
    <div className="grid gap-1">
      <p className="text-xs text-muted-foreground">{title}</p>
      <ul className="grid gap-1 text-sm">
        {items.map((s) => (
          <li key={s.text}>
            {s.text} <span className="text-xs text-muted-foreground">({s.providers.map((p) => PROVIDER_LABELS[p]).join(", ")})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* --------------------------------- Step 4 --------------------------------- */

const DELTAS = [-0.1, -0.05, 0.05, 0.1] as const;

function RuleForm({
  candidateId,
  defaultCategory,
  merge,
  reviews,
  weights,
  onChange,
}: {
  candidateId: string;
  defaultCategory: Category;
  merge: CouncilMerge;
  reviews: ReviewView[];
  weights: Record<StyleWeightKey, number>;
  onChange: () => void;
}) {
  const suggestions = [...new Set([...merge.sharedRisks.map((s) => s.text), ...merge.sharedPros.map((s) => s.text), ...reviews.map((r) => r.swapSuggestion).filter((s): s is string => Boolean(s))])];
  const [insight, setInsight] = useState("");
  const [key, setKey] = useState<StyleWeightKey>("color");
  const [delta, setDelta] = useState<number>(0.05);
  const [category, setCategory] = useState<Category | "">(defaultCategory);
  const [occasion, setOccasion] = useState<OccasionBand | "">("");
  const scope = scopeText({ scoped: true, scopeCategory: category || null, scopeOccasion: occasion || null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const before = weights[key];
  const after = Math.round(Math.min(1, Math.max(0, before + delta)) * 100) / 100;

  async function apply() {
    if (!insight.trim()) return setError("Say what the insight is.");
    if (!category && !occasion) return setError("Choose which looks it applies to.");
    if (!window.confirm(`Change “${STYLE_WEIGHT_LABELS[key]}” from ${before.toFixed(2)} to ${after.toFixed(2)} for ${scope}? You can undo it.`)) return;
    setBusy(true);
    const r = await send("/api/council/rules", "POST", {
      candidate_id: candidateId,
      insight: insight.trim(),
      weight_key: key,
      delta,
      scope_category: category || null,
      scope_occasion: occasion || null,
    });
    setBusy(false);
    if (!r.ok) return setError(firstError(r.data));
    setError(null);
    setInsight("");
    toast.success("Rule applied. Outfit scores now use it.");
    onChange();
  }

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="grid gap-1.5">
        <label htmlFor="rule-insight" className="text-sm font-medium">
          Insight
        </label>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.slice(0, 6).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setInsight(s)}
                className="rounded-none border-2 border-border px-2.5 py-1 text-left text-xs hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <Textarea
          id="rule-insight"
          name="insight"
          rows={2}
          autoComplete="off"
          maxLength={300}
          value={insight}
          placeholder="e.g. Fabric drape matters more than colour in my festive kurtas…"
          onChange={(e) => setInsight(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "rule-error" : undefined}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <label htmlFor="rule-key" className="text-sm font-medium">
            What it changes
          </label>
          <select id="rule-key" name="weight_key" className={cn(selectClass, "w-48")} value={key} onChange={(e) => setKey(e.target.value as StyleWeightKey)}>
            {STYLE_WEIGHT_KEYS.map((k) => (
              <option key={k} value={k}>
                {STYLE_WEIGHT_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="rule-category" className="text-sm font-medium">
            For looks with
          </label>
          <select
            id="rule-category"
            name="scope_category"
            className={cn(selectClass, "w-44")}
            value={category}
            onChange={(e) => setCategory(e.target.value as Category | "")}
          >
            <option value="">Any garment</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="rule-occasion" className="text-sm font-medium">
            Occasion
          </label>
          <select
            id="rule-occasion"
            name="scope_occasion"
            className={cn(selectClass, "w-44")}
            value={occasion}
            onChange={(e) => setOccasion(e.target.value as OccasionBand | "")}
          >
            <option value="">Any occasion</option>
            {OCCASION_BANDS.map((o) => (
              <option key={o} value={o}>
                {OCCASION_LABELS[o]}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="rule-delta" className="text-sm font-medium">
            By
          </label>
          <select id="rule-delta" name="delta" className={cn(selectClass, "w-36")} value={delta} onChange={(e) => setDelta(Number(e.target.value))}>
            {DELTAS.map((d) => (
              <option key={d} value={d}>
                {d > 0 ? `More (+${d})` : `Less (${d})`}
              </option>
            ))}
          </select>
        </div>
        <p className="pb-2 text-sm tabular-nums" aria-live="polite">
          {STYLE_WEIGHT_LABELS[key]}: {before.toFixed(2)} → <strong>{after.toFixed(2)}</strong>
          <span className="block text-xs text-muted-foreground">for {scope}</span>
        </p>
        <Button type="button" onClick={apply} disabled={busy || after === before || (!category && !occasion)}>
          {busy ? "Applying…" : "Apply rule"}
        </Button>
      </div>
      {error && (
        <p id="rule-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function RuleList({ rules, onChange }: { rules: RuleView[]; onChange: () => void }) {
  async function undo(id: string) {
    const r = await send(`/api/council/rules/${id}`, "DELETE");
    if (!r.ok) return void toast.error(firstError(r.data));
    toast.success("Undone");
    onChange();
  }
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rules.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
          <span className={cn("grid gap-0.5", r.revertedAt && "text-muted-foreground line-through")}>
            <span className="text-pretty">{r.insight}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {STYLE_WEIGHT_LABELS[r.weightKey as StyleWeightKey] ?? r.weightKey}: {r.before.toFixed(2)} → {r.after.toFixed(2)} for {scopeText(r)}
            </span>
          </span>
          <span className="flex gap-1">
            {!r.revertedAt && (
              <Button type="button" variant="outline" size="sm" onClick={() => undo(r.id)}>
                <Undo2 aria-hidden />
                Undo
              </Button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
