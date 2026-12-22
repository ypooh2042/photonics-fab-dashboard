import { z, type ZodType } from "zod";
import type { DictKey } from "@/lib/i18n";
import { readStoredChoice, sameChoice, type Choice } from "./choice";
import { defaultedParams, offersParam } from "./flow-fields";
import {
  COATING_THICKNESS_KEY,
  MAX_LIST_ENTRIES,
  RECIPE_STAGES_KEY,
  STEP_REGISTRY,
  coatingStagesSchema,
  type StepType,
} from "./step-registry";

/**
 * What each process measures once it has run, which is `actual_params`.
 *
 * ITS OWN TABLE AND NOT THE PLAN'S FIGURES. The measured boxes used to be every
 * number the plan asked for, and the owner named them per process instead
 * (2026-12-21): 칩 준비에 칩 크기는 실측 데이터에 포함x, 전자빔 실측에 빔 전류,
 * 현상 시간 필요없음, 식각 실측에는 레지스트 식각 시간 필요없고, 필요한 건 strip
 * 전 단차, strip 후 단차, and CVD, 금속 증착 and CMP each get a box the plan never
 * had. So a measured box is declared here, with the plan field that gives its
 * placeholder when there is one, and the write schema below is checked against
 * this table rather than against the plan's.
 *
 * A COAT IS ROWS AND NOT BOXES. 도포 단계에서 설정한 레지스트(보호제 제외)의 회전
 * 속도가 자동 배정되고, 그에 따른 레지스트 두께를 실측값으로 입력: one row per
 * stage, reading that stage's resist and speed, storing a self-contained point.
 *
 * The photolithography's figures are today's, because the owner did not name
 * that process.
 */

/** One measured figure. Assignable to `RenderField`, so `FieldBoxes` draws it like any other number. */
export interface MeasuredBox {
  readonly key: string;
  readonly label: DictKey;
  readonly kind: "integer" | "decimal";
  /** The plan field whose figure is this box's placeholder, and whose gate decides whether the box is drawn. */
  readonly plannedFrom?: string;
}

type MeasuredSpec =
  | { readonly kind: "figures"; readonly boxes: readonly MeasuredBox[] }
  | { readonly kind: "resistThicknesses" };

const NOTHING: MeasuredSpec = { kind: "figures", boxes: [] };

const MEASURED: { readonly [T in StepType]: MeasuredSpec } = {
  chip_prep: NOTHING,
  cleaning: NOTHING,
  resist_coating: { kind: "resistThicknesses" },
  ebeam_litho: NOTHING,
  etch: {
    kind: "figures",
    boxes: [
      { key: "stepHeightBeforeStripNm", label: "betaFlowMeasuredBeforeStripNm", kind: "decimal" },
      { key: "stepHeightAfterStripNm", label: "betaFlowMeasuredAfterStripNm", kind: "decimal" },
    ],
  },
  cvd: {
    kind: "figures",
    boxes: [{ key: "thicknessNm", label: "betaFlowFieldThicknessNm", kind: "decimal", plannedFrom: "thicknessNm" }],
  },
  photolitho: {
    kind: "figures",
    boxes: [
      { key: "exposureMjCm2", label: "betaFlowFieldExposureMjCm2", kind: "decimal", plannedFrom: "exposureMjCm2" },
      { key: "pebC", label: "betaFlowFieldPebC", kind: "decimal", plannedFrom: "pebC" },
      { key: "pebS", label: "betaFlowFieldPebS", kind: "integer", plannedFrom: "pebS" },
      { key: "developS", label: "betaFlowFieldDevelopS", kind: "integer", plannedFrom: "developS" },
    ],
  },
  metal_deposition: {
    kind: "figures",
    boxes: [{ key: "thicknessNm", label: "betaFlowFieldThicknessNm", kind: "decimal" }],
  },
  cmp: {
    kind: "figures",
    boxes: [{ key: "roughnessNm", label: "betaFlowMeasuredRoughnessNm", kind: "decimal" }],
  },
  dicing: NOTHING,
  custom: NOTHING,
};

/**
 * The figure boxes a step offers, in order. A coat offers none here and draws
 * its rows from `coatRowsOf`.
 *
 * Gated by the plan through `offersParam` over its defaulted answers, so a
 * photolithography with no PEB offers no measured bake.
 */
export function measuredBoxesOf(
  stepType: StepType,
  planned: Readonly<Record<string, unknown>>,
): readonly MeasuredBox[] {
  const spec = MEASURED[stepType];
  if (spec.kind !== "figures") return [];
  const answered = defaultedParams(stepType, planned);
  return spec.boxes.filter(
    (box) => box.plannedFrom === undefined || offersParam(stepType, box.plannedFrom, answered),
  );
}

/** Whether this step type measures a thickness per coat stage. */
export function measuresResistThicknesses(stepType: StepType): boolean {
  return MEASURED[stepType].kind === "resistThicknesses";
}

