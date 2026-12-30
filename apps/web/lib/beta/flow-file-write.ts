import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { listedIdOf, typedChoice, type Choice } from "./choice";
import type { EbeamMode } from "./commissions";
import { layerKey, templateRoleOf, type LayerId } from "./exposure-layer-pick";
import { withUnit } from "./fact-run";
import { blocksOf } from "./flow-blocks";
import { TYPED_KEY, nth, remarks, under, type Place, type Remarks } from "./flow-file-decode";
import { filledStep, settledStep } from "./flow-file-fill";
import { fileLocks } from "./flow-file-locks";
import {
  COMMISSION_STEP,
  FLOW_FILE_FORMAT,
  FLOW_FILE_VERSION,
  MAX_FLOW_FILE_BYTES,
  paramEntriesOf,
  type FlowFileEntry,
  type FlowFileShape,
} from "./flow-file-format";
import { entriesNamed, machineName, machineShown, machinesFor, writtenName, type FlowFileLists } from "./flow-file-names";
import { flowFileBytes, say, type Remark } from "./flow-file-says";
import type { PickedStep } from "./material-pick";
import { holdsValue } from "./recipe-ownership";
import { forcedParams } from "./step-locks";
import {
  STEP_REGISTRY,
  catalogLabelFor,
  catalogsOf,
  isCatalogKey,
  labelFor,
  offersTypedChoice,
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
 *
 * A NAME IS WRITTEN ONLY WHERE READING IT BACK FINDS THE SAME THING. A typed name
 * is always written `{"typed": "…"}`, whether or not a list has it today: as
 * plain text it became the list's entry, with the entry's thickness, on the day
 * somebody registered the name. A machine or a recipe that no spelling singles
 * out is left out, and the download says that: the reader would have to refuse
 * the name, or the flow would come back with another machine.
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
  /** `lists` with those in it as well, for what a step shows by what it names (settledStep). */
  readonly known: FlowFileLists;
  readonly mode: EbeamMode;
  readonly lang: Lang;
  /** What could not be written as it is, for the download to say. */
  readonly notices: Remarks;
}

type WrittenName = string | { readonly [TYPED_KEY]: string };

function rowOf(id: number, catalog: CatalogKey, writer: Writer): CatalogOption | undefined {
  return writer.lists.offered[catalog].find((option) => option.id === id) ?? writer.named.get(id as CatalogOptionId);
}

/** A choice as the reader will take it back. Null for one there is no writing. */
function nameOf(choice: Choice, catalog: CatalogKey, place: Place, writer: Writer): WrittenName | null {
  const { lists, lang, notices } = writer;
  const all = lists.offered[catalog];
  if (choice.kind === "typed") return { [TYPED_KEY]: choice.text };
  const row = rowOf(choice.optionId, catalog, writer);
  if (row === undefined) return null;
  const live = all.some((option) => option.id === row.id);
  const name = live ? writtenName(row, all, lang) : null;
  if (name !== null) return name;
  const called = labelFor(row, lang);
  if (!live && entriesNamed(all, called).length === 0) return called;
  if (!offersTypedChoice(catalog)) {
    notices.add(place, translate("betaFlowFileRecipeUnwritten", lang), called);
    return null;
  }
  notices.add(place, translate("betaFlowFileWrittenTyped", lang), called);
  return { [TYPED_KEY]: called };
}

/** The words of 식각 대상 막. Plain, because the reader keeps them as words whatever a list has, now or later. */
function wordsOf(choice: Choice, catalog: CatalogKey, writer: Writer): string | null {
  if (choice.kind === "typed") return choice.text;
  const row = rowOf(choice.optionId, catalog, writer);
  return row === undefined ? null : labelFor(row, writer.lang);
}

/**
 * One exposure's layers as the editor's own list would send them: each once, and
 * the field blocks, which no beam writes, not at all. A dose of nothing but
 * field blocks keeps them: with none left it would be a dose on every layer.
 */
