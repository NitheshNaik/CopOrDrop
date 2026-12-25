// Swipe refs: "look:<top>|<bottom>|<shoes>" (closet ids) or "ref:<reference id>".
import { z } from "zod";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const LOOK = new RegExp(`^look:(${UUID})\\|(${UUID})\\|(${UUID})$`, "i");
const REF = new RegExp(`^ref:(${UUID})$`, "i");

export type ParsedRef = { kind: "look"; top: string; bottom: string; shoes: string } | { kind: "ref"; id: string };

export function parseRef(ref: string): ParsedRef | null {
  const l = LOOK.exec(ref);
  if (l) return { kind: "look", top: l[1]!.toLowerCase(), bottom: l[2]!.toLowerCase(), shoes: l[3]!.toLowerCase() };
  const r = REF.exec(ref);
  if (r) return { kind: "ref", id: r[1]!.toLowerCase() };
  return null;
}

export const lookRef = (top: string, bottom: string, shoes: string) => `look:${top}|${bottom}|${shoes}`;

const swipeRef = z.string().max(160).refine((r) => parseRef(r) !== null, "Unknown look");

export const swipeSchema = z
  .strictObject({ winner: swipeRef, loser: swipeRef })
  .refine((s) => s.winner !== s.loser, "Pick between two different looks");
