import { getDb } from "@/lib/db";
import { translate, type Lang } from "@/lib/i18n";
import { requireMachine, type EquipmentId } from "./equipment";
import { etchResultLine, type EtchMeasurement } from "./etch-measurement";
import { measuredEtches } from "./etch-records";
import { DEPOSITION_METHOD_LABELS, isDepositionMethod, stepChoicesOf } from "./equipment-fit";
import type { EquipmentGroup } from "./equipment-groups";
import { measuredFactsOf } from "./flow-readout";
import { formatLabTime } from "./lab-time";
import { resistThicknessesIn } from "./measured-fields";
import { displayNameFor, type PersonNames } from "./person-name";
import { MAX_RESOLVE_IDS, resolveOptions } from "./step-catalog";
import { labelFor, STEP_REGISTRY, stepTypeSchema, type CatalogOptionId, type StepType } from "./step-registry";

/**
 * A machine's 사용 이력, read off finished flows and stored nowhere.
 *
 * `이후 그 공정 플로우가 끝나면 각 공정 장비별 장비 사용 이력에 반영`. A use is
 * a flow step naming the machine, as its 장비 or as its 측정 장비, on a chip
 * whose closing is stamped (0039). Reopening the flow takes the use away again,
 * because nothing was written to put it there.
 *
 * `장비와 관련된 파라미터만 써야겠지. 실측값을 재서 적었다면 같이 나와야 할
 * 거고.` So a record carries only the step's picks in the catalogs the
 * machine's group lists, the method on a machine that states one, and the
 * 실측값 that were recorded. A measuring use carries no process facts: the
 * 실측값 are what the machine was used for.
 *
 * `실측값 데이터는 공정 장비 이력에서 함께 확인할 수 있도록 함. 해당 공정 스텝
 * 메모도 함께 표시함.` So every record carries the step's 메모, and an etch on
 * its etcher carries the line etch-measurement.ts derives from its two step
 * heights, the same line the flow editor prints under them.
 */

/** One use as the read hands it to the formatter. */
export interface UsageRow {
  readonly stepId: number;
  readonly stepType: StepType;
  /** Whether the step names the machine as its 장비 or as its 측정 장비. */
  readonly role: "process" | "measuring";
  /** A stored UTC timestamp: the step's own mark, or the flow's closing where the step has none. */
  readonly at: string;
  readonly chipName: string;
  readonly owner: PersonNames;
  readonly plannedMaterials: Readonly<Record<string, unknown>>;
  readonly plannedParams: Readonly<Record<string, unknown>>;
  readonly actualParams: Readonly<Record<string, unknown>> | null;
  readonly note: string | null;
  /** The etch's reading over its whole flow, when the step is a measured etch. */
  readonly etch: EtchMeasurement | null;
}

/** One use as the machine's page prints it, every string in the reader's language. */
export interface UsageRecord {
  readonly stepId: number;
  /** The lab-calendar day of the use. */
  readonly day: string;
  readonly chipName: string;
  readonly owner: string;
  /** The step's process, by name. */
  readonly step: string;
  /** The machine-related facts, in the order the step holds them, each name once. */
  readonly facts: readonly string[];
  /** Each recorded 실측값 as `name figure unit`, a coat's thickness after the resist and speed it was spun at. */
  readonly measured: readonly string[];
  /** The step's 메모, as written. */
  readonly note: string | null;
  /** 식각률, the mask's rate and 선택비 of an etch on its etcher; null on a measuring use and where no rate can be given. */
  readonly etchLine: string | null;
}

export function usageRecordOf(
  group: EquipmentGroup,
  row: UsageRow,
  nameOf: (optionId: number) => string | undefined,
  lang: Lang,
): UsageRecord {
  const t = (key: Parameters<typeof translate>[0]) => translate(key, lang);
  return {
    stepId: row.stepId,
    day: formatLabTime(row.at).slice(0, "YYYY-MM-DD".length),
    chipName: row.chipName,
    owner: displayNameFor(row.owner, lang),
    step: t(STEP_REGISTRY[row.stepType].label),
    facts: row.role === "measuring" ? [] : processFactsOf(group, row, nameOf, t),
    measured: measuredFactsOf(row, nameOf, t),
    note: row.note,
    etchLine: row.role === "process" && row.etch !== null ? etchResultLine(row.etch, t) : null,
  };
}

