import { translate, type DictKey } from "@/lib/i18n";
import { listedIdOf, type Choice } from "./choice";
import type { EbeamMode } from "./commissions";
import { defaultedParams, fieldsOf, offersCatalog, offersParam } from "./flow-fields";
import {
  choiceNamed,
  decodedEntries,
  groupOf,
  isBlank,
  namesSaid,
  nth,
  offeredHere,
  refuseUnknownKeys,
  textAt,
  under,
  type Place,
  type Reader,
} from "./flow-file-decode";
import { filledStep, settledStep, slotsUnlikeRecipe, stageBoxesOf } from "./flow-file-fill";
import {
  MAX_STEP_NOTE,
  conditionsOf,
  hiddenOnProtectant,
  paramEntriesOf,
  stageConditionsOf,
  type Condition,
  type FlowFileEntry,
} from "./flow-file-format";
import { fileLocks } from "./flow-file-locks";
import { entriesNamed, machineName, machineShown, machinesFor, machinesNamed } from "./flow-file-names";
import { candidatesSaid, conditionsSaid, mustBeA, quoted, say } from "./flow-file-says";
import type { PickedStep } from "./material-pick";
import { holdsValue } from "./recipe-ownership";
import { forcedParams, lockedKeys, type ParamLocks } from "./step-locks";
import {
  CATALOG_ROLES,
  PLANNED_STEP_PARAMS,
  RECIPE_STAGES_KEY,
  catalogLabelFor,
  catalogsOf,
  labelFor,
  paramChoicesOf,
  recipeChoiceCatalogOf,
  stageChoicesOf,
  stageMaterialsOf,
  stageVariantKeyOf,
  type StepType,
} from "./step-registry";

/**
 * One step of a flow file, from its keys to what the row will hold: each value
 * read, the recipe's own filled in under them, and the rules that need the whole
 * step asked last.
 */
export interface PlannedStep extends PickedStep {
  readonly stepType: StepType;
  readonly note: string | null;
  /** The boxes whose values are not the file's own, by their names, for the preview to say so. */
  readonly filled: FilledBoxes;
}

export interface FilledBoxes {
  /** What the file left out and a recipe has. */
  readonly recipe: readonly DictKey[];
  /** What the list fixes, whether or not the file wrote it: it is the list's figure either way. */
  readonly list: readonly DictKey[];
}

export interface PlacedStep {
  readonly planned: PlannedStep;
  readonly place: Place;
}

export interface StepReading {
  readonly stepType: StepType;
  readonly held: ReadonlyMap<string, unknown>;
  readonly place: Place;
  readonly mode: EbeamMode | null;
  readonly substrate: Choice | null;
  readonly reader: Reader;
}

/** The three groups of a step as the file wrote them, before anything in them was read. */
interface WrittenStep {
  readonly held: ReadonlyMap<string, unknown>;
  readonly materials: ReadonlyMap<string, unknown>;
  readonly params: ReadonlyMap<string, unknown>;
}

/**
 * Whether the answer a rule turns on is not to be had, because it was refused
 * itself or would have come from a recipe that was. What waits on such an answer
 * is not judged: it may be right once that one is.
 */
type Unsure = (param: string) => boolean;

/**
 * EVERY RULE IS ASKED EVEN WHERE A VALUE WAS REFUSED, all but the ones that
 * turn on that value. They used to wait for a step whose every value read, and
 * then `"developS": "90"` beside a `pebC` with no `peb` took two rounds to hear
 * about two faults that have nothing to do with each other.
 */
