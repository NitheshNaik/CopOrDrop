import type { Metadata } from "next";
import Link from "next/link";
import { ColourDemo } from "@/components/landing/colour-demo";
import { CouncilDemo } from "@/components/landing/council-demo";
import { FitDemo } from "@/components/landing/fit-demo";
import { Button } from "@/components/ui/button";
import { COUNCIL_PROVIDERS } from "@/lib/council/vocab";
import { cn } from "@/lib/utils";
import { CATEGORIES, OCCASION_BANDS } from "@/lib/wardrobe/taxonomy";

export const metadata: Metadata = { title: "CopOrDrop · a wardrobe and stylist on your laptop" };

// Every figure here is read from the code, never typed in.
const SCORE: { value: number; unit: string }[] = [
  { value: CATEGORIES.length, unit: "garment categories, Indian and Western" },
  { value: OCCASION_BANDS.length, unit: "occasions, errands to weddings" },
  { value: COUNCIL_PROVIDERS.length, unit: "free chats on the council" },
  { value: 1, unit: "AI job at a time, easy on a 16 GB laptop" },
];

const AREAS: { href: string; name: string; line: string }[] = [
  { href: "/closet", name: "Closet", line: "Photograph a garment; the background comes off and the colours are measured" },
  { href: "/outfits", name: "Outfits", line: "Looks for the occasion and today’s weather, then log what you wore" },
  { href: "/fit", name: "Fit", line: "Your measurements against each garment’s, and a tailoring queue" },
  { href: "/invest", name: "Invest", line: "Buy new, or tailor or dye what you own, ranked by impact per rupee" },
  { href: "/check", name: "Check a buy", line: "What a garment adds before you pay, with a second opinion if you want one" },
  { href: "/references", name: "References", line: "Pin a look you love and see the one or two pieces you’re missing" },
  { href: "/taste", name: "Taste", line: "Pick between two looks; suggestions lean your way" },
];

export default function Home() {
  return (
    <div className="mx-auto grid max-w-[1440px] gap-24 px-5 pb-24 sm:px-8 lg:gap-32">
      {/* Hero: the claim on the left, the fit engine running on the right. */}
      <section aria-labelledby="hero-title" className="grid items-center gap-10 pt-10 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-12 lg:gap-8 lg:pt-0">
        <div className="grid content-center gap-6 lg:col-span-6">
          <h1 id="hero-title" className="display max-w-[12ch] text-6xl sm:text-7xl xl:text-8xl">
            Cop it or drop it
          </h1>
          <p className="max-w-[36ch] text-lg text-pretty text-ink-2">A wardrobe and stylist that runs on your laptop, kurtas to chinos.</p>
          <div className="flex flex-wrap gap-4 pt-2">
            <Button asChild size="lg">
              <Link href="/closet">Open your closet</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/check">Check a buy</Link>
            </Button>
          </div>
        </div>
        <div className="lg:col-span-6">
          <FitDemo />
        </div>
      </section>

      {/* Score line: real counts, lead and answer taking turns. */}
      <section aria-label="By the numbers" className="-mt-8 grid grid-cols-2 border-y-2 border-border lg:-mt-16 lg:grid-cols-4">
        {SCORE.map((s, i) => (
          <p
            key={s.unit}
            className={cn("grid gap-3 border-border px-5 py-8 sm:px-8", i % 2 === 0 && "border-r-2", i === 1 && "lg:border-r-2", i < 2 && "max-lg:border-b-2")}
          >
            <span className={cn("figure text-6xl", i % 2 === 0 ? "text-lead" : "text-answer")}>{s.value}</span>
            <span className="max-w-[20ch] text-sm font-bold">{s.unit}</span>
          </p>
        ))}
      </section>

      {/* The seven areas as a menu: one cursor row lights on hover. */}
      <section aria-labelledby="areas-title" className="grid gap-8 lg:grid-cols-12 lg:gap-8">
        <div className="grid content-start gap-3 lg:col-span-4">
          <h2 id="areas-title" className="font-heading text-4xl sm:text-5xl">
            Seven rooms, one closet
          </h2>
          <p className="max-w-[34ch] text-muted-foreground">Maths decides. The local AI only reads photos and size charts.</p>
        </div>
        <ul className="border-t-2 border-border lg:col-span-8">
          {AREAS.map((a) => (
            <li key={a.href} className="border-b border-border">
              <Link
                href={a.href}
                className="group grid gap-1 px-3 py-5 transition-colors duration-[var(--dur-micro)] ease-[steps(1)] hover:bg-primary hover:text-primary-foreground focus-visible:bg-primary focus-visible:text-primary-foreground focus-visible:outline-none sm:grid-cols-[12rem_1fr] sm:items-baseline sm:gap-6"
              >
                <span className="font-heading text-2xl">{a.name}</span>
                <span className="text-muted-foreground group-hover:text-primary-foreground group-focus-visible:text-primary-foreground">{a.line}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="colour-title" className="grid gap-8">
        <div className="grid max-w-2xl gap-3">
          <h2 id="colour-title" className="font-heading text-4xl sm:text-5xl">
            Colour, measured not guessed
          </h2>
          <p className="text-muted-foreground">Pick a top and a bottom. The score comes from CIELAB maths, the same code that ranks your outfits.</p>
        </div>
        <ColourDemo />
      </section>

      <section aria-labelledby="council-title" className="grid gap-8">
        <div className="grid max-w-2xl gap-3">
          <h2 id="council-title" className="font-heading text-4xl sm:text-5xl">
            A second opinion, for free
          </h2>
          <p className="text-muted-foreground">
            For a big buy, export a short brief, paste it into three free chats and paste their replies back. Set their votes below.
          </p>
        </div>
        <CouncilDemo />
      </section>

      {/* Statement on the lead field. */}
      <section aria-labelledby="local-title" className="grid gap-6 rounded-md bg-primary px-6 py-14 text-primary-foreground sm:px-12 lg:grid-cols-12 lg:items-end">
        <h2 id="local-title" className="font-display text-5xl leading-none uppercase sm:text-6xl lg:col-span-7">
          Stays on your laptop
        </h2>
        <p className="max-w-[44ch] font-bold lg:col-span-5">
          Photos, measurements and wear logs live in a local database. The weather lookup sends only your city, or a location rounded to about 1 km.
        </p>
      </section>

      <footer className="grid gap-6 border-t-2 border-border pt-10 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="grid gap-2">
          <p className="font-display text-3xl uppercase">CopOrDrop</p>
          <p className="max-w-[52ch] text-sm text-muted-foreground">
            Next.js and Postgres with pgvector, a Python worker and a vision model running in Ollama, all on one machine.
          </p>
        </div>
        <Link href="/closet" className="font-bold underline underline-offset-4">
          Open your closet
        </Link>
      </footer>
    </div>
  );
}
