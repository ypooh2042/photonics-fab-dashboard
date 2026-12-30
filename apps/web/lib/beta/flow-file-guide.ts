import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { MAX_FLOW_STEPS } from "./booking-fix";
import { MAX_TAGS, MAX_TAG_LENGTH } from "./chip-tags";
import { EBEAM_MODES, EBEAM_MODE_RULES } from "./commissions";
import { layerKey } from "./exposure-layer-pick";
import { withUnit } from "./fact-run";
import { exampleFlowFile } from "./flow-file-example";
import {
  COMMISSION_STEP,
  FLOW_FILE_VERSION,
  MAX_FLOW_FILE_BYTES,
  MAX_FLOW_NAME,
  MAX_STEP_NOTE,
  conditionsOf,
  hiddenOnProtectant,
  placedEntriesOf,
  stageConditionsOf,
  type FlowFileEntry,
} from "./flow-file-format";
import { offeredHere } from "./flow-file-decode";
import { machineName, machinesFor, writtenName, type FlowFileLists } from "./flow-file-names";
import { boundsSaid, conditionsSaid, pickList, quoted, ruleSaid, say } from "./flow-file-says";
import { requirementSet } from "./slot-requirements";
import {
  STEP_REGISTRY,
  STEP_TYPES,
  catalogLabelFor,
  catalogsOf,
  offersTypedChoice,
  stageMaterialsOf,
  type CatalogKey,
  type StepType,
} from "./step-registry";

/**
 * The guide: everything an assistant has to know to write a flow file, in one
 * Markdown document it can be handed with nothing else.
 *
 * WRITTEN FROM THE FORMAT AND THE LISTS AT THE MOMENT IT IS ASKED FOR. The
 * tables are flow-file-format.ts's own entries and the names are what this
 * designer's boxes offer now, so a parameter added to the registry or a resist
 * added by a manager is in the next download. A guide kept as a file would be
 * wrong from the first change nobody remembered it for.
 */
export function flowFileGuide(lists: FlowFileLists, lang: Lang, today: string): string {
  const t = (key: DictKey) => translate(key, lang);
  return `${[
    `# ${t("betaFlowFileGuideTitle")}`,
    t("betaFlowFileGuideAsk"),
    `> ${t("betaFlowFileGuidePrompt")}`,
    t("betaFlowFileGuideAfter"),
    say("betaFlowFileGuideDate", lang, { date: today }),
    ...shapeSection(lists, lang),
    ...ruleSection(lang),
    ...STEP_SECTION_HEAD.map((key, index) => (index === 0 ? `## ${t(key)}` : t(key))),
    ...STEP_TYPES.flatMap((stepType) => stepSection(stepType, lists, lang)),
    `## ${t("betaFlowFileGuideExample")}`,
    t("betaFlowFileGuideExampleSays"),
    fenced(exampleFlowFile(lang, lists).trimEnd()),
  ].join("\n\n")}\n`;
}

const STEP_SECTION_HEAD = ["betaFlowFileGuideTypes", "betaFlowFileGuideTypesSays"] as const;

function fenced(json: string): string {
  return `\`\`\`json\n${json}\n\`\`\``;
}

function table(heads: readonly string[], rows: readonly (readonly string[])[]): string {
  // A bar in a cell would open another column.
  const line = (cells: readonly string[]) => `| ${cells.map((cell) => cell.replaceAll("|", "\\|")).join(" | ")} |`;
  return [line(heads), line(heads.map(() => "---")), ...rows.map(line)].join("\n");
}

function bullets(lines: readonly string[]): string {
  return lines.map((line) => `- ${line}`).join("\n");
}

