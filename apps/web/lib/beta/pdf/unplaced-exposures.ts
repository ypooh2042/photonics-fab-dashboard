import type { Loading } from "../ebeam-jobs";
import { layerKey, writtenLayers, type LayerId } from "../exposure-layer-pick";
import type { ExposureGroupChoice } from "../slot-fit";
import { placedPatterns } from "./batch-model";

/**
 * Which of a slot's requested exposures no saved Batch writes.
 *
 * WHY IT IS ASKED AT ALL: the person at the machine works from the printed
 * Batches, so a request that is in none of them is a chip that comes back
 * unexposed with nothing on the paper to say so.
 *
 * A HALF-PLACED REQUEST IS REPORTED, WITH THE HALF THAT IS MISSING. A step may
 * ask for one dose on its waveguides and another on its gratings, and each is a
 * Job of its own. Counting such a step as placed once any of it is placed would
 * hide the very case this exists for, and counting it as unplaced would send
 * somebody to build again what is already there. So the answer is a dose and
 * the layers of it that nothing writes.
 *
 * WHAT COUNTS AS WRITING A LAYER is `writtenLayers`, the rule the booking is
 * priced by: a pattern that names no layer writes every one but the template's.
 *
 * THE DOSE DECIDES ONLY BETWEEN TWO REQUESTS FOR ONE LAYER. The 담당자 may move
 * a dose on the day, so a layer placed at another dose than the one asked is
 * placed. But a dose test asks for one layer twice, and one placement of it is
 * then one of the two: a placement at an asked dose answers that dose, and each
 * one left over answers one more request, the nearest dose first.
 */

export interface RequestedExposure {
  readonly stepId: number;
  readonly layoutLayers: readonly LayerId[];
  /** Empty where no dose has been written yet, which leaves only whether the step is placed at all. */
  readonly groups: readonly ExposureGroupChoice[];
}

export interface MissingDose {
  readonly doseUcCm2: number;
  /** Null where the drawing's layers are not known, so all that can be said is that the dose is missing. */
  readonly layers: readonly LayerId[] | null;
}

export type Coverage =
  | { readonly kind: "placed" }
  | { readonly kind: "absent" }
  | { readonly kind: "partial"; readonly missing: readonly MissingDose[] };

/** The asked doses nothing answers, out of the ones one layer is asked for and the ones it is placed at. */
function unansweredDoses(asked: readonly number[], placed: readonly number[]): ReadonlySet<number> {
  const open = new Set(asked.filter((dose) => !placed.includes(dose)));
  for (const spare of new Set(placed.filter((dose) => !asked.includes(dose)))) {
    const nearest = [...open].sort((a, b) => Math.abs(a - spare) - Math.abs(b - spare))[0];
    if (nearest !== undefined) open.delete(nearest);
  }
  return open;
}

export function coverageOf(step: RequestedExposure, loadings: readonly Loading[]): Coverage {
  const placed = loadings.flatMap(placedPatterns).flatMap(({ pattern, doseUcCm2 }) =>
    pattern.kind === "step" && pattern.stepId === step.stepId
      ? [
          {
            doseUcCm2,
            layers: new Set(writtenLayers(step.layoutLayers, pattern.exposedLayers ?? []).map(layerKey)),
          },
        ]
      : [],
  );
  if (placed.length === 0) return { kind: "absent" };

  const asked = step.groups.map((group) => ({
    doseUcCm2: group.doseUcCm2,
    layers: writtenLayers(step.layoutLayers, group.layers ?? []),
  }));
  const layers = new Map(asked.flatMap((group) => group.layers.map((layer) => [layerKey(layer), layer] as const)));
  const open = new Map(
    [...layers.keys()].map((key) => [
      key,
      unansweredDoses(
        asked.filter((group) => group.layers.some((layer) => layerKey(layer) === key)).map((group) => group.doseUcCm2),
        placed.filter((one) => one.layers.has(key)).map((one) => one.doseUcCm2),
      ),
    ]),
  );
  const missing = asked.flatMap((group): readonly MissingDose[] => {
    const left = group.layers.filter((layer) => open.get(layerKey(layer))?.has(group.doseUcCm2));
    return left.length === 0 ? [] : [{ doseUcCm2: group.doseUcCm2, layers: left }];
  });
  // A layout with no measured layers leaves nothing to compare but the count of
  // doses, and two doses are two Jobs whatever they write.
  const unknown = asked.filter((group) => group.layers.length === 0).map((group) => group.doseUcCm2);
  const unanswered = unansweredDoses(unknown, placed.map((one) => one.doseUcCm2));
  const blind = [...unanswered].map((doseUcCm2) => ({ doseUcCm2, layers: null }));
  const all = [...missing, ...blind];
  return all.length === 0 ? { kind: "placed" } : { kind: "partial", missing: all };
}