function layersOf(value: unknown): readonly string[] {
  const layers = value as readonly LayerId[];
  const written = layers.filter((layer) => templateRoleOf(layer) !== "field_block");
  return [...new Set((written.length === 0 ? layers : written).map(layerKey))];
}

/** A stored value in the form its shape takes in a file, or undefined where there is nothing to write. */
function encoded(value: unknown, shape: FlowFileShape, place: Place, writer: Writer): unknown {
  if (value === undefined || value === null) return undefined;
  switch (shape.kind) {
    case "name": {
      const choice = value as Choice;
      const name = shape.onList ? nameOf(choice, shape.catalog, place, writer) : wordsOf(choice, shape.catalog, writer);
      return name ?? undefined;
    }
    case "layer":
      return layerKey(value as LayerId);
    case "list": {
      if (shape.item.kind === "layer") return (value as readonly unknown[]).length === 0 ? undefined : layersOf(value);
      const items = (value as readonly unknown[]).flatMap((item, index) => {
        const written = encoded(item, shape.item, nth(place, index), writer);
        return written === undefined ? [] : [written];
      });
      return items.length === 0 ? undefined : items;
    }
    case "group": {
      const held = encodedEntries(value as Readonly<Record<string, unknown>>, shape.entries, place, writer);
      return Object.keys(held).length === 0 ? undefined : held;
    }
    default:
      return value;
  }
}

