"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useUnit } from "./use-unit";

export function UnitToggle() {
  const [unit, setUnit] = useUnit();
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={unit}
      onValueChange={(v) => (v === "cm" || v === "in") && setUnit(v)}
      aria-label="Measurement unit"
    >
      <ToggleGroupItem value="cm" className="px-3 tabular-nums">cm</ToggleGroupItem>
      <ToggleGroupItem value="in" className="px-3 tabular-nums">in</ToggleGroupItem>
    </ToggleGroup>
  );
}
