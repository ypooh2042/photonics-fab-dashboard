import { translate, type DictKey } from "@/lib/i18n";
import { fixedThicknessForStep, listedSubstrateForStep } from "./catalog-details";
import { listedIdOf, type Choice } from "./choice";
import { isCommissionable, type EbeamMode } from "./commissions";
import { defaultedParams, fieldsOf, offersCatalog, offersParam, stageFieldsOf } from "./flow-fields";
import {
  choiceNamed,
  decodedEntries,
  groupOf,
  isBlank,
  nth,
  offeredHere,
  refuseUnknownKeys,
  textAt,
  under,
  type Place,
  type Reader,
} from "./flow-file-decode";
import { filledStep, settledStep, slotsUnlikeRecipe } from "./flow-file-fill";
import { MAX_STEP_NOTE, paramEntriesOf } from "./flow-file-format";
import { machineName, machinesFor, machinesNamed, type FlowFileLists } from "./flow-file-names";
import { gateSaid, mustBeA, quoted, say } from "./flow-file-says";
import type { PickedStep } from "./material-pick";
import { forcedParams, lockedKeys, stepLocks } from "./step-locks";
import {
  PLANNED_STEP_PARAMS,
  RECIPE_STAGES_KEY,
  catalogLabelFor,
  catalogsOf,
  paramChoicesOf,
  quantityProblemOf,
  recipeChoiceCatalogOf,
  stageMaterialsOf,
  stageVariantOf,
  type CatalogKey,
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

export function stepRead(reading: StepReading): PlacedStep | null {
  const { stepType, held, place, substrate, reader } = reading;
  const { lang, lists, problems } = reader;
  const before = problems.count();
  const notePlace = under(place, "note", translate("betaFlowFileKeyNote", lang));
  const note = textAt(held.get("note") === "" ? null : held.get("note"), notePlace, MAX_STEP_NOTE, reader);
  const machinePlace = under(place, "equipment", translate("betaFlowFileKeyEquipment", lang));
  const equipmentId = equipmentAt(held.get("equipment"), machinePlace, stepType, reader);
  const materials = groupAt(held.get("materials"), under(place, "materials", null), "betaFlowFileKeyMaterials", reader);
  const params = groupAt(held.get("params"), under(place, "params", null), "betaFlowFileKeyParams", reader);
  const stated: PickedStep = {
    params: decodedEntries(
      params,
      // A step's own parameters are asked for at the machine and never by the save.
      paramEntriesOf(stepType).map((entry) => ({ ...entry, required: false })),
      stepType,
      under(place, "params"),
      reader,
    ),
    materials: materialsAt(materials, under(place, "materials"), stepType, reader),
    equipmentId,
  };
  // What follows reads one value against another, and one that was refused is neither there nor missing.
  if (problems.count() > before) return null;

  const filled = withBlanks(filledStep(stepType, stated, lists, substrate), { held, materials, params });
  refuseGated(stepType, stated, filled, place, reader);
  const settled = lockedStep(reading, stated, withoutFalseRecipe(stepType, settledStep(stepType, filled), place, reader));
  sayHiddenStageBoxes(stepType, stated, settled, place, reader);
  refuseLeftovers(stepType, settled, place, reader);
  return problems.count() > before ? null : { planned: { stepType, note, ...settled }, place };
}

const NOTHING: ReadonlyMap<string, unknown> = new Map();

function groupAt(value: unknown, place: Place, label: DictKey, reader: Reader): ReadonlyMap<string, unknown> {
  if (isBlank(value)) return NOTHING;
  const held = groupOf(value);
  if (held !== null) return held;
  reader.problems.add(
    { ...place, labels: [...place.labels, translate(label, reader.lang)] },
    mustBeA("group", reader.lang),
    value,
  );
  return NOTHING;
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
  const names = quoted((meant.length === 0 ? machines : meant).map((machine) => machineName(machine, machines)));
  problems.add(
    place,
    meant.length > 1
      ? say("betaFlowFileSharedEquipment", lang, { names })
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
): Readonly<Record<string, Choice>> {
  const catalogs = catalogsOf(stepType);
  refuseUnknownKeys(written, catalogs, place, reader, stepType);
  return Object.fromEntries(
    catalogs.flatMap((catalog) => {
      const name = written.get(catalog);
      if (isBlank(name)) return [];
      const here = under(place, catalog, translate(catalogLabelFor(stepType, catalog), reader.lang));
      const choice = choiceNamed(name, catalog, offeredHere(stepType, catalog, reader.lists), here, reader);
      return choice === undefined ? [] : [[catalog, choice]];
    }),
  );
}

/** The step with every box the file wrote `null` in empty again, whatever a recipe put there. */
function withBlanks(
  step: PickedStep,
  written: {
    readonly held: ReadonlyMap<string, unknown>;
    readonly materials: ReadonlyMap<string, unknown>;
    readonly params: ReadonlyMap<string, unknown>;
  },
): PickedStep {
  const kept = <T>(held: Readonly<Record<string, T>>, said: ReadonlyMap<string, unknown>): Record<string, T> =>
    Object.fromEntries(Object.entries(held).filter(([key]) => said.get(key) !== null));
  return {
    params: kept(step.params, written.params),
    materials: kept(step.materials, written.materials),
    equipmentId: written.held.get("equipment") === null ? null : step.equipmentId,
  };
}

/** What the file wrote in a box this step's own answers put away, `pebC` beside a `peb` that is not `"yes"`. */
function refuseGated(stepType: StepType, stated: PickedStep, filled: PickedStep, place: Place, reader: Reader): void {
  const { lang, problems } = reader;
  const answers = defaultedParams(stepType, filled.params);
  for (const entry of paramEntriesOf(stepType)) {
    if (stated.params[entry.key] === undefined || offersParam(stepType, entry.key, answers)) continue;
    problems.add(
      under(under(place, "params"), entry.key, translate(entry.label, lang)),
      gateSaid(stepType, { param: entry.key }, lang) ?? translate("betaFlowFileRuleOther", lang),
    );
  }
  for (const catalog of catalogsOf(stepType)) {
    if (stated.materials[catalog] === undefined || offersCatalog(stepType, catalog, answers)) continue;
    problems.add(
      under(under(place, "materials"), catalog, translate(catalogLabelFor(stepType, catalog), lang)),
      gateSaid(stepType, { material: catalog }, lang) ?? translate("betaFlowFileRuleOther", lang),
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
  );
  return {
    ...step,
    materials: Object.fromEntries(Object.entries(step.materials).filter(([catalog]) => catalog !== named)),
  };
}

/** A box the film, the substrate or a slot decides (step-locks.ts). */
function lockedStep(reading: StepReading, stated: PickedStep, step: PickedStep): PickedStep {
  const { stepType, place, mode, reader } = reading;
  const { lang, lists, notices } = reader;
  const locks = stepLocks({
    stepType,
    commissionedChip: mode !== null && isCommissionable(mode),
    fixedChipSizeMm: null,
    fixedThicknessNm: fixedThicknessForStep(stepType, lists.offered.film, listedIdOf(step.materials.film)),
    listedSubstrateUm: listedSubstrateForStep(
      stepType,
      step.materials.substrate,
      new Map(lists.offered.substrate.map((option) => [option.id as number, option.details])),
    ),
    slotBeamCurrentNa: null,
  });
  const forced = forcedParams(locks);
  const written = lockedKeys(locks).filter((key) => stated.params[key] !== undefined && stated.params[key] !== forced[key]);
  for (const key of written) {
    const label = fieldsOf(stepType).find((field) => field.key === key)?.label ?? "betaFlowFileKeyParams";
    notices.add(
      under(under(place, "params"), key, translate(label, lang)),
      forced[key] === undefined
        ? translate("betaFlowFileSlotDecides", lang)
        : say("betaFlowFileLocked", lang, { value: forced[key] }),
      stated.params[key],
    );
  }
  return {
    ...step,
    params: {
      ...step.params,
      ...Object.fromEntries(written.flatMap((key) => (forced[key] === undefined ? [] : [[key, forced[key]]]))),
    },
  };
}

export function detailsOf(choice: unknown, catalog: CatalogKey, lists: FlowFileLists) {
  const id = listedIdOf(choice as Choice | undefined);
  return lists.offered[catalog].find((option) => option.id === id)?.details ?? {};
}

/** A figure in a stage whose box the method or the material does not draw. The editor keeps such a figure too, when the method is changed over it. */
function sayHiddenStageBoxes(
  stepType: StepType,
  stated: PickedStep,
  step: PickedStep,
  place: Place,
  reader: Reader,
): void {
  const stages = stated.params[RECIPE_STAGES_KEY];
  if (!Array.isArray(stages)) return;
  const { lang, lists, notices } = reader;
  const catalogs = stageMaterialsOf(stepType);
  const stagesEntry = paramEntriesOf(stepType).find((entry) => entry.key === RECIPE_STAGES_KEY);
  const stage = stagesEntry?.shape.kind === "list" ? stagesEntry.shape.item : null;
  const inside = stage?.kind === "group" ? stage.entries : [];
  const stagesAt = under(
    under(place, "params"),
    RECIPE_STAGES_KEY,
    translate(stagesEntry?.label ?? "betaFlowFileKeyParams", lang),
  );
  (stages as readonly Readonly<Record<string, unknown>>[]).forEach((stage, index) => {
    const drawn = stageFieldsOf(
      stepType,
      stageVariantOf(stepType, step.params),
      Object.fromEntries(catalogs.map((catalog) => [catalog, detailsOf(stage[catalog], catalog, lists)])),
    ).map((field) => field.key);
    for (const entry of inside) {
      if (entry.shape.kind === "name" || stage[entry.key] === undefined || drawn.includes(entry.key)) continue;
      notices.add(
        under(nth(stagesAt, index), entry.key, translate(entry.label, lang)),
        translate("betaFlowFileHidden", lang),
        stage[entry.key],
      );
    }
  });
}

/** What only the finished step can be wrong about, held to the guard the editor's own save goes through. */
function refuseLeftovers(stepType: StepType, step: PickedStep, place: Place, reader: Reader): void {
  const { lang, lists, problems } = reader;
  const withdrawn = paramChoicesOf(stepType, step.params).some(({ catalogKey, value }) => {
    const id = listedIdOf(value as Choice | undefined);
    return id !== undefined && !lists.offered[catalogKey].some((option) => option.id === id);
  });
  if (withdrawn) problems.add(under(place, "materials"), translate("betaFlowFileRecipeRetired", lang));

  const read = PLANNED_STEP_PARAMS[stepType].safeParse(step.params);
  if (read.success) return;
  for (const issue of read.error.issues) {
    const [key] = issue.path;
    const entry = paramEntriesOf(stepType).find((one) => one.key === key);
    const at = under(under(place, "params"), String(key), translate(entry?.label ?? "betaFlowFileKeyParams", lang));
    const index = issue.path.at(1);
    problems.add(
      typeof index === "number" ? nth(at, index) : at,
      translate(key === "quantities" ? quantityFault(step.params.quantities, index) : "betaFlowFileRuleOther", lang),
    );
  }
}

function quantityFault(quantities: unknown, index: PropertyKey | undefined): DictKey {
  if (index !== undefined) return "betaFlowFilePrefixAlone";
  return Array.isArray(quantities) && quantityProblemOf(quantities as readonly { name?: string }[]) === "repeated"
    ? "betaFlowFileQuantityRepeated"
    : "betaFlowFileRuleOther";
}