export function stepRead(reading: StepReading): PlacedStep | null {
  const { stepType, held, place, substrate, reader } = reading;
  const { lang, lists, problems } = reader;
  const before = problems.count();
  const notePlace = under(place, "note", translate("betaFlowFileKeyNote", lang));
  const note = textAt(held.get("note") === "" ? null : held.get("note"), notePlace, MAX_STEP_NOTE, reader);
  const machinePlace = under(place, "equipment", translate("betaFlowFileKeyEquipment", lang));
  const equipmentId = equipmentAt(held.get("equipment"), machinePlace, stepType, reader);
  const materialGroup = groupAt(held.get("materials"), under(place, "materials", null), "betaFlowFileKeyMaterials", reader);
  const paramGroup = groupAt(held.get("params"), under(place, "params", null), "betaFlowFileKeyParams", reader);
  const written: WrittenStep = { held, materials: materialGroup ?? NOTHING, params: paramGroup ?? NOTHING };
  const params = paramsAt(written.params, under(place, "params"), stepType, reader);
  const materials = materialsAt(written.materials, under(place, "materials"), stepType, reader);
  const stated: PickedStep = { params: params.read, materials: materials.read, equipmentId };

  const recipeLost =
    materialGroup === null || catalogsOf(stepType).some((key) => CATALOG_ROLES[key] === "recipe" && materials.refused.has(key));
  const unsure: Unsure = (key) =>
    paramGroup === null || params.refused.has(key) || (recipeLost && !written.params.has(key));

  const filled = withBlanks(filledStep(stepType, stated, lists, substrate), written);
  refuseGated(stepType, written, filled, unsure, place, reader);
  const unlocked = withoutFalseRecipe(stepType, settledStep(stepType, filled, lists), place, reader);
  const locks = fileLocks(stepType, unlocked.materials, reading.mode, {
    films: lists.offered.film,
    substrates: lists.offered.substrate,
  });
  const settled = lockedStep(reading, written, stated, unlocked, locks);
  refuseHiddenStageBoxes(stepType, written, filled, unsure, place, reader);
  refuseUnofferedFills(stepType, written, filled, settled, (group, key) => (group === "params" ? params : materials).refused.has(key), place, reader);
  refuseLeftovers(stepType, written, settled, params.refused, place, reader);
  sayOpenDoses(settled, place, reader);
  return problems.count() > before
    ? null
    : { planned: { stepType, note, ...settled, filled: filledBoxesOf(stepType, stated, filled, unlocked, locks) }, place };
}

/** What a group's own boxes hold, and the keys of those that were refused. */
interface ReadBoxes<T> {
  readonly read: Readonly<Record<string, T>>;
  readonly refused: ReadonlySet<string>;
}

/** Each box read apart, so that which of them was refused is known. */
function boxesRead<T>(keys: readonly string[], reader: Reader, readOne: (key: string) => T | undefined): ReadBoxes<T> {
  const boxes = keys.map((key) => {
    const before = reader.problems.count();
    const value = readOne(key);
    return { key, value, refused: reader.problems.count() > before };
  });
  return {
    read: Object.fromEntries(boxes.flatMap(({ key, value }) => (value === undefined ? [] : [[key, value]]))),
    refused: new Set(boxes.flatMap(({ key, refused }) => (refused ? [key] : []))),
  };
}

function paramsAt(
  written: ReadonlyMap<string, unknown>,
  place: Place,
  stepType: StepType,
  reader: Reader,
): ReadBoxes<unknown> {
  const entries = paramEntriesOf(stepType);
  const keys = entries.map((entry) => entry.key);
  refuseUnknownKeys(written, keys, place, reader, stepType);
  return boxesRead(keys, reader, (key) =>
    // A step's own parameters are asked for at the machine and never by the save.
    decodedEntries(
      new Map([[key, written.get(key)]]),
      entries.flatMap((entry) => (entry.key === key ? [{ ...entry, required: false }] : [])),
      stepType,
      place,
      reader,
    )[key],
  );
}

const NOTHING: ReadonlyMap<string, unknown> = new Map();

/** Null for what is there and is no group. */
function groupAt(value: unknown, place: Place, label: DictKey, reader: Reader): ReadonlyMap<string, unknown> | null {
  if (isBlank(value)) return NOTHING;
  const held = groupOf(value);
  if (held !== null) return held;
  reader.problems.add(
    { ...place, labels: [...place.labels, translate(label, reader.lang)] },
    mustBeA("group", reader.lang),
    value,
  );
  return null;
}

