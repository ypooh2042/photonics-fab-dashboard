import type { EquipmentGroupKey } from "@/lib/beta/equipment-groups";
import { STEP_GLYPHS } from "@/lib/beta/step-glyph";
import StepGlyph from "../steps/StepGlyph";

/** The group's pictogram: its process's own drawing, and a ruler for 측정, which is no process. */
export default function EquipmentGlyph({ group }: { readonly group: EquipmentGroupKey }) {
  if (group !== "measurement") return <StepGlyph glyph={STEP_GLYPHS[group]} />;
  return (
    <svg
      aria-hidden="true"
      className="step-glyph"
      fill="none"
      focusable="false"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="3"
      viewBox="0 0 64 64"
    >
      <path d="M6 22 H58 V42 H6 Z M16 22 V31 M26 22 V28 M36 22 V31 M46 22 V28" />
    </svg>
  );
}
