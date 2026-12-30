import { z, type ZodType } from "zod";
import type { DictKey } from "@/lib/i18n";
import { MARKER_LETTERS } from "./alignment-markers";
import { choiceSchema } from "./choice";
import {
  EXPOSURE_GROUP_FIELDS,
  fieldsOf,
  gatedBoxesOf,
  gateQuestionsOf,
  offersCatalog,
  offersParam,
  stageFieldsOf,
  type FieldPick,
  type RenderField,
} from "./flow-fields";
import {
  STEP_REGISTRY,
  catalogLabelFor,
  catalogsOf,
  isCatalogKey,
  paramChoiceKeysOf,
  stageMaterialsOf,
  stageVariantKeyOf,
  type CatalogKey,
  type StepType,
} from "./step-registry";

/**
 * The flow file, version 1: what a process flow looks like written down as JSON.
 *
 * 공정 플로우 파일 입력 기능 ... 사용자가 자신의 AI 등으로 커스터마이징 하기 쉽게
 * 하려고. A designer downloads a flow, or this format's guide, hands it to an
 * assistant, and puts what comes back into the site as a new flow.
 *
 * DERIVED FROM THE STEP REGISTRY AND NOT WRITTEN BESIDE IT. The reader
 * (flow-file-read.ts), the writer (flow-file-write.ts) and the guide
 * (flow-file-guide.ts) all walk the one table this module builds by opening the
 * registry's own zod schemas, so a parameter added there is read, written and
 * documented without a line here. What the walk cannot recognise it refuses to
 * guess at: a new kind of value, or a parameter flow-fields.ts has no name for,
 * throws, and flow-file-format.test.ts builds every step type.
 *
 * WHERE THE FILE DIFFERS FROM WHAT IS STORED, which is two places. A choice off
 * a list is its name and never an id, because an id means nothing to a reader
 * and points at another row on another day. A GDS layer is `"1/0"`, the way the
 * editor and every layout tool print it, and never the stored pair of numbers.
 * Everything else is the registry's own key and value: the unit is in the key
 * (`doseUcCm2`), which is what an assistant reads it by.
 *
 * A COMMISSION IS A STEP THAT HOLDS THREE. `{"type": "commission", "steps":
 * [coat, exposure, etch]}`. The alternative was the same number written on each
 * of the three, and then a file can say a body of two, or one split by a step
 * between, and every such file has to be refused in words. Nested, the body has
 * no such states and moving it moves all three.
 */
export const FLOW_FILE_FORMAT = "fab-flow";
export const FLOW_FILE_VERSION = 1;

/** Two hundred full steps are about a quarter of this. */
export const MAX_FLOW_FILE_BYTES = 1_000_000;

/**
 * The most a request that carries a file may be. The text arrives as one JSON
 * string, where a quote or a line break is two bytes, so a file inside its own
 * limit is well inside this and one far outside is not read at all.
 */
export const MAX_FLOW_FILE_BODY_BYTES = 4 * MAX_FLOW_FILE_BYTES;

/** `chipNameSchema`'s and `noteSchema`'s caps, which flows.ts keeps to itself. flow-file-command.test.ts holds them equal. */
export const MAX_FLOW_NAME = 120;
export const MAX_STEP_NOTE = 500;

export const COMMISSION_STEP = "commission";

export const TOP_KEYS = ["format", "version", "name", "ebeam", "substrate", "layout", "tags", "steps"] as const;
export const STEP_KEYS = ["type", "note", "equipment", "materials", "params"] as const;

export type FlowFileShape =
  | {
      readonly kind: "figure";
      readonly schema: ZodType;
      readonly whole: boolean;
      readonly low: { readonly at: number; readonly open: boolean } | null;
      readonly high: number | null;
    }
  | { readonly kind: "text"; readonly schema: ZodType; readonly max: number | null }
  | { readonly kind: "pick"; readonly values: readonly string[] }
  | { readonly kind: "flag" }
  /** An entry of a list by name. `onList` is false for the one box that keeps the words themselves, 식각 대상 막. */
  | { readonly kind: "name"; readonly catalog: CatalogKey; readonly onList: boolean }
  /** `max` is the highest number either half takes. Both run from 0. */
  | { readonly kind: "layer"; readonly schema: ZodType; readonly max: number }
  | { readonly kind: "list"; readonly item: FlowFileShape; readonly min: number; readonly max: number }
  | { readonly kind: "group"; readonly entries: readonly FlowFileEntry[] };

export interface FlowFileEntry {
  readonly key: string;
  readonly label: DictKey;
  readonly shape: FlowFileShape;
  /** Whether the group it sits in is refused without it. A step's own parameters never are, because an unfinished step is an ordinary one. */
  readonly required: boolean;
  readonly picks?: readonly FieldPick[];
}

type Names = Readonly<Record<string, { readonly label: DictKey; readonly picks?: readonly FieldPick[] }>>;

