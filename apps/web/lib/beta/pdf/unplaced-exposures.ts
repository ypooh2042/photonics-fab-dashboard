import type { Loading, PatternSlot } from "../ebeam-jobs";
import { layerKey, type LayerId } from "../exposure-layer-pick";
import type { LayoutLayer } from "../layout-analysis";
import { patternKey } from "../loading-pattern-list";
import { patternFrame, regionShortfalls } from "../pattern-frame";
import type { ExposureGroupChoice } from "../slot-fit";
import type { RequirementSetName } from "../slot-requirements";
import { offTargetOf, type OffTarget, type PlacedPattern } from "./off-target";
import { readLayers } from "./written-layers";

/**
 * What the saved Batches leave open of one requested exposure.
 *
 * WHY IT IS ASKED AT ALL: the person at the machine works from the printed
 * Batches and does not look at the screen again. A request that is in none of
 * them is a chip that comes back unexposed with nothing on the paper to say so.
 *
 * THREE ANSWERS AND NOT TWO. Placed, missing, and not known. A Batch does not
 * say which request a placing answers, and the 담당자 may move a dose on the day,
 * so where two requests differ only in their dose, or in nothing, the stored
 * rows can leave more than one reading. Calling that placed sends out a chip
 * half done and calling it missing exposes one twice, so it is said as what it
 * is. NO FINDING AT ALL is the one answer that means everything is placed.
 *
 * REQUESTS ARE COUNTED AND SO ARE JOBS. Two lines of 240 µC/cm² on one layer are
 * two exposures, booked and priced as two. On the other side a Job is one dose,
 * and an array of the same pattern in it is one exposure in many places, so a
 * Job answers one request for a layer however often it places it. The exception
 * is the same dose asked for twice and placed twice in one Job, which may be
 * both of them or an array of one.
 *
 * A PLACING THAT LANDS ON NOTHING ANSWERS NO REQUEST (off-target.ts), and each
 * layer is asked about by itself: one can miss beside another that lands. The ones
 * that land are counted first and by themselves, and a request they leave
 * missing is then looked for among the rest, which says where its Job went
 * rather than that there is none.
 *
 * WHICH LAYERS either side writes is `readLayers`, the booking's own rule.
 */

export interface RequestedExposure {
  readonly stepId: number;
  readonly layoutLayers: readonly LayoutLayer[];
  /** Empty where no dose has been written yet, which leaves only whether the step is placed at all. */
  readonly groups: readonly ExposureGroupChoice[];
}

/** One asked dose and the layers of it a finding is about. Null where the request named none and the file's are not known. */
export interface OpenDose {
  readonly doseUcCm2: number;
  readonly layers: readonly LayerId[] | null;
}

/** Why a placed exposure cannot be called placed. */
export type Doubt = "whose" | "region" | OffTarget | "unmeasured" | "no_layer" | "no_dose";

export type Finding =
  | { readonly kind: "absent" }
  | { readonly kind: "missing" | "not_in_file" | "never_written"; readonly doses: readonly OpenDose[] }
  | { readonly kind: "unsure"; readonly doubt: Doubt; readonly doses: readonly OpenDose[] };

type Verdict = "placed" | "missing" | "whose" | "region" | OffTarget;

/** One Job, as far as it writes one layer. */
interface Writing {
  readonly doseUcCm2: number;
  readonly places: number;
  /** Whether a region it loads holds all of the layer. */
  readonly whole: boolean;
}

/** The placings of one layer in one Job that miss, and where. */
interface Stray extends Writing {
  readonly off: OffTarget;
  /** Whether others in the Job land, so that the Job is known to be for its own dose. */
  readonly beside: boolean;
}

interface Asked {
  readonly group: number;
  readonly doseUcCm2: number;
}

/** Stands for every layer of a file nobody has measured. */
const EVERY_LAYER = "*";

