import { getDb } from "@/lib/db";
import { readStoredChoice, type Choice } from "./choice";
import type { EquipmentId } from "./equipment";
import { etchFitGroupsOf, type EtchFitSummary, type FitRecord } from "./etch-fit";
import { etchMeasurementsOf, type EtchLookup, type MeasuredStep } from "./etch-measurement";
import type { FlowStepId } from "./flows";
import { formatLabTime } from "./lab-time";
import { MAX_RESOLVE_IDS, resolveOptions } from "./step-catalog";
import { stepTypeSchema, type CatalogOption, type CatalogOptionId } from "./step-registry";

/**
 * The lab's measured etches: every etch step with a step height written into
 * its 실측, read with the whole flow it sits in so etch-measurement.ts can find
 * its mask, its film and its substrate.
 *
 * OPEN FLOWS COUNT. A 사용 이력 is a use the flow's closing stamped, but a step
 * height is a fact the moment somebody types it, and a calibration etch is often
 * measured on a flow still open. A record carries no closing for that
 * reason, only the day its step was marked done, when it was.
 *
 * The records, and the fits etch-fit.ts makes of them, are stored nowhere and
 * derived on every read. The one thing stored is a person's choice to put a
 * record in the fit or take it out (0073), written by etch-fit-choice.ts.
 */

export interface MeasuredEtchRecord extends FitRecord {
  readonly stepId: number;
  readonly chipName: string;
  /** The lab-calendar day of the step's own mark, else the flow's closing, else null on a step nobody has marked. */
  readonly day: string | null;
  /** The step's 메모. */
  readonly note: string | null;
  readonly equipmentId: number | null;
}

export interface MeasuredEtches {
  /** Newest first, an unmarked step ahead of every dated one. */
  readonly records: readonly MeasuredEtchRecord[];
  /** Every catalog row the records name, retired ones included, for the page to name them. */
  readonly options: ReadonlyMap<CatalogOptionId, CatalogOption>;
}

interface ChipRow {
  id: number;
  name: string;
  substrate: string | null;
  completed_at: string | null;
}

interface StepRow {
  id: number;
  chip_id: number;
  position: number;
  step_type: string;
  planned_params: string;
  planned_materials: string;
  actual_params: string | null;
  equipment_id: number | null;
  note: string | null;
  completed_at: string | null;
  fit_included: number | null;
}

const MEASURED = `s.step_type = 'etch' AND (
  json_extract(s.actual_params, '$.stepHeightBeforeStripNm') IS NOT NULL OR
  json_extract(s.actual_params, '$.stepHeightAfterStripNm') IS NOT NULL)`;

/** Every listed option id anywhere in a stored JSON value. */
function listedIdsIn(value: unknown): readonly number[] {
  if (Array.isArray(value)) return value.flatMap(listedIdsIn);
  if (typeof value !== "object" || value === null) return [];
  const choice = readStoredChoice(value);
  if (choice?.kind === "listed") return [choice.optionId];
  return Object.values(value).flatMap(listedIdsIn);
}

function resolveAll(ids: readonly number[]): ReadonlyMap<CatalogOptionId, CatalogOption> {
  const unique = [...new Set(ids)] as CatalogOptionId[];
  return new Map(
    Array.from({ length: Math.ceil(unique.length / MAX_RESOLVE_IDS) }, (_, at) =>
      resolveOptions(unique.slice(at * MAX_RESOLVE_IDS, (at + 1) * MAX_RESOLVE_IDS)),
    ).flatMap((chunk) => [...chunk]),
  );
}

function parsed(text: string): Record<string, unknown> {
  return JSON.parse(text) as Record<string, unknown>;
}

