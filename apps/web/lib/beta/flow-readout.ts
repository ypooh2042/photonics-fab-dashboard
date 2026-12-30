import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { nameCatalogChoice } from "./catalog-details";
import { listEquipmentByGroup } from "./equipment";
import { etchResultLine } from "./etch-measurement";
import { measuredEtches } from "./etch-records";
import { withUnit } from "./fact-run";
import { describeLines, figureText, labelled, namedValue, type NamedValue } from "./flow-fields";
import { chipSlotsOf, namedMaterials, ownFlowSteps, type ChipFlow, type ChipId, type FlowStep } from "./flows";
import { listedMaterialIds, materialName, materialViewsOf } from "./material-view";
import { measuredBoxesOf, offeredMeasurement, resistThicknessesIn } from "./measured-fields";
import type { ActiveCaller } from "./session";
import { fixedChipSizeOf, stepAsShown, type AsShown } from "./step-as-shown";
import { resolveOptions } from "./step-catalog";
import {
  STEP_REGISTRY,
  labelFor,
  pickedCatalogsOf,
  type CatalogOption,
  type CatalogOptionId,
  type MaterialChoice,
  type StepMaterials,
  type StepType,
} from "./step-registry";

/**
 * A stored step as running text, for a page that reads a flow and does not edit
 * it.
 *
 * `공정 스텝별 정보를 한눈에 볼 수 있게 줄글로 주루룩 띄워주는 기능.` The listing's
 * eye opens a whole flow this way, a share link's page prints one this way, the
 * slot holdings page prints a commissioned flow this way, and a machine's 사용
 * 이력 prints the same 실측값, so the words are made here once.
 *
 * EVERY FLOW IS READ AS THE EDITOR SHOWS IT (`shownFlowsOf`), because a stored
 * step holds figures its pane has shut or hidden: a chip booked into a slot that
 * cuts it to 22 mm read 20 here and 22 in the editor.
 */

type Translator = (key: DictKey) => string;

/** A flow's steps as the editor shows them, beside every catalog row they name. */
export interface ShownFlow {
  readonly steps: readonly AsShown<FlowStep>[];
  readonly named: ReadonlyMap<CatalogOptionId, CatalogOption>;
}

/**
 * These flows as the editor shows them. The slots are asked for once whatever
 * the number of flows, because the listing asks about every one a person owns.
 */
export function shownFlowsOf(
  flows: ReadonlyMap<ChipId, readonly FlowStep[]>,
): ReadonlyMap<ChipId, ShownFlow> {
  const slots = chipSlotsOf([...flows.keys()]);
  return new Map(
    [...flows].map(([chipId, steps]) => {
      const named = namedMaterials(steps);
      const booked = slots.get(chipId);
      const facts = {
        commissionedChip: booked?.ebeamMode === "commissioned",
        fixedChipSizeMm: booked === undefined ? null : fixedChipSizeOf(booked.ebeamMode, booked),
        named,
        flow: steps,
      };
      const shown = steps.map((step) =>
        stepAsShown(step, { ...facts, slotBeamCurrentNa: booked?.beamCurrents.get(step.id) ?? null }),
      );
      return [chipId, { steps: shown, named }] as const;
    }),
  );
}

/** One flow as the editor shows it, for a page that has already read it. */
export function shownFlowOf(flow: ChipFlow): ShownFlow {
  const shown = shownFlowsOf(new Map([[flow.chip.id, flow.steps]])).get(flow.chip.id);
  return shown ?? { steps: [], named: new Map() };
}

/**
 * What a step was planned as, line by line: the machine first, as the editor's
 * rail puts it, then what it picked, then its figures under their own names,
 * and a recipe's stages numbered on lines of their own (`describeLines`).
 *
 * `named` has to hold every catalog row the step names, its stages' materials
 * included, or a stage prints as an entry nobody can name.
 *
 * It takes a step off `shownFlowsOf` and no other, so a page that hands it the
 * stored row fails tsc rather than printing a current the machine will not run at.
 */
export function plannedLinesOf(
  step: AsShown<FlowStep>,
  machineNames: ReadonlyMap<number, string>,
  named: ReadonlyMap<CatalogOptionId, CatalogOption>,
  lang: Lang,
  t: Translator,
): readonly string[] {
  return describeLines(
    [
      ...(step.equipmentId === null ? [] : [machineNames.get(step.equipmentId) ?? ""]),
      ...pickedCatalogsOf(step.stepType).flatMap((catalogKey) => {
        const [view] = materialViewsOf([catalogKey], step.plannedMaterials, named);
        return view === undefined ? [] : [materialName(view, lang, t)];
      }),
    ].filter((name) => name !== ""),
    step.stepType,
    step.plannedParams,
    t,
    nameCatalogChoice([...named.values()], lang, t),
  );
}

/** Each recorded 실측값 under its own name, then each coat thickness after the resist and speed it was spun at. */
export function measuredFactsOf(
  step: {
    readonly stepType: StepType;
    readonly plannedParams: Readonly<Record<string, unknown>>;
    readonly actualParams: Readonly<Record<string, unknown>> | null;
  },
  nameOf: (optionId: number) => string | undefined,
  t: Translator,
): readonly string[] {
  const figures = measuredBoxesOf(step.stepType, step.plannedParams).flatMap((box) => {
    const held = step.actualParams?.[box.key];
    return held === undefined || held === null ? [] : [labelled(t(box.label), String(held))];
  });
  const coats = resistThicknessesIn(
    offeredMeasurement(step.stepType, step.plannedParams, step.actualParams),
  ).map((point) =>
    [
      point.resist.kind === "typed" ? point.resist.text : (nameOf(point.resist.optionId) ?? ""),
      point.rpm === undefined ? "" : withUnit(String(point.rpm), "rpm"),
      labelled(t("betaFlowFieldThicknessNm"), String(point.thicknessNm)),
    ]
      .filter((part) => part !== "")
      .join(" "),
  );
  return [...figures, ...coats];
}

