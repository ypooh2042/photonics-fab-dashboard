import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { MAX_FLOW_STEPS } from "./booking-fix";
import { MAX_TAGS, MAX_TAG_LENGTH, settleTags } from "./chip-tags";
import { listedIdOf, type Choice } from "./choice";
import {
  COMMISSION_BODY,
  EBEAM_MODES,
  EBEAM_MODE_RULES,
  isCommissionable,
  type EbeamMode,
} from "./commissions";
import { developersFor } from "./developer-pairing";
import { withUnit } from "./fact-run";
import {
  MAX_REMARKS,
  choiceNamed,
  groupOf,
  isBlank,
  nth,
  refuseUnknownKeys,
  remarks,
  textAt,
  under,
  type Place,
  type Reader,
} from "./flow-file-decode";
import {
  COMMISSION_STEP,
  FLOW_FILE_FORMAT,
  FLOW_FILE_VERSION,
  MAX_FLOW_FILE_BYTES,
  MAX_FLOW_NAME,
  STEP_KEYS,
  TOP_KEYS,
} from "./flow-file-format";
import { readJsonText, type JsonFault } from "./flow-file-json";
import { foldName, type FlowFileLists } from "./flow-file-names";
import { flowFileBytes, mustBeA, pickList, quoted, say, type Remark } from "./flow-file-says";
import { detailsOf } from "./flow-file-fill";
import { stepRead, type PlacedStep, type PlannedStep } from "./flow-file-step";
import { STEP_REGISTRY, STEP_TYPES, catalogLabelFor, isProtectant, paramChoicesOf } from "./step-registry";

/**
 * A flow file's text against the lists as they are now: the flow it makes, or
 * every reason it cannot.
 *
 * Pure, and the lists are handed in, because it runs twice. The dialog asks what
 * would be made, and 만들기 runs it again on the same text inside the write: what
 * the browser was shown is not evidence of anything by then.
 *
 * WHAT IS REFUSED AND WHAT IS ONLY SAID. A key the format has no place for is
 * refused: 도즈 written under a name one letter off would otherwise vanish, and a
 * missing dose is what the designer finds at the machine. A name that means two
 * things is refused with both of them, because picking one is this module
 * guessing. A value that goes in differently from how it was written goes in
 * with a line saying so, and every such line is handed back however many there
 * are: 파일에 적힌 것과 다르게 들어가는 것이 있으면, 만들기 전에 반드시 보입니다.
 */
export interface PlannedBlock {
  readonly commission: boolean;
  readonly steps: readonly PlannedStep[];
}

export interface FlowFilePlan {
  readonly name: string;
  readonly ebeamMode: EbeamMode;
  readonly substrate: Choice;
  readonly tags: readonly string[];
  /** The layout of this designer's the file names, or null. A suggestion: the dialog is where one is chosen. */
  readonly layoutId: number | null;
  readonly blocks: readonly PlannedBlock[];
}

export interface ReadFlowFile {
  readonly ok: true;
  readonly plan: FlowFilePlan;
  /** What goes in otherwise than it was written first and whole, then the names no list has. */
  readonly notices: readonly Remark[];
  /** How many more of those names there are than `notices` holds. */
  readonly more: number;
}

export type FlowFileCheck =
  | ReadFlowFile
  | {
      readonly ok: false;
      readonly problems: readonly Remark[];
      /** How many more there are than `problems` holds. */
      readonly more: number;
    };

const FAULTS: Readonly<Record<JsonFault, DictKey>> = {
  empty: "betaFlowFileJsonEmpty",
  notJson: "betaFlowFileJsonNotJson",
  cutOff: "betaFlowFileJsonCutOff",
  trailingComma: "betaFlowFileJsonTrailingComma",
  missingComma: "betaFlowFileJsonMissingComma",
  missingColon: "betaFlowFileJsonMissingColon",
  comment: "betaFlowFileJsonComment",
  wrongQuote: "betaFlowFileJsonWrongQuote",
  badText: "betaFlowFileJsonBadText",
  badNumber: "betaFlowFileJsonBadNumber",
  afterEnd: "betaFlowFileJsonAfterEnd",
  tooDeep: "betaFlowFileJsonTooDeep",
  severalFiles: "betaFlowFileJsonSeveralFiles",
  unexpected: "betaFlowFileJsonUnexpected",
};