function shapeSection(lists: FlowFileLists, lang: Lang): readonly string[] {
  const t = (key: DictKey) => translate(key, lang);
  const needed = t("betaFlowFileGuideNeeded");
  const letters = (max: number) => `${t("betaFlowFileRuleText")} (${say("betaFlowFileBoundLetters", lang, { max })})`;
  const heads = [
    t("betaFlowFileGuideColKey"),
    t("betaFlowFileGuideColMeans"),
    t("betaFlowFileGuideColTakes"),
    t("betaFlowFileGuideColNeeded"),
  ];
  const modes = EBEAM_MODES.map((mode) => ({ value: mode, label: EBEAM_MODE_RULES[mode].labelKey }));
  return [
    `## ${t("betaFlowFileGuideShape")}`,
    t("betaFlowFileGuideShapeSays"),
    table(heads, [
      ["`format`", t("betaFlowFileKeyFormat"), t("betaFlowFileGuideFormat"), needed],
      ["`version`", t("betaFlowFileKeyVersion"), say("betaFlowFileGuideVersion", lang, { version: FLOW_FILE_VERSION }), needed],
      ["`name`", t("betaFlowFileKeyName"), letters(MAX_FLOW_NAME), needed],
      ["`ebeam`", t("betaFlowFileKeyEbeam"), pickList(EBEAM_MODES, modes, lang), needed],
      ["`substrate`", t("betaFlowFileKeySubstrate"), t("betaFlowFileRuleName"), needed],
      ["`layout`", t("betaFlowFileKeyLayout"), t("betaFlowFileGuideLayout"), ""],
      ["`tags`", t("betaFlowFileKeyTags"), say("betaFlowFileGuideTags", lang, { max: MAX_TAGS, letters: MAX_TAG_LENGTH }), ""],
      ["`steps`", t("betaFlowFileKeySteps"), say("betaFlowFileGuideSteps", lang, { max: MAX_FLOW_STEPS }), needed],
    ]),
    bullets([namesLine("substrate", null, "substrate", lists, lang)]),
    t("betaFlowFileGuideStepShape"),
    table(heads, [
      ["`type`", t("betaFlowFileKeyType"), t("betaFlowFileGuideStepType"), needed],
      ["`note`", t("betaFlowFileKeyNote"), letters(MAX_STEP_NOTE), ""],
      ["`equipment`", t("betaFlowFileKeyEquipment"), t("betaFlowFileGuideStepEquipment"), ""],
      ["`materials`", t("betaFlowFileKeyMaterials"), t("betaFlowFileGuideStepMaterials"), ""],
      ["`params`", t("betaFlowFileKeyParams"), t("betaFlowFileGuideStepMaterials"), ""],
    ]),
  ];
}

function ruleSection(lang: Lang): readonly string[] {
  const t = (key: DictKey) => translate(key, lang);
  return [
    `## ${t("betaFlowFileGuideRules")}`,
    bullets([
      t("betaFlowFileGuideRuleKeys"),
      t("betaFlowFileGuideRuleNames"),
      t("betaFlowFileGuideRuleTyped"),
      t("betaFlowFileGuideRuleUnits"),
      t("betaFlowFileGuideRuleBlank"),
      t("betaFlowFileGuideRuleRecipe"),
      t("betaFlowFileGuideRuleNull"),
      t("betaFlowFileGuideRuleDose"),
      say("betaFlowFileGuideRuleLayer", lang, { block: layerKey(requirementSet("kanc_ebeam_v1").fieldBlocks) }),
      t("betaFlowFileGuideRuleSlot"),
      t("betaFlowFileGuideRuleEncoding"),
      say("betaFlowFileGuideRuleSize", lang, { max: withUnit(String(MAX_FLOW_FILE_BYTES / 1_000_000), "MB") }),
      t("betaFlowFileGuideRuleCommission"),
    ]),
    fenced(
      `{"type": "${COMMISSION_STEP}", "steps": [\n  {"type": "resist_coating"},\n  {"type": "ebeam_litho"},\n  {"type": "etch"}\n]}`,
    ),
    `## ${t("betaFlowFileGuideWrong")}`,
    bullets([
      t("betaFlowFileGuideWrongUnit"),
      t("betaFlowFileGuideWrongLayer"),
      t("betaFlowFileGuideWrongGate"),
      t("betaFlowFileGuideWrongMethod"),
      t("betaFlowFileGuideWrongPlace"),
      t("betaFlowFileGuideWrongJson"),
      t("betaFlowFileGuideWrongPart"),
    ]),
  ];
}

/** `resist` (레지스트, 목록에 없는 이름도 됩니다): "…", "…" */
function namesLine(
  shown: string,
  stepType: StepType | null,
  catalog: CatalogKey,
  lists: FlowFileLists,
  lang: Lang,
): string {
  const offered = stepType === null ? lists.offered[catalog] : offeredHere(stepType, catalog, lists);
  const rule = translate(offersTypedChoice(catalog) ? "betaFlowFileGuideOpen" : "betaFlowFileGuideListed", lang);
  const label = translate(stepType === null ? "betaFlowFileKeySubstrate" : catalogLabelFor(stepType, catalog), lang);
  // One no spelling singles out is not a name to use.
  const names = offered.flatMap((option) => writtenName(option, lists.offered[catalog], lang) ?? []);
  return `\`${shown}\` (${label}, ${rule}): ${names.length === 0 ? translate("betaFlowFileGuideNone", lang) : quoted(names)}`;
}

/** What a value has to be, `정수 (0보다 큼, 12000 이하)`. */
function takes({ shape, picks }: Pick<FlowFileEntry, "shape" | "picks">, lang: Lang, more: string | null = null): string {
  if (shape.kind === "pick") return pickList(shape.values, picks, lang);
  const said = [boundsSaid(shape, lang), more].filter((part) => part !== null);
  const rule = said.length === 0 ? ruleSaid(shape, lang) : `${ruleSaid(shape, lang)} (${said.join(", ")})`;
  // What a group in a list holds has rows of its own under it.
  if (shape.kind !== "list" || shape.item.kind === "group" || shape.item.kind === "pick") return rule;
  return say("betaFlowFileGuideEach", lang, { rule, each: takes({ shape: shape.item }, lang) });
}

