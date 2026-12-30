import type { MachineCapabilities } from "./equipment-fit";
import type { PickLists } from "./material-pick";
import { machineGroupOfStep, type EquipmentGroupKey } from "./equipment-groups";
import { labelFor, type CatalogKey, type CatalogOption, type StepType } from "./step-registry";
import type { Lang } from "@/lib/i18n";

/** What a flow file's names are looked up in, which is what the editor's boxes offer this designer now. */

export interface FlowFileMachine {
  readonly id: number;
  readonly name: string;
  readonly institution: string | null;
  readonly capabilities: MachineCapabilities;
}

export interface FlowFileLists {
  readonly offered: Readonly<Record<CatalogKey, readonly CatalogOption[]>>;
  readonly machines: Readonly<Partial<Record<EquipmentGroupKey, readonly FlowFileMachine[]>>>;
  readonly targetMaterials: readonly string[];
  readonly layouts: readonly { readonly id: number; readonly name: string; readonly ready: boolean }[];
  /** The tags this designer's flows already carry, whose spelling a new one takes. */
  readonly tags: readonly string[];
}

/** Null for a step type that has no 장비 box. */
export function machinesFor(lists: FlowFileLists, stepType: StepType): readonly FlowFileMachine[] | null {
  const group = machineGroupOfStep(stepType);
  return group === null ? null : (lists.machines[group.key] ?? []);
}

export function pickListsFor(lists: FlowFileLists, stepType: StepType): PickLists {
  return {
    offered: lists.offered,
    machines: machinesFor(lists, stepType) ?? [],
    targetMaterials: lists.targetMaterials,
  };
}

/**
 * One name, whatever case, width or spacing it was typed in. NFKC is what makes
 * the two characters that both print as µ one letter, and an assistant writes
 * either.
 */
export function foldName(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

type Named = Pick<CatalogOption, "label" | "labelEn">;

/**
 * The entry a name means. The spelling as it stands first, then the Korean
 * name, then the English one: the lists hold no two live entries with one label,
 * but one entry's English name can be another's Korean one.
 */
export function entryNamed<T extends Named>(options: readonly T[], name: string): T | null {
  const wanted = foldName(name);
  return (
    options.find((option) => option.label === name) ??
    options.find((option) => foldName(option.label) === wanted) ??
    options.find((option) => option.labelEn !== null && foldName(option.labelEn) === wanted) ??
    null
  );
}

/** What to write for an entry so that reading it finds the same one: its name in the reader's language, or its label where that name leads elsewhere. */
export function writtenName(option: CatalogOption, options: readonly CatalogOption[], lang: Lang): string {
  const name = labelFor(option, lang);
  const found = entryNamed(options, name);
  return found === null || found.id === option.id ? name : option.label;
}

/** Plain spaces, unlike the one the screen prints: this is typed into a file. */
const INSTITUTION_AFTER = " · ";

function withInstitution(machine: FlowFileMachine): string {
  return machine.institution === null ? machine.name : `${machine.name}${INSTITUTION_AFTER}${machine.institution}`;
}

/** One name at two institutions is two machines, and then the institution is part of the name. */
export function machineName(machine: FlowFileMachine, machines: readonly FlowFileMachine[]): string {
  const shared = machines.filter((other) => foldName(other.name) === foldName(machine.name)).length > 1;
  return shared ? withInstitution(machine) : machine.name;
}

/** Every machine a name could mean. More than one is a name two institutions share. */
export function machinesNamed(machines: readonly FlowFileMachine[], name: string): readonly FlowFileMachine[] {
  const wanted = foldName(name);
  const whole = machines.filter((machine) => foldName(withInstitution(machine)) === wanted);
  return whole.length === 1 ? whole : machines.filter((machine) => foldName(machine.name) === wanted);
}