function namesFrom(fields: readonly RenderField[]): Names {
  return Object.fromEntries(
    fields.map((field) => [
      field.key,
      { label: field.label, ...(field.kind === "pick" ? { picks: field.picks } : {}) },
    ]),
  );
}

const MARK_LABELS = {
  P: "betaFlowFileMarkP",
  Q: "betaFlowFileMarkQ",
  R: "betaFlowFileMarkR",
  S: "betaFlowFileMarkS",
} as const satisfies Readonly<Record<(typeof MARKER_LETTERS)[number], DictKey>>;

/** What the keys inside a parameter are called, for the parameters that are more than one value. */
function namesInside(stepType: StepType, paramKey: string): Names {
  if (paramKey === "stages") {
    const variants = stageVariantsOf(stepType);
    return {
      ...Object.fromEntries(
        stageMaterialsOf(stepType).map((catalogKey) => [catalogKey, { label: catalogLabelFor(stepType, catalogKey) }]),
      ),
      ...namesFrom(variants.flatMap((variant) => [...stageFieldsOf(stepType, variant)])),
    };
  }
  if (paramKey === "exposures") {
    return { ...namesFrom(EXPOSURE_GROUP_FIELDS), layers: { label: "betaFlowExposureLayersLabel" } };
  }
  if (paramKey === "quantities") {
    return {
      name: { label: "betaFlowFieldQuantityName" },
      value: { label: "betaFlowFieldQuantityValue" },
      unit: { label: "betaFlowFieldQuantityUnit" },
      prefix: { label: "betaFlowFieldQuantityPrefix" },
    };
  }
  if (paramKey === "alignMarks") {
    return {
      ...Object.fromEntries(MARKER_LETTERS.map((letter) => [letter, { label: MARK_LABELS[letter] }])),
      xUm: { label: "betaFlowFileMarkX" },
      yUm: { label: "betaFlowFileMarkY" },
    };
  }
  return {};
}

/** Every answer that changes which stage boxes there are, and no answer. */
function stageVariantsOf(stepType: StepType): readonly (string | null)[] {
  const key = stageVariantKeyOf(stepType);
  const field = fieldsOf(stepType).find((one) => one.key === key);
  return [null, ...(field?.kind === "pick" ? field.picks.map((pick) => pick.value) : [])];
}

interface JsonBounds {
  readonly type?: string;
  readonly minimum?: number;
  readonly exclusiveMinimum?: number;
  readonly maximum?: number;
  readonly maxLength?: number;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly enum?: readonly string[];
}

function shapeOf(schema: ZodType, key: string, stepType: StepType, names: Names): FlowFileShape {
  const at = `${stepType}.${key}`;
  if ((schema as unknown) === choiceSchema) {
    const param = paramChoiceKeysOf(stepType).find((one) => one.key === key);
    const catalog = param?.catalogKey ?? key;
    if (!isCatalogKey(catalog)) throw new Error(`${at} is a choice off no catalog`);
    return { kind: "name", catalog, onList: param === undefined };
  }
  if (schema instanceof z.ZodObject) {
    const inside = schema.shape as Readonly<Record<string, ZodType>>;
    if (Object.keys(inside).sort().join() === "datatype,layer") {
      const highest = Object.values(inside).map(
        (half) => (z.toJSONSchema(half, { unrepresentable: "any" }) as JsonBounds).maximum,
      );
      const [max] = highest;
      if (max === undefined || highest.some((one) => one !== max)) throw new Error(`${at} is a layer of two ranges`);
      return { kind: "layer", schema, max };
    }
    return { kind: "group", entries: entriesOf(inside, stepType, names) };
  }
  if (schema instanceof z.ZodArray) {
    const { minItems = 0, maxItems } = z.toJSONSchema(schema, { unrepresentable: "any" }) as JsonBounds;
    if (maxItems === undefined) throw new Error(`${at} is a list with no longest length`);
    return { kind: "list", item: shapeOf(schema.element as ZodType, key, stepType, names), min: minItems, max: maxItems };
  }
  if (schema instanceof z.ZodBoolean) return { kind: "flag" };
  const bounds = z.toJSONSchema(schema, { unrepresentable: "any" }) as JsonBounds;
  if (schema instanceof z.ZodEnum && bounds.enum !== undefined) return { kind: "pick", values: bounds.enum };
  if (schema instanceof z.ZodString) return { kind: "text", schema, max: bounds.maxLength ?? null };
  if (schema instanceof z.ZodNumber) {
    return {
      kind: "figure",
      schema,
      whole: bounds.type === "integer",
      low:
        bounds.exclusiveMinimum !== undefined
          ? { at: bounds.exclusiveMinimum, open: true }
          : bounds.minimum !== undefined
            ? { at: bounds.minimum, open: false }
            : null,
      high: bounds.maximum ?? null,
    };
  }
  throw new Error(`${at} is a kind of value the flow file has no form for`);
}

