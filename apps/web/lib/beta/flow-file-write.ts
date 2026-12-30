import type { Lang } from "@/lib/i18n";
import { listedIdOf, typedChoice, type Choice } from "./choice";
import type { EbeamMode } from "./commissions";
import { blocksOf } from "./flow-blocks";
import { offeredHere } from "./flow-file-decode";
import { filledStep, settledStep } from "./flow-file-fill";
import {
  COMMISSION_STEP,
  FLOW_FILE_FORMAT,
  FLOW_FILE_VERSION,
  paramEntriesOf,
  type FlowFileEntry,
  type FlowFileShape,
} from "./flow-file-format";
import { machineName, machinesFor, writtenName, type FlowFileLists } from "./flow-file-names";
import type { PickedStep } from "./material-pick";
import { holdsValue } from "./recipe-ownership";
import {
  catalogsOf,
  isCatalogKey,
  labelFor,
  type CatalogKey,
  type CatalogOption,
  type CatalogOptionId,
  type StepType,
} from "./step-registry";

/**
 * A flow as the file it can be made from again.
 *
 * ONLY THE PLAN. What a flow has been through stays with it: its progress, its
 * readings and the machine they were read on, its bookings, its closing, a
 * dicing request's PDF, its rehearsed Jobs, and anybody's name.
 *
 * A material the lab no longer offers is written by the name it had, because the
 * flow really uses it and a download that failed on one would keep the designer
 * from the rest. Put back in, that name is on no list and goes in as typed.
 */
export interface WrittenStep extends PickedStep {
  readonly stepType: StepType;
  readonly commissionId: number | null;
  readonly note: string | null;
}

export interface WrittenFlow {
  readonly name: string;
  readonly ebeamMode: EbeamMode;
  /** Null for a flow from before a substrate was asked. */
  readonly substrate: Choice | null;
  readonly layoutName: string | null;
  readonly tags: readonly string[];
  readonly steps: readonly WrittenStep[];
}

interface Writer {
  readonly lists: FlowFileLists;
  /** Every catalog row the flow names, the withdrawn ones with the rest. */
  readonly named: ReadonlyMap<CatalogOptionId, CatalogOption>;
  readonly lang: Lang;
}

function nameOf(choice: Choice, catalog: CatalogKey, offered: readonly CatalogOption[], writer: Writer): string | null {
  if (choice.kind === "typed") return choice.text;
  const live = offered.find((option) => option.id === choice.optionId);
  if (live !== undefined) return writtenName(live, offered, writer.lang);
  const other =
    writer.lists.offered[catalog].find((option) => option.id === choice.optionId) ??
    writer.named.get(choice.optionId as CatalogOptionId);
  return other === undefined ? null : labelFor(other, writer.lang);
}

/** A stored value in the form its shape takes in a file, or undefined where there is nothing to write. */
function encoded(value: unknown, shape: FlowFileShape, stepType: StepType, writer: Writer): unknown {
  if (value === undefined || value === null) return undefined;
  switch (shape.kind) {
    case "name":
      return nameOf(value as Choice, shape.catalog, offeredHere(stepType, shape.catalog, writer.lists), writer) ?? undefined;
    case "layer": {
      const { layer, datatype } = value as { readonly layer: number; readonly datatype: number };
      return `${layer}/${datatype}`;
    }
    case "list": {
      const items = (value as readonly unknown[]).flatMap((item) => {
        const written = encoded(item, shape.item, stepType, writer);
        return written === undefined ? [] : [written];
      });
      return items.length === 0 ? undefined : items;
    }
    case "group": {
      const held = encodedEntries(value as Readonly<Record<string, unknown>>, shape.entries, stepType, writer);
      return Object.keys(held).length === 0 ? undefined : held;
    }
    default:
      return value;
  }
}

function encodedEntries(
  held: Readonly<Record<string, unknown>>,
  entries: readonly FlowFileEntry[],
  stepType: StepType,
  writer: Writer,
): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    entries.flatMap((entry) => {
      const written = encoded(held[entry.key], entry.shape, stepType, writer);
      return written === undefined ? [] : [[entry.key, written]];
    }),
  );
}

/** Null for each box the reader would fill in where this step has it empty (flow-file-fill.ts). */
function blanksOf<T>(
  held: Readonly<Record<string, T>>,
  filled: Readonly<Record<string, T>>,
): Readonly<Record<string, null>> {
  return Object.fromEntries(
    Object.keys(filled).flatMap((key) => (holdsValue(filled[key]) && !holdsValue(held[key]) ? [[key, null]] : [])),
  );
}

/** What the reader will take this step's own words to name: a withdrawn entry is a typed name by then. */
function asRead(step: PickedStep, writer: Writer): PickedStep {
  return {
    ...step,
    materials: Object.fromEntries(
      Object.entries(step.materials).map(([key, choice]) => {
        const id = listedIdOf(choice);
        const live = id === undefined || (isCatalogKey(key) && writer.lists.offered[key].some((one) => one.id === id));
        return [key, live ? choice : typedChoice("")];
      }),
    ),
  };
}

function present<T extends object>(held: T): T | undefined {
  return Object.keys(held).length === 0 ? undefined : held;
}

function stepOf(step: WrittenStep, substrate: Choice | null, writer: Writer): Readonly<Record<string, unknown>> {
  const { stepType } = step;
  const { lists } = writer;
  // What the editor would save, which leaves out what the step's own answers put away.
  const kept = settledStep(stepType, step);
  const filled = filledStep(stepType, asRead(kept, writer), lists, substrate);
  const machines = machinesFor(lists, stepType) ?? [];
  const machine = machines.find((one) => one.id === kept.equipmentId);
  const equipment =
    machine !== undefined ? machineName(machine, machines) : filled.equipmentId === null ? undefined : null;
  const materials = {
    ...Object.fromEntries(
      catalogsOf(stepType).flatMap((catalog) => {
        const choice = kept.materials[catalog];
        const name =
          choice === undefined ? null : nameOf(choice, catalog, offeredHere(stepType, catalog, lists), writer);
        return name === null ? [] : [[catalog, name]];
      }),
    ),
    ...blanksOf(kept.materials, filled.materials),
  };
  const params = {
    ...encodedEntries(kept.params, paramEntriesOf(stepType), stepType, writer),
    ...blanksOf(kept.params, filled.params),
  };
  return {
    type: stepType,
    note: step.note ?? undefined,
    equipment,
    materials: present(materials),
    params: present(params),
  };
}

/** JSON.stringify drops a key holding undefined, which is how everything empty stays out of the file. */
export function writeFlowFile(
  flow: WrittenFlow,
  lists: FlowFileLists,
  named: ReadonlyMap<CatalogOptionId, CatalogOption>,
  lang: Lang,
): string {
  const writer: Writer = { lists, named, lang };
  const steps = blocksOf(flow.steps).flatMap((block): readonly Readonly<Record<string, unknown>>[] => {
    const written = block.members.map((step) => stepOf(step, flow.substrate, writer));
    return block.commissionId === null ? written : [{ type: COMMISSION_STEP, steps: written }];
  });
  const file = {
    format: FLOW_FILE_FORMAT,
    version: FLOW_FILE_VERSION,
    name: flow.name,
    ebeam: flow.ebeamMode,
    substrate:
      flow.substrate === null
        ? undefined
        : (nameOf(flow.substrate, "substrate", lists.offered.substrate, writer) ?? undefined),
    layout: flow.layoutName ?? undefined,
    tags: flow.tags.length === 0 ? undefined : flow.tags,
    steps,
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}
