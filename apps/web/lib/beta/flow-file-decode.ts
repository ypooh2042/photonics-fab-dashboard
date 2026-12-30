import { translate, type Lang } from "@/lib/i18n";
import { MAX_TYPED_CHOICE, listedChoice, typedChoice, type Choice } from "./choice";
import { FACT_SEPARATOR } from "./fact-run";
import { hardMasksForStep, resistsForStep } from "./catalog-details";
import { materialOnList } from "./etch-target-film";
import { placesOf, type FlowFileEntry, type FlowFileShape } from "./flow-file-format";
import { entryNamed, type FlowFileLists } from "./flow-file-names";
import { cut, mustBe, mustBeText, quoted, say, shown, type Remark } from "./flow-file-says";
import { offersTypedChoice, type CatalogKey, type CatalogOption, type StepType } from "./step-registry";
import type { FieldPick } from "./flow-fields";

/**
 * One value of a flow file against the shape its key takes: what it becomes on
 * the step, or a remark about why it cannot.
 *
 * Nothing here stops at the first fault. 오류는 전부 한 번에, because the list is
 * handed to an assistant and one fault a round is a round per fault.
 */

/** Where a value is, once for a person and once for a program. */
export interface Place {
  readonly labels: readonly string[];
  readonly path: string;
}

const PLAIN_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function under(place: Place, key: string, label: string | null = null): Place {
  const step = PLAIN_KEY.test(key) ? `${place.path === "" ? "" : "."}${key}` : `[${JSON.stringify(cut(key))}]`;
  return {
    labels: label === null ? place.labels : [...place.labels, label],
    path: `${place.path}${step}`,
  };
}

export function nth(place: Place, index: number): Place {
  const last = place.labels.at(-1);
  return {
    labels: last === undefined ? [] : [...place.labels.slice(0, -1), `${last} ${index + 1}`],
    path: `${place.path}[${index}]`,
  };
}

/** Problems past this are counted and not kept, so a megabyte of faults is an answer of a readable size. */
const MAX_REMARKS = 200;

export interface Remarks {
  readonly add: (place: Place, says: string, value?: unknown) => void;
  readonly kept: () => readonly Remark[];
  readonly count: () => number;
}

export function remarks(lang: Lang): Remarks {
  const held: Remark[] = [];
  let count = 0;
  return {
    add: (place, says, value) => {
      count += 1;
      if (held.length >= MAX_REMARKS) return;
      held.push({
        where: place.labels.length === 0 ? translate("betaFlowFileWhereFile", lang) : place.labels.join(FACT_SEPARATOR),
        path: place.path === "" ? null : place.path,
        says,
        value: value === undefined ? null : shown(value),
      });
    },
    kept: () => held,
    count: () => count,
  };
}

export interface Reader {
  readonly lang: Lang;
  readonly lists: FlowFileLists;
  readonly problems: Remarks;
  readonly notices: Remarks;
}

/** A JSON group, or null. `Object.entries` and never a lookup, so a file's own `__proto__` is one more key it wrote. */
export function groupOf(value: unknown): ReadonlyMap<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return new Map(Object.entries(value));
}

/** Null is how a file leaves a box blank on purpose, and reads as though the key were not there. */
export function isBlank(value: unknown): boolean {
  return value === undefined || value === null;
}

/** Trimmed text, or null for a blank, a problem or nothing there. */
export function textAt(value: unknown, place: Place, max: number | null, reader: Reader): string | null {
  if (isBlank(value)) return null;
  const { lang, problems } = reader;
  if (typeof value !== "string") {
    problems.add(place, mustBeText(max, lang), value);
    return null;
  }
  const text = value.trim();
  if (text === "") problems.add(place, translate("betaFlowFileBlankText", lang), value);
  else if (max !== null && text.length > max) problems.add(place, say("betaFlowFileTextLong", lang, { max }), value);
  else return text;
  return null;
}

export function refuseUnknownKeys(
  written: ReadonlyMap<string, unknown>,
  allowed: readonly string[],
  place: Place,
  reader: Reader,
  stepType: StepType | null = null,
): void {
  const strangers = [...written].filter(([key]) => !allowed.includes(key));
  if (strangers.length === 0) return;
  const says =
    allowed.length === 0
      ? translate("betaFlowFileUnknownKeyNone", reader.lang)
      : say("betaFlowFileUnknownKey", reader.lang, { keys: quoted(allowed) });
  for (const [key, value] of strangers) {
    const places = stepType === null ? [] : placesOf(stepType, key);
    reader.problems.add(
      under(place, key, JSON.stringify(cut(key))),
      places.length === 0 ? says : say("betaFlowFileMisplacedKey", reader.lang, { places: quoted(places) }),
      value,
    );
  }
}

const LAYER = /^\s*(\d{1,6})\s*\/\s*(\d{1,6})\s*$/;

/** Every name this step's box offers for a catalog, which can be fewer than the catalog holds. */
export function offeredHere(stepType: StepType, catalog: CatalogKey, lists: FlowFileLists): readonly CatalogOption[] {
  const all = lists.offered[catalog];
  if (catalog === "resist" && stepType !== "resist_coating") return resistsForStep(stepType, all);
  return catalog === "film" ? hardMasksForStep(stepType, all) : all;
}

export function namesSaid(options: readonly CatalogOption[], lang: Lang): string {
  return quoted(options.map((option) => (lang === "en" ? (option.labelEn ?? option.label) : option.label)));
}

