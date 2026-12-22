"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { LengthUnit } from "@/lib/wardrobe/units";

const KEY = "copordrop.unit";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const read = (): LengthUnit => (window.localStorage.getItem(KEY) === "in" ? "in" : "cm");

/** Preferred display unit, persisted locally. Storage is always cm. */
export function useUnit(): [LengthUnit, (unit: LengthUnit) => void] {
  const unit = useSyncExternalStore(subscribe, read, () => "cm" as const);
  const setUnit = useCallback((next: LengthUnit) => {
    window.localStorage.setItem(KEY, next);
    listeners.forEach((l) => l());
  }, []);
  return [unit, setUnit];
}
