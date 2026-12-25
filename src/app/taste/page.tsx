import type { Metadata } from "next";
import { SwipeDeck, type DeckState } from "@/components/taste/swipe-deck";
import { loadDeck } from "@/lib/taste/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Taste · CopOrDrop" };

export default async function TastePage() {
  const { pairs, state } = await loadDeck();
  // Feature vectors stay on the server.
  const strip = <T extends { features?: number[] }>(c: T) => {
    const out = { ...c };
    delete out.features;
    return out;
  };
  const initial: DeckState = {
    pairs: pairs.map((p) => ({ a: strip(p.a), b: strip(p.b) })),
    count: state.count,
    strength: state.strength,
    traits: state.traits,
  };
  return (
    <div className="mx-auto grid max-w-[1440px] gap-8 px-5 py-10 sm:px-8">
      <header className="grid max-w-2xl gap-3">
        <h1 className="font-serif text-5xl tracking-tight">Taste</h1>
        <p className="text-sm text-pretty text-muted-foreground">
          Two looks at a time. Pick the one you’d rather wear. After a few rounds, your outfit suggestions lean your way.
        </p>
      </header>
      <SwipeDeck initial={initial} />
    </div>
  );
}