/** A name off one of the lab's lists, or, where the box takes one, a name of the designer's own. */
export function choiceNamed(
  name: unknown,
  catalog: CatalogKey,
  offered: readonly CatalogOption[],
  place: Place,
  reader: Reader,
): Choice | undefined {
  const { lang, lists, problems, notices } = reader;
  if (typeof name !== "string") {
    problems.add(place, mustBe({ kind: "name", catalog, onList: true }, undefined, lang), name);
    return undefined;
  }
  const text = name.trim();
  if (text === "") {
    problems.add(place, translate("betaFlowFileBlankText", lang), name);
    return undefined;
  }
  const listed = entryNamed(offered, text);
  if (listed !== null) return listedChoice(listed.id);
  const names = namesSaid(offered, lang);
  if (entryNamed(lists.offered[catalog], text) !== null) {
    problems.add(place, say("betaFlowFileNotForStep", lang, { names }), name);
    return undefined;
  }
  if (!offersTypedChoice(catalog)) {
    problems.add(
      place,
      offered.length === 0
        ? translate("betaFlowFileNoneListed", lang)
        : say("betaFlowFileRecipeNotListed", lang, { names }),
      name,
    );
    return undefined;
  }
  if (text.length > MAX_TYPED_CHOICE) {
    problems.add(place, say("betaFlowFileTextLong", lang, { max: MAX_TYPED_CHOICE }), name);
    return undefined;
  }
  notices.add(place, translate("betaFlowFileTypedIn", lang), name);
  return typedChoice(text);
}

/** 식각 대상 막, which keeps the words themselves whether or not a machine lists them. */
function filmNamed(name: unknown, shape: FlowFileShape, place: Place, reader: Reader): Choice | undefined {
  const { lang, lists, problems, notices } = reader;
  const text = typeof name === "string" ? name.trim() : "";
  if (typeof name !== "string") problems.add(place, mustBe(shape, undefined, lang), name);
  else if (text === "") problems.add(place, translate("betaFlowFileBlankText", lang), name);
  else if (text.length > MAX_TYPED_CHOICE) {
    problems.add(place, say("betaFlowFileTextLong", lang, { max: MAX_TYPED_CHOICE }), name);
  } else {
    if (materialOnList(text, lists.targetMaterials) === null) {
      notices.add(place, translate("betaFlowFileTargetOff", lang), name);
    }
    return typedChoice(text);
  }
  return undefined;
}

export function decoded(
  value: unknown,
  shape: FlowFileShape,
  picks: readonly FieldPick[] | undefined,
  stepType: StepType,
  place: Place,
  reader: Reader,
): unknown {
  const { lang, problems } = reader;
  const refuse = (says: string = mustBe(shape, picks, lang)): undefined => {
    problems.add(place, says, value);
    return undefined;
  };
  switch (shape.kind) {
    case "name":
      return shape.onList
        ? choiceNamed(value, shape.catalog, offeredHere(stepType, shape.catalog, reader.lists), place, reader)
        : filmNamed(value, shape, place, reader);
    case "flag":
      return typeof value === "boolean" ? value : refuse();
    case "pick": {
      // NFKC for the one pick that is a letter with two code points, µ.
      const wanted = typeof value === "string" ? value.normalize("NFKC") : null;
      return shape.values.find((one) => one.normalize("NFKC") === wanted) ?? refuse();
    }
    case "figure":
      return shape.schema.safeParse(value).success ? value : refuse();
    case "text": {
      if (typeof value !== "string") return refuse();
      if (value.trim() === "") return refuse(translate("betaFlowFileBlankText", lang));
      const read = shape.schema.safeParse(value);
      return read.success ? read.data : refuse(say("betaFlowFileTextLong", lang, { max: shape.max ?? 0 }));
    }
    case "layer": {
      const pair = typeof value === "string" ? LAYER.exec(value) : null;
      const layer = pair === null ? null : { layer: Number(pair[1]), datatype: Number(pair[2]) };
      return layer !== null && shape.schema.safeParse(layer).success ? layer : refuse();
    }
    case "list": {
      if (!Array.isArray(value)) return refuse();
      if (value.length < shape.min) return refuse(translate("betaFlowFileListShort", lang));
      if (value.length > shape.max) return refuse(say("betaFlowFileListLong", lang, { max: shape.max }));
      return value.flatMap((item: unknown, index) => {
        const read = decoded(item, shape.item, picks, stepType, nth(place, index), reader);
        return read === undefined ? [] : [read];
      });
    }
    case "group": {
      const written = groupOf(value);
      if (written === null) return refuse();
      const held = decodedEntries(written, shape.entries, stepType, place, reader);
      return Object.keys(held).length === 0 && !shape.entries.some((entry) => entry.required) ? undefined : held;
    }
  }
}

/** A group's own keys, read. What is missing and has to be there is a problem, and so is a key the group has no place for. */
export function decodedEntries(
  written: ReadonlyMap<string, unknown>,
  entries: readonly FlowFileEntry[],
  stepType: StepType,
  place: Place,
  reader: Reader,
): Readonly<Record<string, unknown>> {
  refuseUnknownKeys(
    written,
    entries.map((entry) => entry.key),
    place,
    reader,
    stepType,
  );
  return Object.fromEntries(
    entries.flatMap((entry) => {
      const value = written.get(entry.key);
      const here = under(place, entry.key, translate(entry.label, reader.lang));
      if (isBlank(value)) {
        if (entry.required) reader.problems.add(here, translate("betaFlowFileMissing", reader.lang));
        return [];
      }
      const read = decoded(value, entry.shape, entry.picks, stepType, here, reader);
      return read === undefined ? [] : [[entry.key, read]];
    }),
  );
}
