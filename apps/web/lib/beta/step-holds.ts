/** What a step carries that goes with it when it is deleted. */
export interface StepHoldings {
  readonly params: Readonly<Record<string, unknown>>;
  readonly materials: Readonly<Record<string, unknown>>;
  readonly actual: Readonly<Record<string, unknown>> | null;
  readonly note: string | null;
  readonly equipmentId: number | null;
  readonly measuredEquipmentId: number | null;
  readonly hasRequestFile: boolean;
}

/** An answer, however deep it sits: an emptied box leaves its key behind holding nothing. */
function answered(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.some(answered);
  // A material typed in rather than listed says which it is before it says anything.
  if (typeof value === "object" && "kind" in value && value.kind === "typed")
    return "text" in value && answered(value.text);
  if (typeof value === "object") return Object.values(value).some(answered);
  return true;
}

/**
 * Whether deleting this step loses anything, which is what its delete says
 * before it is confirmed.
 *
 * A material the step was born with counts. Nobody typed it, and the row shows
 * it like any other answer, so a delete that said nothing would be read as the
 * row having been empty.
 */
export function holdsAnything(step: StepHoldings): boolean {
  return (
    [step.params, step.materials, step.actual, step.note].some(answered) ||
    step.equipmentId !== null ||
    step.measuredEquipmentId !== null ||
    step.hasRequestFile
  );
}