/** The measured etches: all of them, those run on one machine, those of one person's flows, or one step's. Visible to every signed-in account, as the machine is. */
export function measuredEtches(
  where: { readonly equipmentId?: EquipmentId; readonly ownerUserId?: number; readonly stepId?: FlowStepId } = {},
): MeasuredEtches {
  const db = getDb();
  const only = [
    ...(where.equipmentId === undefined ? [] : [{ sql: " AND s.equipment_id = ?", value: where.equipmentId }]),
    ...(where.ownerUserId === undefined
      ? []
      : [{ sql: " AND s.chip_id IN (SELECT id FROM chips WHERE owner_user_id = ?)", value: where.ownerUserId }]),
    ...(where.stepId === undefined ? [] : [{ sql: " AND s.id = ?", value: where.stepId }]),
  ];
  const chipIds = (
    db
      .prepare(`SELECT DISTINCT s.chip_id FROM flow_steps s WHERE ${MEASURED}${only.map((one) => one.sql).join("")}`)
      .all(...only.map((one) => one.value)) as { chip_id: number }[]
  ).map((row) => row.chip_id);
  if (chipIds.length === 0) return { records: [], options: new Map() };
  const marks = chipIds.map(() => "?").join(", ");
  const chips = db
    .prepare(`SELECT id, name, substrate, completed_at FROM chips WHERE id IN (${marks})`)
    .all(...chipIds) as ChipRow[];
  const steps = db
    .prepare(
      `SELECT s.id, s.chip_id, s.position, s.step_type, s.planned_params, s.planned_materials, s.actual_params,
              s.equipment_id, s.note, s.completed_at, c.included AS fit_included
         FROM flow_steps s LEFT JOIN etch_fit_choices c ON c.step_id = s.id
        WHERE s.chip_id IN (${marks})`,
    )
    .all(...chipIds) as StepRow[];
  const parsedSteps = steps.map((row) => ({
    row,
    step: {
      position: row.position,
      stepType: stepTypeSchema.parse(row.step_type),
      plannedParams: parsed(row.planned_params),
      plannedMaterials: parsed(row.planned_materials),
      actualParams: row.actual_params === null ? null : parsed(row.actual_params),
    } satisfies MeasuredStep,
  }));
  const substrates = new Map(
    chips.map((chip) => [chip.id, chip.substrate === null ? null : readStoredChoice(JSON.parse(chip.substrate))] as const),
  );
  const options = resolveAll([
    ...parsedSteps.flatMap(({ step }) => [
      ...listedIdsIn(step.plannedMaterials),
      ...listedIdsIn(step.plannedParams),
      ...listedIdsIn(step.actualParams),
    ]),
    ...[...substrates.values()].flatMap((choice) => (choice?.kind === "listed" ? [choice.optionId] : [])),
  ]);
  const namesOf = (choice: Choice): readonly string[] => {
    if (choice.kind === "typed") return [choice.text];
    const option = options.get(choice.optionId as CatalogOptionId);
    return option === undefined ? [] : [option.label, ...(option.labelEn === null ? [] : [option.labelEn])];
  };
  const records = chips.flatMap((chip) => {
    const own = parsedSteps.filter(({ row }) => row.chip_id === chip.id);
    const lookup: EtchLookup = {
      detailsOf: (optionId) => options.get(optionId as CatalogOptionId)?.details,
      namesOf,
      chipSubstrate: substrates.get(chip.id) ?? null,
    };
    return etchMeasurementsOf(
      own.map(({ step }) => step),
      lookup,
    ).flatMap((measurement) => {
      const row = own.find(({ step }) => step.position === measurement.position)?.row;
      if (row === undefined) return [];
      const measured =
        measurement.readings.afterStripNm !== null || measurement.readings.beforeStripNm !== null;
      if (!measured || (where.equipmentId !== undefined && row.equipment_id !== where.equipmentId)) return [];
      if (where.stepId !== undefined && row.id !== where.stepId) return [];
      const at = row.completed_at ?? chip.completed_at;
      return [
        {
          stepId: row.id,
          chipName: chip.name,
          day: at === null ? null : formatLabTime(at).slice(0, "YYYY-MM-DD".length),
          note: row.note,
          equipmentId: row.equipment_id,
          measurement,
          fitChoice: row.fit_included === null ? null : row.fit_included === 1,
        },
      ];
    });
  });
  const newestFirst = [...records].sort(
    (left, right) => (right.day ?? "~").localeCompare(left.day ?? "~") || right.stepId - left.stepId,
  );
  return { records: newestFirst, options };
}

/** The lab's fit of every recipe on every film, from every machine, without the records: what the flow editor predicts from. */
export function labEtchFits(): readonly EtchFitSummary[] {
  return etchFitGroupsOf(measuredEtches().records).map(({ recipe, film, rate, selectivities }) => ({
    recipe,
    film,
    rate,
    selectivities,
  }));
}