export const RESIST_THICKNESSES_KEY = "resistThicknesses";

/** One coat stage's measured thickness, carrying the resist and speed it was spun at so it reads the same after the plan changes. */
export interface ResistThickness {
  readonly resist: Choice;
  /** Absent when the stage named no speed. */
  readonly rpm?: number;
  readonly thicknessNm: number;
}

const coatStage = coatingStagesSchema.element.shape;
const decimalNm = z.number().positive().max(1_000_000);
/** Zero is a reading: an etch that removed nothing leaves no step. */
const stepHeightNm = z.number().nonnegative().max(1_000_000);

/**
 * The write guard: each step type's measured keys, bounded, unknown keys refused.
 *
 * Bounds come from the plan where the plan has the same figure, so a coat's
 * thickness and speed and a photolithography's figures are held exactly as the
 * plan holds them.
 */
export const MEASURED_STEP_PARAMS = {
  chip_prep: z.strictObject({}),
  cleaning: z.strictObject({}),
  resist_coating: z
    .strictObject({
      resistThicknesses: z
        .array(
          z.strictObject({
            resist: coatStage.resist,
            rpm: coatStage.rpm,
            thicknessNm: coatStage.thicknessNm.unwrap(),
          }),
        )
        // An empty list would be a second spelling of nothing measured, which
        // is the key's absence and, with no other key, a NULL row.
        .min(1)
        .max(MAX_LIST_ENTRIES),
    })
    .partial(),
  ebeam_litho: z.strictObject({}),
  etch: z
    .strictObject({ stepHeightBeforeStripNm: stepHeightNm, stepHeightAfterStripNm: stepHeightNm })
    .partial(),
  cvd: z.strictObject({ thicknessNm: STEP_REGISTRY.cvd.params.shape.thicknessNm }).partial(),
  photolitho: STEP_REGISTRY.photolitho.params
    .pick({ exposureMjCm2: true, pebC: true, pebS: true, developS: true })
    .partial(),
  metal_deposition: z.strictObject({ thicknessNm: decimalNm }).partial(),
  cmp: z.strictObject({ roughnessNm: decimalNm }).partial(),
  dicing: z.strictObject({}),
  custom: z.strictObject({}),
} as const satisfies { readonly [T in StepType]: ZodType };

const storedResistThicknesses = z
  .array(z.unknown())
  .catch([])
  .transform((rows) => rows.flatMap((row) => readResistThickness(row)));

/**
 * The read side, which is `STORED_STEP_PARAMS`' rule: the shape and none of the
 * bounds, an unknown key dropped rather than fatal, so a row already on disk
 * never turns into a page that throws.
 *
 * What this drops is every measured key the old rule offered and this table
 * does not: a chip's size, a beam current and develop time, an etch's time,
 * mask thickness and hard bake, a coat's bakes and ashing. Such a key is not
 * read, and the pane's next save of that step's measurement writes the row
 * without it.
 */
export const STORED_MEASURED_PARAMS = {
  chip_prep: z.object({}),
  cleaning: z.object({}),
  resist_coating: z.object({ resistThicknesses: storedResistThicknesses }).partial(),
  ebeam_litho: z.object({}),
  etch: z.object({ stepHeightBeforeStripNm: z.number(), stepHeightAfterStripNm: z.number() }).partial(),
  cvd: z.object({ thicknessNm: z.number() }).partial(),
  photolitho: z
    .object({ exposureMjCm2: z.number(), pebC: z.number(), pebS: z.number(), developS: z.number() })
    .partial(),
  metal_deposition: z.object({ thicknessNm: z.number() }).partial(),
  cmp: z.object({ roughnessNm: z.number() }).partial(),
  dicing: z.object({}),
  custom: z.object({}),
} as const satisfies { readonly [T in StepType]: ZodType };

export type MeasuredParams<T extends StepType> = z.infer<(typeof STORED_MEASURED_PARAMS)[T]>;

function readResistThickness(raw: unknown): readonly ResistThickness[] {
  if (typeof raw !== "object" || raw === null) return [];
  const held = raw as Readonly<Record<string, unknown>>;
  const resist = readStoredChoice(held.resist);
  const { rpm, thicknessNm } = held;
  if (resist === null || typeof thicknessNm !== "number") return [];
  return [typeof rpm === "number" ? { resist, rpm, thicknessNm } : { resist, thicknessNm }];
}

/** The points a stored or drafted measurement holds, malformed ones dropped. */
export function resistThicknessesIn(
  actual: Readonly<Record<string, unknown>> | null,
): readonly ResistThickness[] {
  const rows = actual?.[RESIST_THICKNESSES_KEY];
  return Array.isArray(rows) ? rows.flatMap((row) => readResistThickness(row)) : [];
}

/** One coat stage as its measured row reads it. */
export interface CoatRow {
  /** 1-based, the number the coat card gives the stage. */
  readonly stage: number;
  readonly resist: Choice;
  readonly rpm: number | undefined;
  /** The stage's planned target thickness, which is the row's placeholder. */
  readonly targetNm: number | undefined;
}