/** What each request for one layer comes to, by the request's place in the step. */
function answersFor(asked: readonly Asked[], writings: readonly Writing[]): ReadonlyMap<number, Verdict> {
  const verdicts = new Map<number, Verdict>();
  const spare = [...writings].sort((a, b) => Number(b.whole) - Number(a.whole));
  const extra = new Map<number, number>();
  const answer = (one: Asked, at: number) => {
    const [taken] = spare.splice(at, 1);
    verdicts.set(one.group, taken.whole ? "placed" : "region");
    extra.set(taken.doseUcCm2, (extra.get(taken.doseUcCm2) ?? 0) + taken.places - 1);
  };
  for (const one of asked) {
    const at = spare.findIndex((writing) => writing.doseUcCm2 === one.doseUcCm2);
    if (at !== -1) answer(one, at);
  }
  // One request for the layer and a Job that writes it at another dose: there is
  // nothing else the Job could be for, and the dose was moved on the day.
  if (asked.length === 1 && !verdicts.has(asked[0].group) && spare.length > 0) answer(asked[0], 0);

  const open = asked.filter((one) => {
    if (verdicts.has(one.group)) return false;
    const again = extra.get(one.doseUcCm2) ?? 0;
    if (again === 0) return true;
    extra.set(one.doseUcCm2, again - 1);
    verdicts.set(one.group, "whose");
    return false;
  });
  // Requests of one dose stand for one another, so how many of them the spare
  // Jobs could answer is known. Where the doses differ, which ones is not.
  const alike = new Set(open.map((one) => one.doseUcCm2)).size <= 1;
  open.forEach((one, at) => {
    verdicts.set(one.group, spare.length > 0 && (!alike || at < spare.length) ? "whose" : "missing");
  });
  return verdicts;
}

/** `answersFor` the Jobs that land, and then, for what those leave missing, the ones that do not. */
function verdictsFor(
  asked: readonly Asked[],
  landed: readonly Writing[],
  strays: readonly Stray[],
): ReadonlyMap<number, Verdict> {
  const verdicts = answersFor(asked, landed);
  if (strays.length === 0) return verdicts;
  const open = asked.filter((one) => verdicts.get(one.group) === "missing");
  const loose = strays.filter((one) => !one.beside || open.some((other) => other.doseUcCm2 === one.doseUcCm2));
  const astray = answersFor(open, loose);
  return new Map([
    ...verdicts,
    ...open.flatMap((one): readonly (readonly [number, Verdict])[] => {
      if (astray.get(one.group) === "missing") return [];
      const stray = loose.find((other) => other.doseUcCm2 === one.doseUcCm2) ?? loose[0];
      return [[one.group, stray.off]];
    }),
  ]);
}

/** The step's patterns each Job places, one entry a placing. */
function placingsOf(stepId: number, loadings: readonly Loading[]) {
  return loadings.flatMap((loading) => {
    const listed = new Map(loading.patterns.map((pattern) => [patternKey(pattern), pattern]));
    return loading.jobs.flatMap((job) => {
      const patterns = job.placements.flatMap((placement): readonly PlacedPattern[] => {
        const pattern = placement.pattern === null ? undefined : listed.get(patternKey(placement.pattern));
        return pattern?.kind === "step" && pattern.stepId === stepId
          ? [{ loading, job, placement, pattern }]
          : [];
      });
      return patterns.length === 0 ? [] : [{ doseUcCm2: job.doseUcCm2, patterns }];
    });
  });
}

/** Whether the part of the file a pattern loads holds the whole of a layer. */
function holds(pattern: PatternSlot, layer: LayoutLayer | undefined): boolean {
  if (layer === undefined) return false;
  const frame = patternFrame(pattern);
  const { xmin, ymin, xmax, ymax } = layer.bbox;
  return (
    frame !== null &&
    regionShortfalls(frame.region, { xminUm: xmin, yminUm: ymin, xmaxUm: xmax, ymaxUm: ymax }).length === 0
  );
}