const FILE: Place = { labels: [], path: "" };

function lone(where: string, says: string): FlowFileCheck {
  return { ok: false, problems: [{ where, path: null, says, value: null }], more: 0 };
}

export function checkFlowFile(text: string, lists: FlowFileLists, lang: Lang): FlowFileCheck {
  if (flowFileBytes(text) > MAX_FLOW_FILE_BYTES) {
    return lone(
      translate("betaFlowFileWhereFile", lang),
      say("betaFlowFileTooBig", lang, { max: withUnit(String(MAX_FLOW_FILE_BYTES / 1_000_000), "MB") }),
    );
  }
  const json = readJsonText(text);
  if (!json.ok) return lone(say("betaFlowFileWhereLine", lang, { line: json.line }), translate(FAULTS[json.fault], lang));

  const reader: Reader = {
    lang,
    lists,
    problems: remarks(lang, MAX_REMARKS),
    notices: remarks(lang, Infinity),
    asides: remarks(lang, MAX_REMARKS),
  };
  for (const { key, line } of json.repeated) {
    reader.problems.add(
      { labels: [say("betaFlowFileWhereLine", lang, { line })], path: "" },
      say("betaFlowFileRepeatedKey", lang, { key: key.slice(0, 80) }),
    );
  }
  const plan = planOf(json.value, reader);
  const problems = reader.problems.kept();
  if (plan === null || problems.length > 0) {
    return { ok: false, problems, more: reader.problems.count() - problems.length + json.moreRepeated };
  }
  const asides = reader.asides.kept();
  return {
    ok: true,
    plan,
    notices: [...reader.notices.kept(), ...asides],
    more: reader.asides.count() - asides.length,
  };
}

function planOf(value: unknown, reader: Reader): FlowFilePlan | null {
  const { lang, lists, problems } = reader;
  const file = groupOf(value);
  if (file === null) {
    problems.add(FILE, mustBeA("group", lang), value);
    return null;
  }
  const at = (key: (typeof TOP_KEYS)[number], label: DictKey): Place => under(FILE, key, translate(label, lang));

  // Said alone, because the rest of another format's file would be a page of faults about nothing.
  if (file.get("format") !== FLOW_FILE_FORMAT) {
    problems.add(at("format", "betaFlowFileKeyFormat"), translate("betaFlowFileFormatWrong", lang), file.get("format"));
    return null;
  }
  if (file.get("version") !== FLOW_FILE_VERSION) {
    problems.add(
      at("version", "betaFlowFileKeyVersion"),
      say("betaFlowFileVersionWrong", lang, { version: FLOW_FILE_VERSION }),
      file.get("version"),
    );
    return null;
  }
  refuseUnknownKeys(file, TOP_KEYS, FILE, reader);

  const name = textAt(file.get("name"), at("name", "betaFlowFileKeyName"), MAX_FLOW_NAME, reader);
  if (isBlank(file.get("name"))) problems.add(at("name", "betaFlowFileKeyName"), translate("betaFlowFileMissing", lang));
  const ebeamMode = ebeamAt(file.get("ebeam"), at("ebeam", "betaFlowFileKeyEbeam"), reader);
  const substrateAt = at("substrate", "betaFlowFileKeySubstrate");
  const written = file.get("substrate");
  if (isBlank(written)) problems.add(substrateAt, translate("betaFlowFileMissing", lang));
  const substrate = isBlank(written)
    ? undefined
    : choiceNamed(written, "substrate", lists.offered.substrate, substrateAt, reader);
  const layoutId = layoutAt(file.get("layout"), at("layout", "betaFlowFileKeyLayout"), reader);
  const tags = tagsAt(file.get("tags"), at("tags", "betaFlowFileKeyTags"), reader);
  const blocks = blocksAt(file.get("steps"), at("steps", "betaFlowFileKeySteps"), ebeamMode, substrate ?? null, reader);

  if (name === null || ebeamMode === null || substrate === undefined || tags === null || blocks === null) return null;
  sayUnpairedDevelopers(blocks, reader);
  return {
    name,
    ebeamMode,
    substrate,
    tags,
    layoutId,
    blocks: blocks.map(({ commission, steps }) => ({ commission, steps: steps.map((step) => step.planned) })),
  };
}