function equipmentAt(value: unknown, place: Place, stepType: StepType, reader: Reader): number | null {
  if (isBlank(value)) return null;
  const { lang, lists, problems } = reader;
  const machines = machinesFor(lists, stepType);
  if (machines === null) {
    problems.add(place, translate("betaFlowFileNoEquipment", lang), value);
    return null;
  }
  const name = textAt(value, place, null, reader);
  if (name === null) return null;
  const meant = machinesNamed(machines, name);
  if (meant.length === 1) return meant[0].id;
  const names = quoted(machines.flatMap((machine) => machineName(machine, machines) ?? []));
  problems.add(
    place,
    meant.length > 1
      ? candidatesSaid(
          meant.map((machine) => ({ name: machineName(machine, machines), shown: machineShown(machine, machines) })),
          lang,
        )
      : machines.length === 0
        ? translate("betaFlowFileNoneListed", lang)
        : say("betaFlowFileNotListed", lang, { names }),
    value,
  );
  return null;
}

function materialsAt(
  written: ReadonlyMap<string, unknown>,
  place: Place,
  stepType: StepType,
  reader: Reader,
): ReadBoxes<Choice> {
  const catalogs = catalogsOf(stepType);
  refuseUnknownKeys(written, catalogs, place, reader, stepType);
  return boxesRead(catalogs, reader, (key) => {
    const catalog = catalogs.find((one) => one === key);
    const name = written.get(key);
    if (catalog === undefined || isBlank(name)) return undefined;
    const here = under(place, catalog, translate(catalogLabelFor(stepType, catalog), reader.lang));
    return choiceNamed(name, catalog, offeredHere(stepType, catalog, reader.lists), here, reader);
  });
}

/**
 * The step with every box the file wrote `null` in empty again, whatever a
 * recipe put there. `null` in place of a whole group is every box in it, so the
 * word means one thing wherever it is written: 채우지 않는다.
 */
function withBlanks(step: PickedStep, { held, materials, params }: WrittenStep): PickedStep {
  const kept = <T>(group: string, boxes: Readonly<Record<string, T>>, said: ReadonlyMap<string, unknown>) =>
    held.get(group) === null ? {} : Object.fromEntries(Object.entries(boxes).filter(([key]) => said.get(key) !== null));
  return {
    params: kept("params", step.params, params),
    materials: kept("materials", step.materials, materials),
    equipmentId: held.get("equipment") === null ? null : step.equipmentId,
  };
}

function gatedBy(conditions: readonly Condition[], reader: Reader): string {
  return conditions.length === 0
    ? translate("betaFlowFileRuleOther", reader.lang)
    : say("betaFlowFileGated", reader.lang, { conditions: conditionsSaid(conditions, reader.lang) });
}

/** What the file wrote in a box this step's own answers put away, `pebC` beside a `peb` that is not `"yes"`. */
function refuseGated(
  stepType: StepType,
  written: WrittenStep,
  filled: PickedStep,
  unsure: Unsure,
  place: Place,
  reader: Reader,
): void {
  const { lang, problems } = reader;
  const answers = defaultedParams(stepType, filled.params);
  for (const entry of paramEntriesOf(stepType)) {
    if (isBlank(written.params.get(entry.key)) || offersParam(stepType, entry.key, answers)) continue;
    const conditions = conditionsOf(stepType, { param: entry.key });
    if (conditions.some(({ key }) => unsure(key))) continue;
    problems.add(under(under(place, "params"), entry.key, translate(entry.label, lang)), gatedBy(conditions, reader));
  }
  for (const catalog of catalogsOf(stepType)) {
    if (isBlank(written.materials.get(catalog)) || offersCatalog(stepType, catalog, answers)) continue;
    const conditions = conditionsOf(stepType, { material: catalog });
    if (conditions.some(({ key }) => unsure(key))) continue;
    problems.add(
      under(under(place, "materials"), catalog, translate(catalogLabelFor(stepType, catalog), lang)),
      gatedBy(conditions, reader),
    );
  }
}

