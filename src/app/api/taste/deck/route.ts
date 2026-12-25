import { NextResponse } from "next/server";
import { noStore } from "@/lib/http/guard";
import { loadDeck } from "@/lib/taste/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const { pairs, state } = await loadDeck();
  // Feature vectors stay server-side: swipes are re-computed from ids, never trusted from the client.
  const strip = <T extends { features?: number[] }>(item: T) => {
    const out = { ...item };
    delete out.features;
    return out;
  };
  return NextResponse.json(
    { pairs: pairs.map((p) => ({ a: strip(p.a), b: strip(p.b) })), count: state.count, strength: state.strength, traits: state.traits },
    { headers: noStore },
  );
}
