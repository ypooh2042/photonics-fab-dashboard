import { listedChoice, typedChoice, type Choice } from "./choice";
import { offersCatalog, offersParam, stageFieldsOf } from "./flow-fields";
import { paramEntriesOf, type FlowFileShape } from "./flow-file-format";
import type { FlowFileLists } from "./flow-file-names";
import {
  CATALOG_KEYS,
  STEP_TYPES,
  catalogsOf,
  stageMaterialsOf,
  stageVariantOf,
  type CatalogKey,
  type CatalogOption,
  type CatalogOptionId,
  type StepType,
} from "./step-registry";

/** Lists for the flow file's own tests, with nothing in them but what a case puts there. Every name is made up. */

export function entry(
  catalogKey: CatalogKey,
  id: number,
  label: string,
  more: Partial<Pick<CatalogOption, "labelEn" | "details" | "pairedResistIds">> = {},
): CatalogOption {
  return {
    id: id as CatalogOptionId,
    catalogKey,
    label,
    labelEn: null,
    details: {},
    pairedResistIds: [],
    spinCurve: null,
    imageFileId: null,
    retiredAt: null,
    createdAt: "2026-01-01 00:00:00",
    ...more,
  };
}

export function listsOf(
  entries: readonly CatalogOption[] = [],
  more: Partial<Omit<FlowFileLists, "offered">> = {},
): FlowFileLists {
  return {
    offered: Object.fromEntries(
      CATALOG_KEYS.map((key) => [key, entries.filter((one) => one.catalogKey === key)]),
    ) as unknown as FlowFileLists["offered"],
    machines: {},
    targetMaterials: [],
    layouts: [],
    tags: [],
    ...more,
  };
}

/** A value for each shape, built from the shape, so a parameter added to the registry is in the round trip that day. */
function sampleOf(shape: FlowFileShape, ids: Readonly<Record<CatalogKey, number>>, nth = 0): unknown {
  switch (shape.kind) {
    case "figure": {
      const low = shape.low?.at ?? 0;
      const value = Math.min(Math.max(low, 0) + (shape.whole ? 3 : 2.5), shape.high ?? Infinity);
      shape.schema.parse(value);
      return value + nth;
    }
    case "text":
      return `글 ${nth + 1}`;
    case "pick":
      return shape.values[0];
    case "flag":
      return true;
    case "name":
      return shape.onList ? listedChoice(ids[shape.catalog]) : typedChoice("Si3N4");
    case "layer":
      return { layer: 3 + nth, datatype: 0 };
    case "list":
      return [0, 1].map((index) => sampleOf(shape.item, ids, index));
    case "group":
      return Object.fromEntries(shape.entries.map((entry) => [entry.key, sampleOf(entry.shape, ids, nth)]));
  }
}

export interface FullStep {
  readonly stepType: StepType;
  readonly params: Readonly<Record<string, unknown>>;
  readonly materials: Readonly<Record<string, Choice>>;
}

/** The stages with the figures the answers beside them draw a box for, which is what a flow file holds. */
function drawnStages(stepType: StepType, all: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  if (!Array.isArray(all.stages)) return all;
  const drawn: readonly string[] = [
    ...stageMaterialsOf(stepType),
    ...stageFieldsOf(stepType, stageVariantOf(stepType, all)).map((field) => field.key),
  ];
  return {
    ...all,
    stages: all.stages.map((stage: object) => Object.fromEntries(Object.entries(stage).filter(([key]) => drawn.includes(key)))),
  };
}

/** Every step type with every box filled, twice over where an answer swaps some boxes for others. */
export function fullSteps(ids: Readonly<Record<CatalogKey, number>>): readonly FullStep[] {
  return STEP_TYPES.flatMap((stepType) => {
    const entries = paramEntriesOf(stepType);
    const first = Object.fromEntries(entries.map((entry) => [entry.key, sampleOf(entry.shape, ids)]));
    const last = Object.fromEntries(
      entries.flatMap((entry) => (entry.shape.kind === "pick" ? [[entry.key, entry.shape.values.at(-1)]] : [])),
    );
    const variants = Object.keys(last).length === 0 ? [first] : [first, { ...first, ...last }];
    return variants.map((every) => drawnStages(stepType, every)).map((all) => ({
      stepType,
      params: Object.fromEntries(Object.entries(all).filter(([key]) => offersParam(stepType, key, all))),
      materials: Object.fromEntries(
        catalogsOf(stepType).flatMap((key) =>
          ids[key] > 0 && offersCatalog(stepType, key, all) ? [[key, listedChoice(ids[key])]] : [],
        ),
      ),
    }));
  });
}