/** `slotsUnlikeRecipe`'s rule: a recipe whose figures are not the ones here is not named. */
function withoutFalseRecipe(stepType: StepType, step: PickedStep, place: Place, reader: Reader): PickedStep {
  const slots = slotsUnlikeRecipe(stepType, step, reader.lists);
  if (slots.length === 0) return step;
  const { lang, notices } = reader;
  const named = catalogsOf(stepType).find(
    (catalog) => step.materials[catalog]?.kind === "listed" && catalog === recipeChoiceCatalogOf(stepType),
  );
  if (named === undefined) return step;
  const labels = slots.map((slot) =>
    translate(
      slot.kind === "material"
        ? catalogLabelFor(stepType, slot.catalogKey)
        : (fieldsOf(stepType).find((field) => field.key === slot.key)?.label ?? "betaFlowFileKeyParams"),
      lang,
    ),
  );
  notices.add(
    under(under(place, "materials"), named, translate(catalogLabelFor(stepType, named), lang)),
    say("betaFlowFileRecipeDropped", lang, { slots: labels.join(", ") }),
    undefined,
    slots.map((slot) => (slot.kind === "material" ? `materials.${slot.catalogKey}` : `params.${slot.key}`)),
  );
  return {
    ...step,
    materials: Object.fromEntries(Object.entries(step.materials).filter(([catalog]) => catalog !== named)),
  };
}

/**
 * The step with every figure the list fixes in it, whatever the file wrote
 * there, and a line about each it wrote otherwise. `null` is one of those: it
 * asks for an empty box, and this one cannot be.
 */
function lockedStep(
  { stepType, place, reader }: StepReading,
  { held, params }: WrittenStep,
  stated: PickedStep,
  step: PickedStep,
  locks: ParamLocks,
): PickedStep {
  const { lang, notices } = reader;
  const forced = forcedParams(locks);
  const at = (key: string) => {
    const label = fieldsOf(stepType).find((field) => field.key === key)?.label ?? "betaFlowFileKeyParams";
    return under(under(place, "params"), key, translate(label, lang));
  };
  for (const key of lockedKeys(locks)) {
    const [asked, value] = [stated.params[key], forced[key]];
    const emptied = held.get("params") === null || params.get(key) === null;
    if (value === undefined) {
      if (asked !== undefined) notices.add(at(key), translate("betaFlowFileSlotDecides", lang), asked);
    } else if (emptied) {
      notices.add(at(key), say("betaFlowFileLockedEmpty", lang, { value }));
    } else if (asked !== undefined && asked !== value) {
      notices.add(at(key), say("betaFlowFileLocked", lang, { value }), asked);
    }
  }
  return { ...step, params: { ...step.params, ...forced } };
}

/** The entry of `stages`, and what one stage of it holds. */
function stagesEntryOf(stepType: StepType): { readonly label: DictKey; readonly inside: readonly FlowFileEntry[] } | null {
  const entry = paramEntriesOf(stepType).find((one) => one.key === RECIPE_STAGES_KEY);
  return entry?.shape.kind === "list" && entry.shape.item.kind === "group"
    ? { label: entry.label, inside: entry.shape.item.entries }
    : null;
}

/**
 * A figure in a stage whose box the method or the material does not draw, which
 * is the same fault as a `pebC` with no `peb` and refused in the same words. It
 * used to go in with a line saying so, and an assistant's Ti 5 nm with no
 * `method` made a flow whose screen showed no thickness anywhere.
 *
 * Read off what was written and not off what was understood, so a stage with
 * another fault in it is still told of this one.
 */