export function findingsOf(
  step: RequestedExposure,
  loadings: readonly Loading[],
  rules: RequirementSetName | null,
): readonly Finding[] {
  const measured = step.layoutLayers.length > 0;
  const groups = step.groups.map((group) => {
    const reading = readLayers(step.layoutLayers, rules, group.layers);
    const blindKeys = group.layers === null ? [EVERY_LAYER] : group.layers.map(layerKey);
    return { ...group, reading, keys: measured ? reading.written.map(layerKey) : blindKeys };
  });
  const dosesOf = (pick: (group: (typeof groups)[number], at: number) => readonly LayerId[] | null) =>
    groups.flatMap((group, at): readonly OpenDose[] => {
      const layers = pick(group, at);
      return layers !== null && layers.length === 0 ? [] : [{ doseUcCm2: group.doseUcCm2, layers }];
    });
  const found = (finding: Exclude<Finding, { kind: "absent" }>): readonly Finding[] =>
    finding.doses.length === 0 ? [] : [finding];
  const wrongLayers = [
    ...found({ kind: "not_in_file", doses: dosesOf((group) => group.reading.notInFile) }),
    ...found({ kind: "never_written", doses: dosesOf((group) => group.reading.neverWritten) }),
  ];

  const jobs = placingsOf(step.stepId, loadings);
  if (jobs.length === 0) return [{ kind: "absent" }, ...wrongLayers];
  if (groups.length === 0) return [{ kind: "unsure", doubt: "no_dose", doses: [] }];

  const writes = (pattern: PatternSlot, key: string) =>
    measured
      ? readLayers(step.layoutLayers, rules, pattern.exposedLayers).written.some((layer) => layerKey(layer) === key)
      : key === EVERY_LAYER ||
        pattern.exposedLayers === null ||
        pattern.exposedLayers.some((layer) => layerKey(layer) === key);
  const layerOf = new Map(step.layoutLayers.map((layer) => [layerKey(layer), layer]));
  const verdicts = new Map(
    [...new Set(groups.flatMap((group) => group.keys))].map((key) => {
      const writings = jobs.map(({ doseUcCm2, patterns }) => {
        const writing = patterns
          .filter(({ pattern }) => writes(pattern, key))
          .map((one) => ({ pattern: one.pattern, off: offTargetOf(one, layerOf.get(key) ?? null) }));
        const landed = writing.filter((one) => one.off === null);
        const strays = writing.flatMap((one) => one.off ?? []);
        const whole = !measured || landed.some((one) => holds(one.pattern, layerOf.get(key)));
        return {
          landed: landed.length === 0 ? [] : [{ doseUcCm2, places: landed.length, whole }],
          strays:
            strays.length === 0
              ? []
              : [{ doseUcCm2, places: strays.length, whole: true, off: strays[0], beside: landed.length > 0 }],
        };
      });
      return [
        key,
        verdictsFor(
          groups.flatMap((group, at) => (group.keys.includes(key) ? [{ group: at, doseUcCm2: group.doseUcCm2 }] : [])),
          writings.flatMap((one) => one.landed),
          writings.flatMap((one) => one.strays),
        ),
      ] as const;
    }),
  );
  /** The layers of each request that came to one verdict, or null for all of a file nobody has measured. */
  const cameTo = (verdict: Verdict) =>
    dosesOf((group, at) => {
      const keys = group.keys.filter((key) => verdicts.get(key)?.get(at) === verdict);
      if (keys.includes(EVERY_LAYER)) return null;
      return measured
        ? group.reading.written.filter((layer) => keys.includes(layerKey(layer))).map(({ layer, datatype }) => ({ layer, datatype }))
        : (group.layers ?? []).filter((layer) => keys.includes(layerKey(layer)));
    });
  return [
    ...found({ kind: "missing", doses: cameTo("missing") }),
    ...found({ kind: "unsure", doubt: "whose", doses: cameTo("whose") }),
    ...found({ kind: "unsure", doubt: "region", doses: cameTo("region") }),
    ...found({ kind: "unsure", doubt: "off_window", doses: cameTo("off_window") }),
    ...found({ kind: "unsure", doubt: "off_chip", doses: cameTo("off_chip") }),
    ...found({ kind: "unsure", doubt: "unmeasured", doses: measured ? [] : cameTo("placed") }),
    // `every layer` of a file that holds none this slot writes.
    ...found({
      kind: "unsure",
      doubt: "no_layer",
      doses: dosesOf((group) => (measured && group.layers === null && group.keys.length === 0 ? null : [])),
    }),
    ...wrongLayers,
  ];
}
