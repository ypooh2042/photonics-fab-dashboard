import { translate, type Lang } from "@/lib/i18n";
import { MAX_TYPED_CHOICE, listedChoice, typedChoice, type Choice } from "./choice";
import { FACT_SEPARATOR } from "./fact-run";
import { hardMasksForStep, resistsForStep } from "./catalog-details";
import { materialOnList } from "./etch-target-film";
import { placesOf, type FlowFileEntry, type FlowFileShape } from "./flow-file-format";
import { layerKey, layerPickRows, pickedLayers, type LayerId } from "./exposure-layer-pick";
import { UnreadNumber } from "./flow-file-json";
import { entriesNamed, writtenName, type FlowFileLists } from "./flow-file-names";
import { candidatesSaid, cut, mustBe, mustBeText, quoted, say, shown, type Remark } from "./flow-file-says";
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
export const MAX_REMARKS = 200;

export interface Remarks {
  readonly add: (place: Place, says: string, value?: unknown, about?: readonly string[]) => void;
  readonly kept: () => readonly Remark[];
  readonly count: () => number;
}

/** `max` is Infinity for what may never be left out. */
export function remarks(lang: Lang, max: number): Remarks {
  const held: Remark[] = [];
  let count = 0;
  return {
    add: (place, says, value, about) => {
      count += 1;
      if (held.length >= max) return;
      held.push({
        where: place.labels.length === 0 ? translate("betaFlowFileWhereFile", lang) : place.labels.join(FACT_SEPARATOR),
        path: place.path === "" ? null : place.path,
        says,
        value: value === undefined ? null : shown(value),
        ...(about === undefined ? {} : { about }),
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
  /** What goes in as something other than the file wrote, or that the flow cannot be booked with. All of them are said. */
  readonly notices: Remarks;
  /** A name that goes in as the designer's own words and may not have been meant so. Said up to a number, and past it how many more. */
  readonly asides: Remarks;
}

/** A JSON group, or null. `Object.entries` and never a lookup, so a file's own `__proto__` is one more key it wrote. */
export function groupOf(value: unknown): ReadonlyMap<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || value instanceof UnreadNumber) return null;
  return new Map(Object.entries(value));
}

/** Null is how a file leaves a box blank on purpose, and reads as though the key were not there. */
export function isBlank(value: unknown): boolean {
  return value === undefined || value === null;
}

/** Half of a two-part letter, which JSON lets a file write and a database turns into another letter. */
const HALF_LETTER = /\p{Cs}/u;

/** What is wrong with a text whatever box it is for, or null. */
function textFault(text: string, max: number | null, lang: Lang): string | null {
  if (text.trim() === "") return translate("betaFlowFileBlankText", lang);
  if (HALF_LETTER.test(text)) return translate("betaFlowFileHalfLetter", lang);
  return max !== null && text.trim().length > max ? say("betaFlowFileTextLong", lang, { max }) : null;
}

/** Trimmed text, or null for a blank, a problem or nothing there. */
export function textAt(value: unknown, place: Place, max: number | null, reader: Reader): string | null {
  if (isBlank(value)) return null;
  const { lang, problems } = reader;
  if (typeof value !== "string") {
    problems.add(place, mustBeText(max, lang), value);
    return null;
  }
  const fault = textFault(value, max, lang);
  if (fault === null) return value.trim();
  problems.add(place, fault, value);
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

/** The names a box takes, each one that means its entry alone. */
export function namesSaid(options: readonly CatalogOption[], catalog: CatalogKey, reader: Reader): string {
  return quoted(options.flatMap((option) => writtenName(option, reader.lists.offered[catalog], reader.lang) ?? []));
}

/** The key that says a name is the designer's own words, on a list or not: `{"typed": "…"}`. Plain, a name on the list is the list's entry. */
export const TYPED_KEY = "typed";

/** The words of a `{"typed": …}`, null for one that is wrong, or undefined for a value that is not one. */
function typedText(name: unknown, place: Place, reader: Reader): string | null | undefined {
  const held = groupOf(name);
  if (held === null || !held.has(TYPED_KEY)) return undefined;
  refuseUnknownKeys(held, [TYPED_KEY], place, reader);
  const here = under(place, TYPED_KEY);
  if (isBlank(held.get(TYPED_KEY))) reader.problems.add(here, translate("betaFlowFileMissing", reader.lang));
  return textAt(held.get(TYPED_KEY), here, MAX_TYPED_CHOICE, reader);
}

/**
 * A name off one of the lab's lists, or, where the box takes one, a name of the
 * designer's own.
 *
 * Looked up on the whole list and not only on what this step's box offers. A
 * name that is one entry's Korean and another's English is two entries even
 * where the step would offer one of them, and the designer may have meant the
 * other.
 */
export function choiceNamed(
  name: unknown,
  catalog: CatalogKey,
  offered: readonly CatalogOption[],
  place: Place,
  reader: Reader,
): Choice | undefined {
  const { lang, lists, problems, asides } = reader;
  const all = lists.offered[catalog];
  const typed = typedText(name, place, reader);
  if (typed === null) return undefined;
  if (typed !== undefined) {
    if (!offersTypedChoice(catalog)) {
      problems.add(place, say("betaFlowFileTypedNotHere", lang, { names: namesSaid(offered, catalog, reader) }), typed);
      return undefined;
    }
    // On no list it is what the file says it is. Only a name a list has too may have been meant as that one.
    if (entriesNamed(all, typed).length > 0) asides.add(place, translate("betaFlowFileTypedListed", lang), typed);
    return typedChoice(typed);
  }
  if (typeof name !== "string") {
    problems.add(place, mustBe({ kind: "name", catalog, onList: true }, undefined, lang), name);
    return undefined;
  }
  const text = textAt(name, place, null, reader);
  if (text === null) return undefined;
  const meant = entriesNamed(all, text);
  if (meant.length > 1) {
    problems.add(
      place,
      candidatesSaid(
        meant.map((option) => {
          const mine = writtenName(option, all, lang);
          return { name: mine, shown: option.label, also: mine === option.label ? option.labelEn : option.label };
        }),
        lang,
      ),
      name,
    );
    return undefined;
  }
  if (meant.length === 1) {
    if (offered.some((option) => option.id === meant[0].id)) return listedChoice(meant[0].id);
    problems.add(place, say("betaFlowFileNotForStep", lang, { names: namesSaid(offered, catalog, reader) }), name);
    return undefined;
  }
  if (!offersTypedChoice(catalog)) {
    problems.add(
      place,
      offered.length === 0
        ? translate("betaFlowFileNoneListed", lang)
        : say("betaFlowFileRecipeNotListed", lang, { names: namesSaid(offered, catalog, reader) }),
      name,
    );
    return undefined;
  }
  if (textAt(name, place, MAX_TYPED_CHOICE, reader) === null) return undefined;
  asides.add(place, translate("betaFlowFileTypedIn", lang), name);
  return typedChoice(text);
}

/** 식각 대상 막, which keeps the words themselves whether or not a machine lists them, so `{"typed": …}` says nothing more here. */
function filmNamed(name: unknown, shape: FlowFileShape, place: Place, reader: Reader): Choice | undefined {
  const { lang, lists, problems, asides } = reader;
  const typed = typedText(name, place, reader);
  if (typed === undefined && typeof name !== "string") problems.add(place, mustBe(shape, undefined, lang), name);
  const text = typed === undefined && typeof name === "string" ? textAt(name, place, MAX_TYPED_CHOICE, reader) : typed;
  if (text === null || text === undefined) return undefined;
  if (materialOnList(text, lists.targetMaterials) === null) {
    asides.add(place, translate("betaFlowFileTargetOff", lang), text);
  }
  return typedChoice(text);
}

/**
 * The layers of one exposure, held to the editor's own list
 * (exposure-layer-pick.ts): one tick a layer, and the field blocks locked.
 * Read off the list with no layout under it, since the file is not yet on one.
 */
function refuseLayers(layers: readonly (LayerId | undefined)[], place: Place, reader: Reader): void {
  const chosen = layers.filter((layer) => layer !== undefined);
  const offered = new Set(pickedLayers(layerPickRows([], chosen), new Set(chosen.map(layerKey))).map(layerKey));
  const keys = layers.map((layer) => (layer === undefined ? null : layerKey(layer)));
  keys.forEach((key, index) => {
    if (key === null) return;
    if (!offered.has(key)) {
      reader.problems.add(nth(place, index), translate("betaFlowFileLayerLocked", reader.lang), key);
    } else if (keys.indexOf(key) < index) {
      reader.problems.add(nth(place, index), translate("betaFlowFileLayerRepeated", reader.lang), key);
    }
  });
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
      if (value instanceof UnreadNumber) return refuse(translate("betaFlowFileNumberUnread", lang));
      return shape.schema.safeParse(value).success ? value : refuse();
    case "text": {
      if (typeof value !== "string") return refuse();
      const fault = textFault(value, shape.max, lang);
      if (fault !== null) return refuse(fault);
      const read = shape.schema.safeParse(value);
      return read.success ? read.data : refuse();
    }
    case "layer": {
      const pair = typeof value === "string" ? LAYER.exec(value) : null;
      const layer = pair === null ? null : { layer: Number(pair[1]), datatype: Number(pair[2]) };
      return layer !== null && shape.schema.safeParse(layer).success ? layer : refuse();
    }
    case "list": {
      if (!Array.isArray(value)) return refuse();
      if (value.length < shape.min) {
        return refuse(translate(shape.item.kind === "layer" ? "betaFlowFileLayersShort" : "betaFlowFileListShort", lang));
      }
      if (value.length > shape.max) return refuse(say("betaFlowFileListLong", lang, { max: shape.max }));
      const items = value.map((item: unknown, index) =>
        decoded(item, shape.item, picks, stepType, nth(place, index), reader),
      );
      if (shape.item.kind === "layer") refuseLayers(items as readonly (LayerId | undefined)[], place, reader);
      return items.filter((item) => item !== undefined);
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