function refuseHiddenStageBoxes(
  stepType: StepType,
  written: WrittenStep,
  step: PickedStep,
  unsure: Unsure,
  place: Place,
  reader: Reader,
): void {
  const stages = written.params.get(RECIPE_STAGES_KEY);
  const entry = stagesEntryOf(stepType);
  const variantKey = stageVariantKeyOf(stepType);
  if (!Array.isArray(stages) || entry === null || (variantKey !== null && unsure(variantKey))) return;
  const { lang, lists, problems } = reader;
  const stagesAt = under(under(place, "params"), RECIPE_STAGES_KEY, translate(entry.label, lang));
  stages.forEach((value: unknown, index) => {
    const stage = groupOf(value);
    if (stage === null) return;
    const named = stageMaterialsOf(stepType).flatMap((catalog) => {
      const name = stage.get(catalog);
      const meant = typeof name === "string" ? entriesNamed(lists.offered[catalog], name) : [];
      return meant.length === 1 ? [[catalog, { kind: "listed", optionId: meant[0].id }] as const] : [];
    });
    const drawn = stageBoxesOf(stepType, step.params, Object.fromEntries(named), lists);
    for (const { key, label, shape } of entry.inside) {
      if (shape.kind === "name" || isBlank(stage.get(key)) || drawn.includes(key)) continue;
      const conditions = stageConditionsOf(stepType, key);
      problems.add(
        under(nth(stagesAt, index), key, translate(label, lang)),
        hiddenOnProtectant(stepType, key) ? translate("betaFlowFileProtectantStage", lang) : gatedBy(conditions, reader),
        stage.get(key),
      );
    }
  });
}

/**
 * A material the recipe filled in that this step's box does not offer, a resist
 * made a protectant since the recipe was written.
 *
 * THE ONES A FILE WRITES ARE ASKED AS THEY ARE READ, and these reach the step
 * past that. The flow was made, and its own download was then refused for the
 * name the recipe had put there. Only a new step is asked: one already stored
 * keeps the material it has, in the editor as before.
 */
function refuseUnofferedFills(
  stepType: StepType,
  written: WrittenStep,
  filled: PickedStep,
  step: PickedStep,
  refused: (group: "materials" | "params", key: string) => boolean,
  place: Place,
  reader: Reader,
): void {
  const { lang, lists, problems } = reader;
  const recipeCatalog = recipeChoiceCatalogOf(stepType);
  const recipeId = recipeCatalog === null ? undefined : listedIdOf(filled.materials[recipeCatalog]);
  const recipe = recipeCatalog === null ? undefined : lists.offered[recipeCatalog].find((option) => option.id === recipeId);
  if (recipeCatalog === null || recipe === undefined) return;
  const isFill = (group: "materials" | "params", key: string) => !written[group].has(key) && !refused(group, key);
  const fills = [
    ...catalogsOf(stepType).flatMap((catalog) =>
      isFill("materials", catalog) ? [{ catalog, value: step.materials[catalog], key: catalog as string }] : [],
    ),
    ...(isFill("params", RECIPE_STAGES_KEY)
      ? stageChoicesOf(stepType, step.params).map(({ catalogKey, value }) => ({
          catalog: catalogKey,
          value: value as Choice | undefined,
          key: RECIPE_STAGES_KEY as string,
        }))
      : []),
  ];
  for (const { catalog, value, key } of fills) {
    // One on no list any more is `betaFlowFileRecipeRetired`'s to say.
    const material = lists.offered[catalog].find((option) => option.id === listedIdOf(value));
    const offered = offeredHere(stepType, catalog, lists);
    if (material === undefined || offered.includes(material)) continue;
    const says = say("betaFlowFileRecipeNotForStep", lang, {
      recipe: quoted([labelFor(recipe, lang)]),
      box: translate(catalogLabelFor(stepType, catalog), lang),
      name: quoted([labelFor(material, lang)]),
      key,
    });
    const names = namesSaid(offered, catalog, reader);
    problems.add(
      under(under(place, "materials"), recipeCatalog, translate(catalogLabelFor(stepType, recipeCatalog), lang)),
      names === "" ? says : `${says}. ${say("betaFlowFileNamesHere", lang, { names })}`,
      written.materials.get(recipeCatalog),
    );
  }
}