function ebeamAt(value: unknown, place: Place, reader: Reader): EbeamMode | null {
  const { lang, problems } = reader;
  const mode = EBEAM_MODES.find((one) => one === value);
  if (mode !== undefined) return mode;
  if (isBlank(value)) problems.add(place, translate("betaFlowFileMissing", lang));
  else {
    const picks = EBEAM_MODES.map((one) => ({ value: one, label: EBEAM_MODE_RULES[one].labelKey }));
    problems.add(place, say("betaFlowFileMustPick", lang, { values: pickList(EBEAM_MODES, picks, lang) }), value);
  }
  return null;
}

/** Never a problem past its being text: a file is handed between people, and its layout stays with the one who drew it. */
function layoutAt(value: unknown, place: Place, reader: Reader): number | null {
  const { lang, lists, notices } = reader;
  const name = textAt(value, place, null, reader);
  if (name === null) return null;
  const mine = lists.layouts.filter((layout) => foldName(layout.name) === foldName(name));
  const [only] = mine;
  if (mine.length === 1 && only.analysis === "ready") return only.id;
  const says =
    mine.length === 0 ? "betaFlowFileLayoutNone" : mine.length > 1 ? "betaFlowFileLayoutMany" : "betaFlowFileLayoutBusy";
  notices.add(place, translate(says, lang), value);
  return null;
}

function tagsAt(value: unknown, place: Place, reader: Reader): readonly string[] | null {
  if (isBlank(value)) return [];
  const { lang, lists, problems } = reader;
  const longest = { max: MAX_TAGS, letters: MAX_TAG_LENGTH };
  if (!Array.isArray(value)) {
    problems.add(place, mustBeA("list", lang), value);
    return null;
  }
  // Counted before they are read: a list of a hundred thousand is one problem.
  if (value.length > MAX_TAGS) {
    problems.add(place, say("betaFlowFileTagsLong", lang, longest), value);
    return null;
  }
  const typed = value.map((tag: unknown, index) => textAt(tag ?? "", nth(place, index), MAX_TAG_LENGTH, reader));
  const settled = settleTags(
    typed.flatMap((tag) => (tag === null ? [] : [tag])),
    lists.tags,
  );
  if (!settled.ok) problems.add(place, say("betaFlowFileTagsLong", lang, longest), value);
  return settled.ok ? settled.tags : null;
}

interface PlacedBlock {
  readonly commission: boolean;
  readonly steps: readonly PlacedStep[];
}

/** How many steps one entry of `steps` is, which for a commission is three even while it holds fewer. */
function sizeOf(entry: unknown): number {
  const held = groupOf(entry);
  if (held?.get("type") !== COMMISSION_STEP) return 1;
  const inside = held.get("steps");
  return Math.max(COMMISSION_BODY.length, Array.isArray(inside) ? inside.length : 0);
}

function blocksAt(
  value: unknown,
  place: Place,
  mode: EbeamMode | null,
  substrate: Choice | null,
  reader: Reader,
): readonly PlacedBlock[] | null {
  const { lang, problems } = reader;
  if (isBlank(value)) {
    problems.add(place, translate("betaFlowFileMissing", lang));
    return null;
  }
  if (!Array.isArray(value)) {
    problems.add(place, mustBeA("list", lang), value);
    return null;
  }
  const entries: readonly unknown[] = value;
  const sizes = entries.map(sizeOf);
  const count = sizes.reduce((sum, size) => sum + size, 0);
  if (count > MAX_FLOW_STEPS) {
    problems.add(place, say("betaFlowFileStepsLong", lang, { max: MAX_FLOW_STEPS, count }));
    return null;
  }
  // A step is called by its number on the rail, which counts a commission's three.
  const firsts = sizes.map((_, index) => sizes.slice(0, index).reduce((sum, size) => sum + size, 1));
  return entries.map((entry, index): PlacedBlock => {
    const path = `${place.path}[${index}]`;
    const held = groupOf(entry);
    if (held?.get("type") === COMMISSION_STEP) return commissionAt(held, path, firsts[index], mode, substrate, reader);
    const read = stepAt(entry, path, firsts[index], mode, substrate, reader);
    if (read?.planned.stepType === "ebeam_litho" && mode !== null && isCommissionable(mode)) {
      reader.notices.add(read.place, translate("betaFlowFileLoneExposure", lang));
    }
    return { commission: false, steps: read === null ? [] : [read] };
  });
}