function processFactsOf(
  group: EquipmentGroup,
  row: UsageRow,
  nameOf: (optionId: number) => string | undefined,
  t: (key: Parameters<typeof translate>[0]) => string,
): readonly string[] {
  const choices = stepChoicesOf(row.stepType, row.plannedMaterials, row.plannedParams, nameOf);
  const ids = choices.picks
    .filter((pick) => group.lists.includes(pick.catalogKey))
    .map((pick) => pick.optionId);
  const names = [
    ...[...new Set(ids)].flatMap((id) => nameOf(id) ?? []),
    ...(group.etchesMaterials && choices.target !== null ? [choices.target] : []),
  ];
  const method = group.statesMethod && isDepositionMethod(choices.method) ? choices.method : null;
  return method === null ? names : [...names, t(DEPOSITION_METHOD_LABELS[method])];
}

interface UsageSqlRow {
  step_id: number;
  step_type: string;
  role: "process" | "measuring";
  used_at: string;
  chip_name: string;
  owner_name: string;
  owner_name_en: string | null;
  planned_materials: string;
  planned_params: string;
  actual_params: string | null;
  note: string | null;
}

/** Every use of the machine, newest first. Visible to every signed-in account, as the machine is. */
export function usageOf(equipmentId: EquipmentId, lang: Lang): readonly UsageRecord[] {
  const db = getDb();
  const machine = requireMachine(db, equipmentId);
  const rows = db
    .prepare(
      `SELECT s.id AS step_id, s.step_type,
              CASE WHEN s.equipment_id = ? THEN 'process' ELSE 'measuring' END AS role,
              COALESCE(s.completed_at, c.completed_at) AS used_at,
              c.name AS chip_name, u.display_name AS owner_name, u.display_name_en AS owner_name_en,
              s.planned_materials, s.planned_params, s.actual_params, s.note
         FROM flow_steps s
         JOIN chips c ON c.id = s.chip_id
         JOIN users u ON u.id = c.owner_user_id
        WHERE (s.equipment_id = ? OR s.measured_equipment_id = ?) AND c.completed_at IS NOT NULL
        ORDER BY used_at DESC, s.id DESC`,
    )
    .all(equipmentId, equipmentId, equipmentId) as UsageSqlRow[];
  const etches = new Map(
    measuredEtches({ equipmentId }).records.map((record) => [record.stepId, record.measurement] as const),
  );
  const uses: UsageRow[] = rows.map((row) => ({
    stepId: row.step_id,
    stepType: stepTypeSchema.parse(row.step_type),
    role: row.role,
    at: row.used_at,
    chipName: row.chip_name,
    owner: { displayName: row.owner_name, displayNameEn: row.owner_name_en },
    plannedMaterials: JSON.parse(row.planned_materials) as Record<string, unknown>,
    plannedParams: JSON.parse(row.planned_params) as Record<string, unknown>,
    actualParams: row.actual_params === null ? null : (JSON.parse(row.actual_params) as Record<string, unknown>),
    note: row.note,
    etch: etches.get(row.step_id) ?? null,
  }));
  const ids = [
    ...new Set(
      uses.flatMap((use) => [
        ...(use.role === "measuring"
          ? []
          : stepChoicesOf(use.stepType, use.plannedMaterials, use.plannedParams, () => undefined).picks.map(
              (pick) => pick.optionId as CatalogOptionId,
            )),
        ...resistThicknessesIn(use.actualParams).flatMap((point) =>
          point.resist.kind === "listed" ? [point.resist.optionId as CatalogOptionId] : [],
        ),
      ]),
    ),
  ];
  const named = new Map(
    Array.from({ length: Math.ceil(ids.length / MAX_RESOLVE_IDS) }, (_, at) =>
      resolveOptions(ids.slice(at * MAX_RESOLVE_IDS, (at + 1) * MAX_RESOLVE_IDS)),
    ).flatMap((chunk) => [...chunk]),
  );
  const nameOf = (id: number) => {
    const option = named.get(id as CatalogOptionId);
    return option === undefined ? undefined : labelFor(option, lang);
  };
  return uses.map((use) => usageRecordOf(machine.group, use, nameOf, lang));
}
