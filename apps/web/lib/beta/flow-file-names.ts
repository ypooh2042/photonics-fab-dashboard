import type { MachineCapabilities } from "./equipment-fit";
import type { LayoutChoiceView } from "./layout-pick";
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

/** One of this designer's layouts, as the dialog's list offers it. */
export interface FlowFileLayout extends LayoutChoiceView {
  /** The layers the file draws, as a flow file writes one. Empty until it has been analyzed. */
  readonly layers: readonly string[];
}

export interface FlowFileLists {
  readonly offered: Readonly<Record<CatalogKey, readonly CatalogOption[]>>;
  readonly machines: Readonly<Partial<Record<EquipmentGroupKey, readonly FlowFileMachine[]>>>;
  readonly targetMaterials: readonly string[];
  readonly layouts: readonly FlowFileLayout[];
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

interface NameIndex {
  readonly spelled: ReadonlyMap<string, readonly CatalogOption[]>;
  readonly folded: ReadonlyMap<string, readonly CatalogOption[]>;
}

/** One list's names, indexed the first time they are asked for: a file asks for hundreds, and one list may hold as many. */
const INDEXES = new WeakMap<readonly CatalogOption[], NameIndex>();

function indexBy(options: readonly CatalogOption[], spell: (name: string) => string): NameIndex["spelled"] {
  const index = new Map<string, CatalogOption[]>();
  for (const option of options) {
    for (const name of new Set([option.label, option.labelEn].flatMap((one) => (one === null ? [] : [spell(one)])))) {
      const held = index.get(name);
      if (held === undefined) index.set(name, [option]);
      else held.push(option);
    }
  }
  return index;
}

function indexOf(options: readonly CatalogOption[]): NameIndex {
  const held = INDEXES.get(options);
  if (held !== undefined) return held;
  const built = { spelled: indexBy(options, (name) => name), folded: indexBy(options, foldName) };
  INDEXES.set(options, built);
  return built;
}

/**
 * Every entry a name means, in either language. More than one is a name that
 * settles nothing, and who reads it has to ask: one entry's English name can be
 * another's Korean one, and picking between them put 88 nm where the designer
 * had read 20.
 *
 * The spelling as it stands comes before the folded one, so two entries that
 * differ only by case are each still reachable by their own.
 */
export function entriesNamed(options: readonly CatalogOption[], name: string): readonly CatalogOption[] {
  const { spelled, folded } = indexOf(options);
  return spelled.get(name.trim()) ?? folded.get(foldName(name)) ?? [];
}

/** The name that reads back as this entry and no other, in the reader's language where that one does. Null where neither does. */
export function writtenName(option: CatalogOption, options: readonly CatalogOption[], lang: Lang): string | null {
  return (
    [labelFor(option, lang), option.label, option.labelEn].find((name) => {
      const meant = name === null ? [] : entriesNamed(options, name);
      return meant.length === 1 && meant[0].id === option.id;
    }) ?? null
  );
}

/** Plain spaces, unlike the one the screen prints: this is typed into a file. */
const INSTITUTION_AFTER = " · ";

function withInstitution(machine: FlowFileMachine): string {
  return machine.institution === null ? machine.name : `${machine.name}${INSTITUTION_AFTER}${machine.institution}`;
}

/**
 * Every machine a name could mean, by its own name or with its institution
 * after it. Both at once and neither first: a machine may be called
 * `Tool0 · Lab` where another is Tool0 of Lab, and then that spelling is both.
 */
export function machinesNamed(machines: readonly FlowFileMachine[], name: string): readonly FlowFileMachine[] {
  const spelled = name.trim();
  const wanted = foldName(name);
  const exact = machines.filter((machine) => machine.name === spelled || withInstitution(machine) === spelled);
  return exact.length > 0
    ? exact
    : machines.filter((machine) => foldName(machine.name) === wanted || foldName(withInstitution(machine)) === wanted);
}

/** The spelling that reads back as this machine and no other: its name, or that with the institution. Null for one no spelling singles out. */
export function machineName(machine: FlowFileMachine, machines: readonly FlowFileMachine[]): string | null {
  return (
    [machine.name, withInstitution(machine)].find((name) => {
      const meant = machinesNamed(machines, name);
      return meant.length === 1 && meant[0].id === machine.id;
    }) ?? null
  );
}

/** What a reader is shown a machine as, which is as much of it as there is when nothing singles it out. */
export function machineShown(machine: FlowFileMachine, machines: readonly FlowFileMachine[]): string {
  return machineName(machine, machines) ?? withInstitution(machine);
}
