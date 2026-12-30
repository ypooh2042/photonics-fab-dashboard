import type { DictKey } from "@/lib/i18n";
import type { Loading, PatternSlot } from "../ebeam-jobs";
import { layerKey } from "../exposure-layer-pick";
import { factRun } from "../fact-run";
import { patternKey } from "../loading-pattern-list";
import { displayNameFor, type PersonNames } from "../person-name";
import { doseText, isUnnamed } from "./batch-model";
import { tableBlock, type DocBlock } from "./doc-model";
import type { SlotSheet } from "./slot-model";
import { findingsOf, type Doubt, type Finding, type OpenDose } from "./unplaced-exposures";
import { filled, type Voice } from "./voice";
import { readLayers } from "./written-layers";

/**
 * Everything a slot's paper has to say before it is worked from, for the top of
 * its first page: what no Batch places, what cannot be told, and what a Batch
 * holds that it should not.
 *
 * AT THE TOP AND ABOVE THE REQUESTS, because the list of requests is as long as
 * the slot is busy, and under it the warning was on the second page exactly when
 * there was most to warn of. The number of them is in the sentence, which the
 * first page always has room for, and where the list itself runs over the
 * sentence says so.
 */

/** In the order they are counted and listed, the ones that lose a chip first. */
const STATES = {
  missing: "betaPdfStateMissing",
  unsure: "betaPdfStateUnsure",
  not_in_file: "betaPdfStateNotInFile",
  never_written: "betaPdfStateNeverWritten",
  not_requested: "betaPdfStateNotRequested",
  unnamed: "betaPdfStateUnnamed",
} as const satisfies Readonly<Record<string, DictKey>>;

type State = keyof typeof STATES;

interface Check {
  readonly state: State;
  readonly requester: PersonNames | null;
  readonly chipName: string;
  /** The step's place in its flow, or null for what is on no step this reader may name. */
  readonly position: number | null;
  readonly what: string;
}

const DOUBTS: Readonly<Record<Doubt, DictKey>> = {
  whose: "betaPdfDoubtWhose",
  region: "betaPdfDoubtRegion",
  off_window: "betaPdfDoubtOffWindow",
  off_chip: "betaPdfDoubtOffChip",
  unmeasured: "betaPdfDoubtUnmeasured",
  no_layer: "betaPdfDoubtNoLayer",
  no_dose: "betaPdfDoubtNoDose",
};

function doseLine({ doseUcCm2, layers }: OpenDose): string {
  return factRun([doseText(doseUcCm2), ...(layers ?? []).map(layerKey)]);
}

function findingText(finding: Finding, { t }: Voice): string {
  if (finding.kind === "absent") return t("betaPdfUnplacedWhole");
  const doses = finding.doses.map(doseLine);
  return (finding.kind === "unsure" ? [...doses, t(DOUBTS[finding.doubt])] : doses).join("\n");
}

function requestChecks(sheet: SlotSheet, voice: Voice): readonly Check[] {
  return sheet.requests.flatMap((request) =>
    findingsOf(request, sheet.loadings, sheet.requirementSet).map((finding) => ({
      state: finding.kind === "absent" ? "missing" : finding.kind,
      requester: request.requester,
      chipName: request.chipName,
      position: request.position,
      what: findingText(finding, voice),
    })),
  );
}

/** The patterns a Batch's Jobs place, each once, with the names of those Jobs. */
export function placedPatterns(loading: Loading): readonly { readonly pattern: PatternSlot; readonly jobs: string }[] {
  return loading.patterns.flatMap((pattern) => {
    const key = patternKey(pattern);
    const jobs = loading.jobs.filter((job) =>
      job.placements.some((placement) => placement.pattern !== null && patternKey(placement.pattern) === key),
    );
    return jobs.length === 0 ? [] : [{ pattern, jobs: jobs.map((job) => job.name).join(", ") }];
  });
}

function batchChecks(sheet: SlotSheet, loading: Loading, { t }: Voice): readonly Check[] {
  const patternOf = (pattern: PatternSlot) => filled(t("betaPdfPatternLetter"), { letter: pattern.letter });
  const whose = (pattern: PatternSlot) =>
    pattern.kind === "step"
      ? { requester: sheet.owners.get(pattern.stepId) ?? null, chipName: pattern.chipName, position: pattern.position }
      : { requester: null, chipName: t("betaPdfOwnUpload"), position: null };
  const placed = placedPatterns(loading);
  const wrongLayers = placed.flatMap(({ pattern }): readonly Check[] => {
    const reading = readLayers(pattern.layoutLayers, sheet.requirementSet, pattern.exposedLayers);
    const said = (state: State, layers: readonly string[]) =>
      layers.length === 0
        ? []
        : [{ state, ...whose(pattern), what: factRun([loading.name, patternOf(pattern), ...layers]) }];
    return [
      ...said("not_in_file", reading.notInFile.map(layerKey)),
      ...said("never_written", reading.neverWritten.map(layerKey)),
    ];
  });
  const notRequested = placed.flatMap(({ pattern, jobs }): readonly Check[] =>
    pattern.kind !== "step" || sheet.requestedSteps.has(pattern.stepId)
      ? []
      : [{ state: "not_requested", ...whose(pattern), what: factRun([loading.name, jobs, patternOf(pattern)]) }],
  );
  const unnamed = loading.jobs.flatMap((job) => {
    const count = job.placements.filter(isUnnamed).length;
    return count === 0 ? [] : [filled(t("betaPdfPlacingsOfJob"), { job: job.name, count })];
  });
  return [
    ...wrongLayers,
    ...notRequested,
    ...(unnamed.length === 0
      ? []
      : [{ state: "unnamed" as const, requester: null, chipName: "", position: null, what: factRun([loading.name, ...unnamed]) }]),
  ];
}

export function slotChecks(sheet: SlotSheet, voice: Voice): readonly DocBlock[] {
  const { t, lang } = voice;
  const asked = requestChecks(sheet, voice);
  const order = Object.keys(STATES) as readonly State[];
  const all = [...asked, ...sheet.loadings.flatMap((loading) => batchChecks(sheet, loading, voice))];
  const checks = order.flatMap((state) => all.filter((check) => check.state === state));
  const kinds = order.flatMap((state) => {
    const count = checks.filter((check) => check.state === state).length;
    return count === 0 ? [] : [`${t(STATES[state])} ${count}`];
  });
  return [
    ...(checks.length === 0
      ? []
      : [
          {
            kind: "warning" as const,
            text: filled(t("betaPdfChecks"), { count: checks.length, kinds: factRun(kinds) }),
            whenCut: t("betaPdfChecksGoOn"),
          },
          ...tableBlock({
            columns: [
              { header: t("betaHeldRequester") },
              { header: t("betaPdfChip") },
              { header: t("betaPdfStep") },
              { header: t("betaPdfCheckState") },
              { header: t("betaPdfCheckWhat") },
            ],
            rows: checks.map((check) => [
              check.requester === null ? "" : displayNameFor(check.requester, lang),
              check.chipName,
              check.position === null ? "" : filled(t("betaPdfNthStep"), { n: check.position }),
              t(STATES[check.state]),
              check.what,
            ]),
          }),
        ]),
    ...(sheet.requests.length > 0 && asked.length === 0
      ? [{ kind: "text" as const, text: t("betaPdfAllPlaced") }]
      : []),
  ];
}