/**
 * The same 실측값 as `measuredFactsOf`, each name apart from its figure, for the
 * printed flow. A coat's thickness is named by the resist and the speed it was
 * spun at, which is all that tells two of them apart.
 */
export function measuredValuesOf(
  step: Parameters<typeof measuredFactsOf>[0],
  nameOf: (optionId: number) => string | undefined,
  t: Translator,
): readonly NamedValue[] {
  const figures = measuredBoxesOf(step.stepType, step.plannedParams).flatMap((box) => {
    const held = step.actualParams?.[box.key];
    return held === undefined || held === null ? [] : [namedValue(t(box.label), figureText(held))];
  });
  const coats = resistThicknessesIn(
    offeredMeasurement(step.stepType, step.plannedParams, step.actualParams),
  ).map((point) => ({
    label: [
      point.resist.kind === "typed" ? point.resist.text : (nameOf(point.resist.optionId) ?? ""),
      point.rpm === undefined ? "" : withUnit(figureText(point.rpm), "rpm"),
    ]
      .filter((part) => part !== "")
      .join(" "),
    value: namedValue(t("betaFlowFieldThicknessNm"), figureText(point.thicknessNm)).value,
  }));
  return [...figures, ...coats];
}

/** One step as the listing's popup prints it, every string in the reader's language. */
export interface StepReadout {
  readonly stepId: number;
  /** 1-based, the number the row's chain gives the step. */
  readonly position: number;
  readonly process: string;
  readonly done: boolean;
  readonly planned: readonly string[];
  /** The 측정 장비 and then each 실측값; empty where nothing was recorded. */
  readonly measured: readonly string[];
  /** 식각률, the mask's rate and 선택비 where the step's two heights give them. */
  readonly etchLine: string | null;
  readonly note: string | null;
}

/** What is printed of a step, for a reader who is not told which row it is. */
export type StepText = Omit<StepReadout, "stepId">;

/**
 * Every flow this person owns, by chip. A flow with no steps has no entry.
 *
 * All of them in one call, because the listing draws every row on the server
 * and the popup opens with its text already there.
 */
export function flowReadouts(
  caller: ActiveCaller,
  lang: Lang,
): ReadonlyMap<ChipId, readonly StepReadout[]> {
  const t: Translator = (key) => translate(key, lang);
  const etchLines = new Map(
    measuredEtches({ ownerUserId: caller.userId }).records.map(
      (record) => [record.stepId, etchResultLine(record.measurement, t)] as const,
    ),
  );
  return readoutsOf(ownFlowSteps(caller), etchLines, lang);
}

/**
 * One flow the caller has already been allowed to read, for the page a share
 * link opens. Each measured etch is asked for by its own step, so nothing of the
 * owner's other flows is read.
 */
export function flowReadoutOf(flow: ChipFlow, lang: Lang): readonly StepReadout[] {
  const t: Translator = (key) => translate(key, lang);
  const etchLines = new Map(
    flow.steps
      .filter((step) => step.stepType === "etch" && step.actualParams !== null)
      .flatMap((step) => measuredEtches({ stepId: step.id }).records)
      .map((record) => [record.stepId, etchResultLine(record.measurement, t)] as const),
  );
  return readoutsOf(new Map([[flow.chip.id, flow.steps]]), etchLines, lang).get(flow.chip.id) ?? [];
}

/**
 * What the chip is made of, or null where nobody said. The flow's own 칩 준비
 * answers first and what the chip was started on second, which is the order the
 * etch reading takes them in.
 */
export function substrateNameOf(flow: ChipFlow, startedOn: MaterialChoice | null, lang: Lang): string | null {
  const prepared = flow.steps.find((step) => step.stepType === "chip_prep")?.plannedMaterials as
    | StepMaterials
    | undefined;
  const substrate = prepared?.substrate ?? startedOn;
  if (substrate === null) return null;
  const materials: StepMaterials = { substrate };
  const [view] = materialViewsOf(["substrate"], materials, resolveOptions(listedMaterialIds(materials)));
  return view === undefined ? null : materialName(view, lang, (key) => translate(key, lang));
}

function readoutsOf(
  flows: ReadonlyMap<ChipId, readonly FlowStep[]>,
  etchLines: ReadonlyMap<number, string | null>,
  lang: Lang,
): ReadonlyMap<ChipId, readonly StepReadout[]> {
  const t: Translator = (key) => translate(key, lang);
  const machineNames = new Map(
    listEquipmentByGroup().flatMap((listing) =>
      listing.machines.map((machine) => [machine.id as number, machine.name] as const),
    ),
  );
  return new Map(
    [...shownFlowsOf(flows)].map(([chipId, { steps, named }]) => {
      const nameOf = (id: number) => {
        const option = named.get(id as CatalogOptionId);
        return option === undefined ? undefined : labelFor(option, lang);
      };
      return [
        chipId,
        steps.map((step): StepReadout => {
          const measured = measuredFactsOf(step, nameOf, t);
          const measuredOn =
            step.measuredEquipmentId === null ? undefined : machineNames.get(step.measuredEquipmentId);
          return {
            stepId: step.id,
            position: step.position,
            process: t(STEP_REGISTRY[step.stepType].label),
            done: step.done,
            planned: plannedLinesOf(step, machineNames, named, lang, t),
            measured: measured.length === 0 || measuredOn === undefined ? measured : [measuredOn, ...measured],
            etchLine: etchLines.get(step.id) ?? null,
            note: step.note,
          };
        }),
      ] as const;
    }),
  );
}