/**
 * Every stage of a coat's plan that names a resist, protectants included.
 *
 * The protectant is left to the caller that draws the rows, because only it has
 * the catalog row that says which entry is one. Matching and storing ignore the
 * difference: a protectant row is never drawn, so nothing types into it.
 */
export function coatRowsOf(planned: Readonly<Record<string, unknown>>): readonly CoatRow[] {
  const stages = planned[RECIPE_STAGES_KEY];
  if (!Array.isArray(stages)) return [];
  return stages.flatMap((stage, index) => {
    const held = (stage ?? {}) as Readonly<Record<string, unknown>>;
    const resist = readStoredChoice(held.resist);
    if (resist === null) return [];
    const target = held[COATING_THICKNESS_KEY];
    return [
      {
        stage: index + 1,
        resist,
        rpm: typeof held.rpm === "number" ? held.rpm : undefined,
        targetNm: typeof target === "number" ? target : undefined,
      },
    ];
  });
}

/**
 * The figure each row holds: a point fills the first row, in stage order, that
 * spun the same resist at the same speed and is still empty. A point no row
 * matches fills nothing.
 */
export function rowThicknesses(
  rows: readonly CoatRow[],
  points: readonly ResistThickness[],
): readonly (number | undefined)[] {
  const left = [...points];
  return rows.map((row) => {
    const at = left.findIndex((point) => sameChoice(point.resist, row.resist) && point.rpm === row.rpm);
    if (at === -1) return undefined;
    const [taken] = left.splice(at, 1);
    return taken.thicknessNm;
  });
}

/**
 * Which rows take typing: all but a row whose resist and speed an earlier,
 * still empty row shares. A point names no stage, so a figure typed there would
 * read back onto the earlier row before the next keystroke landed.
 */
export function rowsTakingTyping(
  rows: readonly CoatRow[],
  figures: readonly (number | undefined)[],
): readonly boolean[] {
  return rows.map(
    (row, index) =>
      !rows
        .slice(0, index)
        .some(
          (earlier, at) =>
            figures[at] === undefined && sameChoice(earlier.resist, row.resist) && earlier.rpm === row.rpm,
        ),
  );
}

/**
 * Whether a new measurement still says everything the stored one said.
 *
 * The closing popup draws the empty boxes alone and sends the whole bag, so a
 * figure recorded from another page since it opened would otherwise be written
 * over by a popup that never showed it.
 */
export function keepsMeasurement(
  stepType: StepType,
  planned: Readonly<Record<string, unknown>>,
  stored: Readonly<Record<string, unknown>> | null,
  next: Readonly<Record<string, unknown>>,
): boolean {
  if (measuresResistThicknesses(stepType)) {
    const rows = coatRowsOf(planned);
    const after = rowThicknesses(rows, resistThicknessesIn(next));
    return rowThicknesses(rows, resistThicknessesIn(stored)).every(
      (held, at) => held === undefined || held === after[at],
    );
  }
  return Object.entries(offeredMeasurement(stepType, planned, stored)).every(
    ([key, held]) => next[key] === held,
  );
}

/** The points a run of rows stores, in stage order, one per row with a figure. */
export function thicknessesFrom(
  rows: readonly CoatRow[],
  figures: readonly (number | undefined)[],
): readonly ResistThickness[] {
  return rows.flatMap((row, index) => {
    const thicknessNm = figures[index];
    if (thicknessNm === undefined) return [];
    return [
      row.rpm === undefined
        ? { resist: row.resist, thicknessNm }
        : { resist: row.resist, rpm: row.rpm, thicknessNm },
    ];
  });
}

/** A coat's measurement bag holding these points, or the empty bag for none. */
export function resistThicknessBag(points: readonly ResistThickness[]): Readonly<Record<string, unknown>> {
  return points.length === 0 ? {} : { [RESIST_THICKNESSES_KEY]: points };
}

/**
 * What a save of the measured boxes stores: only what the plan still offers.
 *
 * A figure the plan has withdrawn, or a coat point whose stage the plan no
 * longer has, would otherwise sit on the row with no box left to clear it. The
 * pane's save and its dirty check both read through here, so the two cannot
 * disagree about what the step says.
 */
export function offeredMeasurement(
  stepType: StepType,
  planned: Readonly<Record<string, unknown>>,
  actual: Readonly<Record<string, unknown>> | null,
): Readonly<Record<string, unknown>> {
  if (measuresResistThicknesses(stepType)) {
    const rows = coatRowsOf(planned);
    return resistThicknessBag(thicknessesFrom(rows, rowThicknesses(rows, resistThicknessesIn(actual))));
  }
  return Object.fromEntries(
    measuredBoxesOf(stepType, planned).flatMap((box) =>
      actual?.[box.key] === undefined ? [] : [[box.key, actual[box.key]]],
    ),
  );
}
