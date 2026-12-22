import type { Lang } from "@/lib/i18n";
import { translate } from "@/lib/i18n";
import { fixedThicknessForStep, listedSubstrateForStep } from "./catalog-details";
import { listedIdOf } from "./choice";
import type { CompletionStep, FillAsk, MachineAsk, MeasureAsk } from "./completion-fill";
import { mismatchesOf, pinnedRecipesOf, stepChoicesOf } from "./equipment-fit";
import { machineGroupOfStep } from "./equipment-groups";
import type { MachineView } from "./equipment-pick";
import type { FlowStep } from "./flows";
import { materialName, materialViewsOf } from "./material-view";
import {
  coatRowsOf,
  measuredBoxesOf,
  measuresResistThicknesses,
  offeredMeasurement,
  resistThicknessesIn,
  rowThicknesses,
} from "./measured-fields";
import { owedBoxesOf, type OwedBox } from "./step-debt";
import { stepLocks } from "./step-locks";
import {
  isProtectant,
  labelFor,
  pickedCatalogsOf,
  type CatalogDetails,
  type CatalogOption,
  type CatalogOptionId,
  type StepMaterials,
} from "./step-registry";

/**
 * What a flow is asked before 공정 최종 완료, as the owner laid it out: `미입력한
 * 파라미터가 있는데 완료 처리할거냐고 1차로 물어보고(스텝별 미입력 파라미터 목록만
 * 띄워줌), 확인을 누르면 2차 팝업으로 측정한 실측값이 있으면 입력해달라고 하는거야.`
 *
 * The first list is `owedBoxesOf`'s, the judge behind the rail's 칸 미입력, so the
 * popup and the page name the same boxes. The second is the measured boxes the
 * step's pane would draw and nobody has filled, with the 장비 a step does not name.
 *
 * Pure, so the listing and the chip's own page, which read their flows
 * differently, get one answer.
 */
export interface CompletionReview {
  /** The steps with a planned box still empty, in flow order. */
  readonly owed: readonly OwedStep[];
  /** The steps with something left to enter, in flow order. */
  readonly fills: readonly FillAsk[];
  /** Every measuring machine, or none where no step asks for one. */
  readonly instruments: readonly MachineView[];
}

export interface OwedStep extends CompletionStep {
  readonly boxes: readonly OwedBox[];
}

/** The least of a stored step this reads. */
export interface ReviewedStep
  extends Pick<FlowStep, "id" | "position" | "stepType" | "actualParams" | "equipmentId" | "measuredEquipmentId"> {
  readonly plannedParams: Readonly<Record<string, unknown>>;
  readonly plannedMaterials: StepMaterials;
}

export interface ReviewFacts {
  /** Whether the facility runs this chip's e-beam, which shuts boxes nobody then owes. */
  readonly commissionedChip: boolean;
  /** Every catalog row the steps name, their stages' materials included. */
  readonly named: ReadonlyMap<CatalogOptionId, CatalogOption>;
  readonly machinesByGroup: Readonly<Record<string, readonly MachineView[]>>;
  readonly lang: Lang;
}

export function completionReviewOf(steps: readonly ReviewedStep[], facts: ReviewFacts): CompletionReview {
  const { named, lang } = facts;
  const options = [...named.values()];
  const films = options.filter((option) => option.catalogKey === "film");
  const detailsByOption = new Map<number, CatalogDetails>(options.map((option) => [option.id, option.details]));
  const instruments = facts.machinesByGroup.measurement ?? [];

  const owed = steps.flatMap((step): OwedStep[] => {
    const boxes = owedBoxesOf({
      stepType: step.stepType,
      params: step.plannedParams,
      materials: step.plannedMaterials,
      // Membership alone is read, so the slot's own figures are left out.
      locks: stepLocks({
        stepType: step.stepType,
        commissionedChip: facts.commissionedChip,
        fixedChipSizeMm: null,
        fixedThicknessNm: fixedThicknessForStep(step.stepType, films, listedIdOf(step.plannedMaterials.film)),
        listedSubstrateUm: listedSubstrateForStep(
          step.stepType,
          step.plannedMaterials.substrate,
          detailsByOption,
        ),
        slotBeamCurrentNa: null,
      }),
      detailsByOption,
    });
    return boxes.length === 0 ? [] : [{ ...headOf(step, named, lang), boxes }];
  });

  const fills = steps.flatMap((step): FillAsk[] => {
    const machine = machineAsk(step, facts);
    const measure = measureAsk(step, instruments.length > 0, named, lang);
    return machine === null && measure === null ? [] : [{ ...headOf(step, named, lang), machine, measure }];
  });

  return {
    owed,
    fills,
    instruments: fills.some((fill) => fill.measure?.asksInstrument === true) ? instruments : [],
  };
}