/** A name's own row. The length is a typed name's, since one on the list is as long as it is. */
function takesName(catalog: CatalogKey, lang: Lang): string {
  return takes({ shape: { kind: "name", catalog, onList: !offersTypedChoice(catalog) } }, lang);
}

/** What the figures of a list are under together, by its path (`quantityProblemOf` and its neighbours). */
const LIST_RULES: Readonly<Record<string, { readonly takes?: DictKey; readonly when?: DictKey }>> = {
  "params.quantities[].name": { takes: "betaFlowFileGuideOnce" },
  "params.quantities[].prefix": { when: "betaFlowFileGuideWhenUnit" },
  "params.exposures[].layers": { when: "betaFlowFileGuideWhenLayers" },
  "params.exposedLayers": { when: "betaFlowFileGuideWhenLayers" },
};

function stepSection(stepType: StepType, lists: FlowFileLists, lang: Lang): readonly string[] {
  const t = (key: DictKey) => translate(key, lang);
  const machines = machinesFor(lists, stepType);
  const when = (slot: { readonly param: string } | { readonly material: CatalogKey }) =>
    conditionsSaid(conditionsOf(stepType, slot), lang);
  const materialRows = catalogsOf(stepType).map((catalog) => [
    `\`materials.${catalog}\``,
    t(catalogLabelFor(stepType, catalog)),
    takesName(catalog, lang),
    "",
    when({ material: catalog }),
  ]);
  const paramRows = placedEntriesOf(stepType).map(({ path, entry }) => {
    const [, first, ...inside] = path.split(".");
    // A step's own parameters may all be left out; what is inside a list may not.
    const nested = inside.length > 0;
    const inStage = path.startsWith("params.stages[].");
    const rule = LIST_RULES[path];
    const waits = [
      nested ? "" : when({ param: first }),
      inStage ? conditionsSaid(stageConditionsOf(stepType, entry.key), lang) : "",
      inStage && hiddenOnProtectant(stepType, entry.key) ? t("betaFlowFileGuideWhenResist") : "",
      rule?.when === undefined ? "" : t(rule.when),
    ].filter((part) => part !== "");
    return [
      `\`${path}\``,
      t(entry.label),
      entry.shape.kind === "name"
        ? takesName(entry.shape.catalog, lang)
        : takes(entry, lang, rule?.takes === undefined ? null : t(rule.takes)),
      nested && entry.required ? t("betaFlowFileGuideNeeded") : "",
      waits.join(", "),
    ];
  });
  const rows = [...materialRows, ...paramRows];
  const names = [
    ...catalogsOf(stepType).map((catalog) => namesLine(`materials.${catalog}`, stepType, catalog, lists, lang)),
    ...stageMaterialsOf(stepType).map((catalog) => namesLine(`params.stages[].${catalog}`, stepType, catalog, lists, lang)),
    ...placedEntriesOf(stepType).flatMap(({ path, entry }) =>
      entry.shape.kind === "name" && !entry.shape.onList
        ? [
            `\`${path}\` (${t(entry.label)}, ${t("betaFlowFileGuideOpen")}): ` +
              (lists.targetMaterials.length === 0 ? t("betaFlowFileGuideNone") : quoted(lists.targetMaterials)),
          ]
        : [],
    ),
    ...(machines === null
      ? []
      : [
          `\`equipment\` (${t("betaFlowFileKeyEquipment")}, ${t("betaFlowFileGuideListed")}): ${
            machines.length === 0
              ? t("betaFlowFileGuideNone")
              : quoted(machines.flatMap((machine) => machineName(machine, machines) ?? []))
          }`,
        ]),
  ];
  return [
    `### \`${stepType}\` ${t(STEP_REGISTRY[stepType].label)}`,
    [t(STEP_REGISTRY[stepType].help), ...(machines === null ? [t("betaFlowFileGuideNoEquipment")] : [])].join(" "),
    ...(stepType === "etch" ? [t("betaFlowFileGuideEtchFill")] : []),
    rows.length === 0
      ? t("betaFlowFileGuideNoKeys")
      : table(
          [
            t("betaFlowFileGuideColKey"),
            t("betaFlowFileGuideColMeans"),
            t("betaFlowFileGuideColTakes"),
            t("betaFlowFileGuideColNeeded"),
            t("betaFlowFileGuideColWhen"),
          ],
          rows,
        ),
    ...(names.length === 0 ? [] : [bullets(names)]),
  ];
}