function entriesOf(
  shape: Readonly<Record<string, ZodType>>,
  stepType: StepType,
  names: Names,
): readonly FlowFileEntry[] {
  return Object.entries(shape).map(([key, held]) => {
    const optional = held instanceof z.ZodOptional;
    const named = names[key];
    if (named === undefined) throw new Error(`${stepType}.${key} has no name in flow-fields.ts`);
    return {
      key,
      label: named.label,
      required: !optional,
      shape: shapeOf(optional ? (held.unwrap() as ZodType) : held, key, stepType, {
        ...names,
        ...namesInside(stepType, key),
      }),
      ...(named.picks === undefined ? {} : { picks: named.picks }),
    };
  });
}

const PARAMS = new Map<StepType, readonly FlowFileEntry[]>();

/** Everything a step of this type may write under `params`, in the registry's own order. */
export function paramEntriesOf(stepType: StepType): readonly FlowFileEntry[] {
  const held = PARAMS.get(stepType);
  if (held !== undefined) return held;
  const { shape } = STEP_REGISTRY[stepType].params as unknown as { readonly shape: Readonly<Record<string, ZodType>> };
  const built = entriesOf(shape, stepType, namesFrom(fieldsOf(stepType)));
  PARAMS.set(stepType, built);
  return built;
}

export interface PlacedEntry {
  /** The way to it from the step, `params.stages[].temperatureC`. */
  readonly path: string;
  readonly entry: FlowFileEntry;
}

/** `paramEntriesOf` flattened, a list and a group followed by what is inside them. */
export function placedEntriesOf(stepType: StepType): readonly PlacedEntry[] {
  const inside = (shape: FlowFileShape, path: string): readonly PlacedEntry[] => {
    if (shape.kind === "list") return inside(shape.item, `${path}[]`);
    if (shape.kind !== "group") return [];
    return shape.entries.flatMap((entry) => placed(entry, `${path}.${entry.key}`));
  };
  const placed = (entry: FlowFileEntry, path: string): readonly PlacedEntry[] => [
    { path, entry },
    ...inside(entry.shape, path),
  ];
  return paramEntriesOf(stepType).flatMap((entry) => placed(entry, `params.${entry.key}`));
}

export interface Condition {
  readonly key: string;
  readonly values: readonly string[];
}

/**
 * The answers a parameter or a material waits for: `pebC` is read only while
 * `peb` is `"yes"`.
 *
 * Found by asking flow-fields.ts under every combination of the answers rather
 * than by reading its gate table, which is private there and has two directions.
 */
export function conditionsOf(
  stepType: StepType,
  slot: { readonly param: string } | { readonly material: CatalogKey },
): readonly Condition[] {
  const holding = gatedBoxesOf(stepType)
    .filter((gate) =>
      "param" in slot ? gate.withholds.includes(slot.param) : gate.withholdsCatalogs.includes(slot.material),
    )
    .map((gate) => gate.key);
  const questions = gateQuestionsOf(stepType).flatMap((field) =>
    holding.includes(field.key) && field.kind === "pick"
      ? [{ key: field.key, values: field.picks.map((pick) => pick.value) }]
      : [],
  );
  const asked = questions.reduce<readonly Readonly<Record<string, string>>[]>(
    (combinations, { key, values }) =>
      combinations.flatMap((held) => values.map((value) => ({ ...held, [key]: value }))),
    [{}],
  );
  const open = asked.filter((answers) =>
    "param" in slot ? offersParam(stepType, slot.param, answers) : offersCatalog(stepType, slot.material, answers),
  );
  return questions.map(({ key, values }) => ({
    key,
    values: values.filter((value) => open.some((answers) => answers[key] === value)),
  }));
}

/**
 * The answer a figure inside a stage waits for: a deposition's `powerW` is read
 * only while `method` is `"sputter"`, and none of its figures without one.
 */
export function stageConditionsOf(stepType: StepType, key: string): readonly Condition[] {
  const variantKey = stageVariantKeyOf(stepType);
  const variants = stageVariantsOf(stepType);
  const draws = (variant: string | null) => stageFieldsOf(stepType, variant).some((field) => field.key === key);
  if (variantKey === null || variants.every(draws) || !variants.some(draws)) return [];
  return [{ key: variantKey, values: variants.flatMap((variant) => (variant !== null && draws(variant) ? [variant] : [])) }];
}

/** Whether a figure inside a stage has a box only while the stage is not a protectant. */
export function hiddenOnProtectant(stepType: StepType, key: string): boolean {
  const draws = (coatClass?: string) =>
    stageFieldsOf(stepType, null, { resist: { coatClass } }).some((field) => field.key === key);
  return draws() && !draws("protectant");
}

/** Where a key belongs on this step, for a file that wrote it somewhere else. */
export function placesOf(stepType: StepType, key: string): readonly string[] {
  return [
    ...(STEP_KEYS as readonly string[]).filter((one) => one === key),
    ...catalogsOf(stepType).flatMap((catalogKey) => (catalogKey === key ? [`materials.${catalogKey}`] : [])),
    ...placedEntriesOf(stepType).flatMap(({ path, entry }) => (entry.key === key ? [path] : [])),
  ];
}