function headOf(
  step: ReviewedStep,
  named: ReadonlyMap<CatalogOptionId, CatalogOption>,
  lang: Lang,
): CompletionStep {
  return {
    stepId: step.id,
    position: step.position,
    stepType: step.stepType,
    names: materialViewsOf(pickedCatalogsOf(step.stepType), step.plannedMaterials, named).map((view) =>
      materialName(view, lang, (key) => translate(key, lang)),
    ),
  };
}

/**
 * The 장비 select of a step that names none, where its group holds a machine: a
 * select with nothing to pick is not a question. It opens at the group's only
 * fitting machine, by the pane's own fit check, where the group prefills at all,
 * which 기타 공정 never does.
 */
function machineAsk(step: ReviewedStep, facts: ReviewFacts): MachineAsk | null {
  const group = step.equipmentId === null ? machineGroupOfStep(step.stepType) : null;
  const machines = group === null ? [] : (facts.machinesByGroup[group.key] ?? []);
  if (group === null || machines.length === 0) return null;
  const pinned = pinnedRecipesOf(
    group,
    machines.map((machine) => machine.capabilities),
  );
  const choices = stepChoicesOf(
    step.stepType,
    step.plannedMaterials,
    step.plannedParams,
    (id) => facts.named.get(id as CatalogOptionId)?.label,
  );
  const fitting = machines.filter(
    (machine) => mismatchesOf(group, machine.capabilities, pinned, choices).length === 0,
  );
  return {
    machines,
    prefill: group.prefillsSoleMachine && fitting.length === 1 ? fitting[0].id : null,
  };
}

function measureAsk(
  step: ReviewedStep,
  hasInstruments: boolean,
  named: ReadonlyMap<CatalogOptionId, CatalogOption>,
  lang: Lang,
): MeasureAsk | null {
  const common = {
    stored: offeredMeasurement(step.stepType, step.plannedParams, step.actualParams),
    asksInstrument: hasInstruments && step.measuredEquipmentId === null,
  };
  if (!measuresResistThicknesses(step.stepType)) {
    const boxes = measuredBoxesOf(step.stepType, step.plannedParams)
      .filter((box) => common.stored[box.key] === undefined)
      .map((box) => ({
        box,
        planned: box.plannedFrom === undefined ? undefined : step.plannedParams[box.plannedFrom],
      }));
    return boxes.length === 0 ? null : { ...common, kind: "figures", boxes };
  }
  const rows = coatRowsOf(step.plannedParams);
  const held = rowThicknesses(rows, resistThicknessesIn(common.stored));
  const open = rows.flatMap((row, at) => {
    if (held[at] !== undefined) return [];
    if (row.resist.kind === "typed") return [{ at, resist: row.resist.text }];
    const option = named.get(row.resist.optionId as CatalogOptionId);
    // 레지스트(보호제 제외): nothing is exposed in a protectant and nobody measures one.
    if (isProtectant(option?.details ?? {})) return [];
    return [{ at, resist: option === undefined ? "" : labelFor(option, lang) }];
  });
  return open.length === 0 ? null : { ...common, kind: "coats", rows, open };
}
