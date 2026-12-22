import type { DictKey } from "@/lib/i18n";
import { STEP_REGISTRY, STEP_TYPES, type CatalogKey, type StepType } from "./step-registry";

/**
 * Which processes run on a machine somebody would pick, and whether a step of
 * that process is born holding the lab's only machine for it.
 *
 * A Record over every step type rather than a list of the ones that do, so a
 * twelfth step type fails to compile here until somebody decides. Chip prep,
 * cleaning and resist coating are null by the owner's decision on 2026-12-19:
 * they are bench work, not a machine of the lab's.
 *
 * 기타 공정 never prefills. A custom step is anything the designer names, so the
 * one machine filed under 기타 is not the obvious answer for it.
 *
 * `lists` is what a machine of the group can say it runs (0064): a recipe
 * catalog's links pin those recipes to the machine, a material catalog's links
 * are the materials it supports. Each is a catalog the step names, directly,
 * inside a stage or in a parameter of its own, which equipment-fit.test.ts
 * holds. `statesMethod` is 증착 방식, and `etchesMaterials` is 식각 가능 물질:
 * an etch machine names the materials it etches out of the substrate
 * catalog's materials (0069), which replaced its film list because 사용 가능한
 * 박막이 아니라 기판을 받아야함. equipment-fit.ts checks them against the step's
 * 식각 대상 막 by name and never against its hard mask.
 */
const MACHINE_PICK = {
  chip_prep: null,
  cleaning: null,
  resist_coating: null,
  ebeam_litho: { prefillsSoleMachine: true, lists: ["ebeam_recipe"], statesMethod: false, etchesMaterials: false },
  etch: { prefillsSoleMachine: true, lists: ["etch_chemistry"], statesMethod: false, etchesMaterials: true },
  cvd: { prefillsSoleMachine: true, lists: ["film"], statesMethod: false, etchesMaterials: false },
  photolitho: { prefillsSoleMachine: true, lists: ["photo_recipe"], statesMethod: false, etchesMaterials: false },
  metal_deposition: {
    prefillsSoleMachine: true,
    lists: ["deposition_recipe", "metal"],
    statesMethod: true,
    etchesMaterials: false,
  },
  cmp: { prefillsSoleMachine: true, lists: ["polish_recipe"], statesMethod: false, etchesMaterials: false },
  dicing: { prefillsSoleMachine: true, lists: [], statesMethod: false, etchesMaterials: false },
  custom: { prefillsSoleMachine: false, lists: [], statesMethod: false, etchesMaterials: false },
} as const satisfies Record<StepType, MachinePick | null>;

interface MachinePick {
  readonly prefillsSoleMachine: boolean;
  readonly lists: readonly CatalogKey[];
  readonly statesMethod: boolean;
  readonly etchesMaterials: boolean;
}

type MachineStepType = { [K in StepType]: (typeof MACHINE_PICK)[K] extends null ? never : K }[StepType];

/** 측정 장비로 넣으면 될듯: the measuring machines are a group of their own, after every process. */
export type EquipmentGroupKey = MachineStepType | "measurement";

export interface EquipmentGroup {
  readonly key: EquipmentGroupKey;
  readonly labelKey: DictKey;
  /** Whether a step of this group is born holding the group's machine when the lab has exactly one. */
  readonly prefillsSoleMachine: boolean;
  /** The catalogs a machine of this group may link, in the order its dialog and detail page draw them. */
  readonly lists: readonly CatalogKey[];
  /** Whether a machine of this group states its 증착 방식. */
  readonly statesMethod: boolean;
  /** Whether a machine of this group names 식각 가능 물질, checked against the step's 식각 대상 막. */
  readonly etchesMaterials: boolean;
}

function picksAMachine(stepType: StepType): stepType is MachineStepType {
  return MACHINE_PICK[stepType] !== null;
}

/** The groups in the order the tab draws them: the processes in flow order, then measurement. */
export const EQUIPMENT_GROUPS: readonly EquipmentGroup[] = [
  ...STEP_TYPES.filter(picksAMachine).map((stepType) => ({
    key: stepType,
    labelKey: STEP_REGISTRY[stepType].label,
    prefillsSoleMachine: MACHINE_PICK[stepType].prefillsSoleMachine,
    lists: MACHINE_PICK[stepType].lists,
    statesMethod: MACHINE_PICK[stepType].statesMethod,
    etchesMaterials: MACHINE_PICK[stepType].etchesMaterials,
  })),
  {
    key: "measurement",
    labelKey: "betaEquipmentGroupMeasurement",
    prefillsSoleMachine: false,
    lists: [],
    statesMethod: false,
    etchesMaterials: false,
  },
];

export function equipmentGroupOf(raw: string): EquipmentGroup | null {
  return EQUIPMENT_GROUPS.find((group) => group.key === raw) ?? null;
}

/** The list's address with one group's tab open. */
export function equipmentTabHref(key: EquipmentGroupKey): string {
  return `/equipment?tab=${key}`;
}

/** The group a step of this type picks its machine from, or null for a step that picks none. */
export function machineGroupOfStep(stepType: StepType): EquipmentGroup | null {
  return picksAMachine(stepType) ? equipmentGroupOf(stepType) : null;
}