/** What only the finished step can be wrong about, held to the guard the editor's own save goes through. */
function refuseLeftovers(
  stepType: StepType,
  written: WrittenStep,
  step: PickedStep,
  refused: ReadonlySet<string>,
  place: Place,
  reader: Reader,
): void {
  const { lang, lists, problems } = reader;
  const withdrawn = paramChoicesOf(stepType, step.params).some(({ catalogKey, value }) => {
    const id = listedIdOf(value as Choice | undefined);
    return id !== undefined && !lists.offered[catalogKey].some((option) => option.id === id);
  });
  if (withdrawn) problems.add(under(place, "materials"), translate("betaFlowFileRecipeRetired", lang));

  const labelled = (key: string) => {
    const label = paramEntriesOf(stepType).find((one) => one.key === key)?.label ?? "betaFlowFileKeyParams";
    return under(under(place, "params"), key, translate(label, lang));
  };
  const before = problems.count();
  refuseQuantities(written.params.get(QUANTITIES_KEY), labelled(QUANTITIES_KEY), reader);
  const read = PLANNED_STEP_PARAMS[stepType].safeParse(step.params);
  if (read.success) return;
  for (const { path } of read.error.issues) {
    const key = String(path[0]);
    if (refused.has(key) || (key === QUANTITIES_KEY && problems.count() > before)) continue;
    const index = path.at(1);
    problems.add(
      typeof index === "number" ? nth(labelled(key), index) : labelled(key),
      translate("betaFlowFileRuleOther", lang),
    );
  }
}

const QUANTITIES_KEY = "quantities";

/** The two rules a custom step's figures are under together (step-registry.ts), asked of what was written. */
function refuseQuantities(value: unknown, place: Place, reader: Reader): void {
  if (!Array.isArray(value)) return;
  const { lang, problems } = reader;
  const rows = value.map(groupOf);
  const names = rows.map((row) => {
    const name = row?.get("name");
    return typeof name === "string" ? name.trim().toLowerCase() : "";
  });
  rows.forEach((row, index) => {
    if (names[index] !== "" && names.indexOf(names[index]) < index) {
      problems.add(nth(place, index), translate("betaFlowFileQuantityRepeated", lang), row?.get("name"));
    }
    if (!isBlank(row?.get("prefix")) && isBlank(row?.get("unit"))) {
      problems.add(nth(place, index), translate("betaFlowFilePrefixAlone", lang), row?.get("prefix"));
    }
  });
}

/**
 * A dose that names no layer, in a step of several. It is every pattern layer,
 * the ones the other doses name with the rest, and a file that left the key out
 * for being undecided reads just the same.
 */
function sayOpenDoses(step: PickedStep, place: Place, reader: Reader): void {
  const doses = step.params[DOSES_KEY];
  if (!Array.isArray(doses) || doses.length < 2) return;
  const at = under(under(place, "params"), DOSES_KEY, translate("betaFlowFieldExposures", reader.lang));
  (doses as readonly { readonly layers?: unknown }[]).forEach((dose, index) => {
    if (dose.layers === undefined) reader.notices.add(nth(at, index), translate("betaFlowFileDoseOpen", reader.lang));
  });
}

export const DOSES_KEY = "exposures";

function filledBoxesOf(
  stepType: StepType,
  stated: PickedStep,
  filled: PickedStep,
  settled: PickedStep,
  locks: ParamLocks,
): FilledBoxes {
  const byList = Object.keys(forcedParams(locks));
  const params = paramEntriesOf(stepType);
  const byRecipe = params.filter(
    ({ key }) =>
      !byList.includes(key) &&
      stated.params[key] === undefined &&
      holdsValue(filled.params[key]) &&
      holdsValue(settled.params[key]),
  );
  // A prep step's substrate is the flow's own and in the line over the steps.
  const materials = catalogsOf(stepType).filter(
    (key) => key !== "substrate" && stated.materials[key] === undefined && settled.materials[key] !== undefined,
  );
  return {
    recipe: [
      ...(stated.equipmentId === null && settled.equipmentId !== null ? (["betaFlowFileKeyEquipment"] as const) : []),
      ...materials.map((key) => catalogLabelFor(stepType, key)),
      ...byRecipe.map(({ label }) => label),
    ],
    list: params.flatMap(({ key, label }) => (byList.includes(key) ? [label] : [])),
  };
}