function commissionAt(
  held: ReadonlyMap<string, unknown>,
  path: string,
  first: number,
  mode: EbeamMode | null,
  substrate: Choice | null,
  reader: Reader,
): PlacedBlock {
  const { lang, problems } = reader;
  const where = say("betaFlowFileWhereStepUnknown", lang, { n: first });
  const place: Place = { labels: [where, translate("betaFlowCommissionTag", lang)], path };
  refuseUnknownKeys(held, ["type", "steps"], place, reader);
  if (mode !== null && !isCommissionable(mode)) {
    problems.add(place, translate("betaFlowFileCommissionSelfRun", lang));
  }
  const inside = held.get("steps");
  const types = Array.isArray(inside) ? inside.map((entry: unknown) => groupOf(entry)?.get("type")) : [];
  if (types.length !== COMMISSION_BODY.length || COMMISSION_BODY.some((type, index) => types[index] !== type)) {
    problems.add(
      under(place, "steps"),
      say("betaFlowFileCommissionBody", lang, { types: quoted(COMMISSION_BODY) }),
      types.length === 0 ? inside : undefined,
    );
  }
  const steps = (Array.isArray(inside) ? inside : []).flatMap((entry: unknown, index) => {
    const read = stepAt(entry, `${path}.steps[${index}]`, first + index, mode, substrate, reader);
    return read === null ? [] : [read];
  });
  return { commission: true, steps };
}

function stepAt(
  value: unknown,
  path: string,
  number: number,
  mode: EbeamMode | null,
  substrate: Choice | null,
  reader: Reader,
): PlacedStep | null {
  const { lang, problems } = reader;
  const unnamed: Place = { labels: [say("betaFlowFileWhereStepUnknown", lang, { n: number })], path };
  const held = groupOf(value);
  if (held === null) {
    problems.add(unnamed, mustBeA("group", lang), value);
    return null;
  }
  const written = held.get("type");
  const typeAt = under(unnamed, "type", translate("betaFlowFileKeyType", lang));
  if (written === COMMISSION_STEP) {
    problems.add(typeAt, translate("betaFlowFileCommissionInside", lang), written);
    return null;
  }
  const stepType = STEP_TYPES.find((type) => type === written);
  if (stepType === undefined) {
    const values = pickList(
      STEP_TYPES,
      STEP_TYPES.map((type) => ({ value: type, label: STEP_REGISTRY[type].label })),
      lang,
    );
    problems.add(
      typeAt,
      isBlank(written) ? translate("betaFlowFileMissing", lang) : say("betaFlowFileStepType", lang, { values }),
      isBlank(written) ? undefined : written,
    );
    return null;
  }
  const process = translate(STEP_REGISTRY[stepType].label, lang);
  const place: Place = { labels: [say("betaFlowFileWhereStep", lang, { n: number, process })], path };
  refuseUnknownKeys(held, STEP_KEYS, place, reader, stepType);
  return stepRead({ stepType, held, place, mode, substrate, reader });
}

/** A developer the resist on the chip is not paired with, which the editor's box stops offering and a step can still hold. */
function sayUnpairedDevelopers(blocks: readonly PlacedBlock[], reader: Reader): void {
  const { lang, lists, notices } = reader;
  const steps = blocks.flatMap((block) => block.steps);
  steps.forEach(({ planned, place }, index) => {
    const developer = listedIdOf(planned.materials.developer);
    if (developer === undefined) return;
    const resist = steps
      .slice(0, index + 1)
      .reverse()
      .map((step) => step.planned.materials.resist ?? coatedResist(step.planned, lists))
      .find((choice) => choice !== undefined);
    if (developersFor(lists.offered.developer, resist).some((option) => option.id === developer)) return;
    notices.add(
      under(under(place, "materials"), "developer", translate(catalogLabelFor(planned.stepType, "developer"), lang)),
      translate("betaFlowFileUnpaired", lang),
    );
  });
}

/** The last resist a coat puts down. A protectant is on the list with the resists and nothing develops in it. */
function coatedResist(step: PlannedStep, lists: FlowFileLists): Choice | undefined {
  return paramChoicesOf(step.stepType, step.params)
    .filter(({ catalogKey, value }) => catalogKey === "resist" && !isProtectant(detailsOf(value, "resist", lists)))
    .map(({ value }) => value as Choice)
    .at(-1);
}