function encodedEntries(
  held: Readonly<Record<string, unknown>>,
  entries: readonly FlowFileEntry[],
  place: Place,
  writer: Writer,
): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    entries.flatMap((entry) => {
      const here = under(place, entry.key, translate(entry.label, writer.lang));
      const written = encoded(held[entry.key], entry.shape, here, writer);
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

/** What the reader will take this step's own words to name: a withdrawn entry is a typed name by then, and so is one with no name of its own. */
function asRead(step: PickedStep, { lists, lang }: Writer): PickedStep {
  return {
    ...step,
    materials: Object.fromEntries(
      Object.entries(step.materials).map(([key, choice]) => {
        const id = listedIdOf(choice);
        const live = id === undefined || !isCatalogKey(key) ? undefined : lists.offered[key].find((one) => one.id === id);
        const kept =
          id === undefined || (isCatalogKey(key) && live !== undefined && writtenName(live, lists.offered[key], lang) !== null);
        return [key, kept ? choice : typedChoice("")];
      }),
    ),
  };
}

function present<T extends object>(held: T): T | undefined {
  return Object.keys(held).length === 0 ? undefined : held;
}

function stepOf(
  step: WrittenStep,
  place: Place,
  substrate: Choice | null,
  writer: Writer,
): Readonly<Record<string, unknown>> {
  const { stepType } = step;
  const { lists, lang, notices } = writer;
  // What the editor would save and the screen shows (settledStep), which the PDF is held to as well.
  const shown = settledStep(stepType, step, writer.known);
  const locks = fileLocks(stepType, shown.materials, writer.mode, {
    films: lists.offered.film,
    substrates: writer.known.offered.substrate,
  });
  const kept = { ...shown, params: { ...shown.params, ...forcedParams(locks) } };
  const filled = filledStep(stepType, asRead(kept, writer), lists, substrate);
  const machines = machinesFor(lists, stepType) ?? [];
  const machine = machines.find((one) => one.id === kept.equipmentId);
  const machineCalled = machine === undefined ? null : machineName(machine, machines);
  if (machine !== undefined && machineCalled === null) {
    notices.add(
      under(place, "equipment", translate("betaFlowFileKeyEquipment", lang)),
      translate("betaFlowFileMachineUnwritten", lang),
      machineShown(machine, machines),
    );
  }
  const materials = {
    ...Object.fromEntries(
      catalogsOf(stepType).flatMap((catalog) => {
        const choice = kept.materials[catalog];
        const here = under(under(place, "materials"), catalog, translate(catalogLabelFor(stepType, catalog), lang));
        const name = choice === undefined ? null : nameOf(choice, catalog, here, writer);
        return name === null ? [] : [[catalog, name]];
      }),
    ),
    ...blanksOf(kept.materials, filled.materials),
  };
  const params = {
    ...encodedEntries(kept.params, paramEntriesOf(stepType), under(place, "params"), writer),
    ...blanksOf(kept.params, filled.params),
  };
  return {
    type: stepType,
    note: step.note ?? undefined,
    equipment: machineCalled ?? (filled.equipmentId === null ? undefined : null),
    materials: present(materials),
    params: present(params),
  };
}

export interface FlowFileText {
  readonly text: string;
  /** What the file does not hold as the flow does. */
  readonly notices: readonly Remark[];
}

/**
 * The substrate the file says at its top. A flow from before one was asked has
 * none there, and its prep step may: the file has to have one to go back in,
 * and that is the chip the flow is run on.
 */
function substrateOf(flow: WrittenFlow): Choice | null {
  return (
    flow.substrate ??
    flow.steps.find((step) => step.stepType === "chip_prep" && step.materials.substrate !== undefined)?.materials
      .substrate ??
    null
  );
}

/** The lists with these entries on them too, each once. */
function withEntries(lists: FlowFileLists, entries: readonly CatalogOption[]): FlowFileLists {
  const gone = entries.filter((one) => !lists.offered[one.catalogKey].some((option) => option.id === one.id));
  const offered = Object.fromEntries(
    Object.entries(lists.offered).map(([key, options]) => [key, [...options, ...gone.filter((one) => one.catalogKey === key)]]),
  ) as unknown as FlowFileLists["offered"];
  return { ...lists, offered };
}

/** JSON.stringify drops a key holding undefined, which is how everything empty stays out of the file. */
export function writeFlowFile(
  flow: WrittenFlow,
  lists: FlowFileLists,
  named: ReadonlyMap<CatalogOptionId, CatalogOption>,
  lang: Lang,
): FlowFileText {
  const known = withEntries(lists, [...named.values()]);
  const writer: Writer = { lists, named, known, mode: flow.ebeamMode, lang, notices: remarks(lang, Infinity) };
  const t = (key: DictKey) => translate(key, lang);
  const top: Place = { labels: [], path: "" };
  const substrate = substrateOf(flow);
  const placed = flow.steps.map((step, index) => {
    const process = t(STEP_REGISTRY[step.stepType].label);
    const place: Place = { labels: [say("betaFlowFileWhereStep", lang, { n: index + 1, process })], path: "" };
    return { ...step, place };
  });
  const steps = blocksOf(placed).flatMap((block): readonly Readonly<Record<string, unknown>>[] => {
    const written = block.members.map((step) => stepOf(step, step.place, substrate, writer));
    return block.commissionId === null ? written : [{ type: COMMISSION_STEP, steps: written }];
  });
  const file = {
    format: FLOW_FILE_FORMAT,
    version: FLOW_FILE_VERSION,
    name: flow.name,
    ebeam: flow.ebeamMode,
    substrate:
      substrate === null
        ? undefined
        : (nameOf(substrate, "substrate", under(top, "substrate", t("betaFlowFileKeySubstrate")), writer) ?? undefined),
    layout: flow.layoutName ?? undefined,
    tags: flow.tags.length === 0 ? undefined : flow.tags,
    steps,
  };
  // Laid out to be read, unless that alone is what puts it past the size a file goes back in at.
  const laidOut = `${JSON.stringify(file, null, 2)}\n`;
  const text = flowFileBytes(laidOut) <= MAX_FLOW_FILE_BYTES ? laidOut : `${JSON.stringify(file)}\n`;
  if (flowFileBytes(text) > MAX_FLOW_FILE_BYTES) {
    const max = withUnit(String(MAX_FLOW_FILE_BYTES / 1_000_000), "MB");
    writer.notices.add(top, say("betaFlowFileWrittenTooBig", lang, { max }));
  }
  return { text, notices: writer.notices.kept() };
}
