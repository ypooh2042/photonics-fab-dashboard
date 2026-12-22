/**
 * What writing one uploaded layout would take, at a beam current and a dose the
 * designer names rather than at a slot's own.
 *
 * `노광 시간 계산 기능을 내 레이아웃에 넣고 싶어 ... 전자빔 전류랑 노광 레이어
 * 선택하면 예상 시간 계산해주는 방식으로`, and then `아 도즈도 입력받아야지`.
 * The answer already existed and only the booking path could ask for it: a
 * designer on /layouts had to name a chip, build a flow, fill a step and
 * pick a slot before anything on this site would tell them how long their own
 * file takes to write.
 *
 * SO THIS COMPUTES NOTHING. slot-fit.ts's `reserveExposure`, which a booking is
 * priced by, is the whole of the arithmetic, and this hands it three inputs a
 * form holds instead of the three a booking holds.
 * A second formula here is the one thing that could make the calculator and the
 * booking disagree, and they would disagree about machine time: slot-fit.ts's
 * own D130 records two chips off one layout, both reading 7.400 mm² over two
 * layers, priced at 92 and 1442 minutes. The doses were the difference. Nothing
 * in this file may multiply an area by a dose.
 *
 * THE CURRENT IS THE DESIGNER'S HERE, THE SLOT'S AT THE BOOKING GATE AND EACH
 * Job'S IN THE BUILDER, AND THIS PARAGRAPH USED TO SAY THERE WERE TWO.
 * lib/beta/batch-exposure.ts is the third surface and prices a rehearsal per
 * Batch, dividing each Job's charge by that Job's own `current_na`, which is the
 * figure the machine's Job screen holds; it carries its own sentence for the
 * same reason this one does. The overhead is one rule on all three: one
 * calibration, and one setup per dose, because a dose is a Job.
 * bookings.ts's `priceExposure` refuses the step's current on purpose: 0006's
 * argument for a window existing is that the opener fixes the current and
 * everybody inside it amortises the reload, so pricing a booking against a typed
 * current prices a machine state nobody will set. A question asked before any
 * slot exists has no slot's current to use, and sweeping the current is half of
 * what makes the question worth asking. What that costs is a designer who plans
 * around this figure and then books into a window at another current, which is
 * why `betaLayoutsExposureCalcSlotNote` is on the dialog rather than in this
 * docblock alone.
 *
 * ONE DOSE OVER ONE SELECTION, WHICH IS NARROWER THAN A STEP. #112 gave an
 * e-beam step a dose per group of layers, so `reserveExposure` takes a run of
 * groups and sums a product per group. The owner asked for one dose box and one
 * layer list, and that is the right scope for a what-if: a designer comparing
 * 300 against 1200 over the same layers wants two readings of one box, not a
 * form that holds both at once. The step's own card is where several doses live,
 * and the dialog says so.
 */

import { requirementSet } from "./slot-requirements";
import { exposuresOf, reserveExposure, type ExposureReservation } from "./slot-fit";
import type { LayoutLayer } from "./layout-analysis";
import type { LayerId } from "./exposure-layer-pick";

/**
 * The lab's one requirement set, which is what makes the field blocks cost
 * nothing here as well as at the booking gate, and the align markers cost
 * nothing until a designer ticks them.
 *
 * NOT `null`, AND THE DIFFERENCE IS THE WHOLE ANSWER ON A MERGED LAYOUT.
 * `reserveExposure` takes `SlotRequirementSet | null` and `patternLayers` keeps
 * every drawn layer for the null arm, markers and field blocks included. The
 * design rules recommend merging a layout with the lab's template, whose field
 * blocks are a solid 15 by 15 mm square: measured on the harness fixture, layer
 * 100/0 is 225 mm² against the three pattern layers' 8.220 mm² together. A
 * calculator priced with no set would answer a designer who ticks nothing with a
 * figure 33 times the one their booking will be charged, which is the wrong
 * answer that looks right.
 *
 * ONE SET, NAMED, for exposure-layer-pick.ts's own reason: REQUIREMENT_SET_NAMES
 * holds `kanc_ebeam_v1` alone, and a page with no slot in hand that waited for
 * one would exclude nothing at all. Every window this lab opens carries it, so
 * the figure here is the figure a booking reaches.
 */
const THE_SET = requirementSet("kanc_ebeam_v1");

/**
 * The calculator's answer, or why there is no figure to give.
 *
 * TWO OF THE THREE REFUSALS ARE `priceExposure`'S OWN, DOWN TO THEIR NAMES.
 * bookings.ts holds `dose_missing` and `no_exposed_layer` for the same two
 * states, and keeping the spelling is what says they are one rule read on two
 * surfaces rather than two rules that happen to agree today.
 *
 * `current_missing` IS THE THIRD AND IT IS THIS SURFACE'S ALONE, because it is
 * the input this surface takes that the booking gate refuses to take. There it
 * is folded into `unmeasurable`, which says nothing a designer could act on: a
 * window with no current is 0006's own unrepresentable state. Here the current
 * is the designer's, so a missing one is a box to fill rather than a database
 * row that cannot exist, and it gets a name and a sentence of its own.
 *
 * `no_exposed_layer` IS A REFUSAL AND NOT A ZERO, which is the half a calculator
 * is tempted to get wrong. The arithmetic over no layer answers two minutes:
 * the write time is nothing and the fixed calibration overhead is not. At the
 * booking gate that number quietly holds somebody's window, which is what
 * `ExposureReservation`'s docblock records; here it would read as a two-minute
 * exposure of a selection that writes nothing at all.
 */
export type LayoutExposureEstimate =
  | { readonly kind: "estimated"; readonly reservation: ExposureReservation }
  | { readonly kind: "current_missing" }
  | { readonly kind: "dose_missing" }
  | { readonly kind: "no_exposed_layer" };

/**
 * What the three boxes hold, parsed.
 *
 * BOTH FIGURES ARE NULLABLE AND NEITHER NULL IS AN ERROR TO REPORT. An empty
 * dose box is the state the dialog opens in. A null current is a state the
 * dialog's own select cannot reach, because it offers the six settings the
 * column runs at and nothing else, and it is in the type anyway: `number` cannot
 * say "positive and finite", so a caller holding a parsed form string can hand
 * this a zero and the guard is what the type could not do.
 *
 * `chosen` EMPTY MEANS EVERY PATTERN LAYER, which is `writtenLayers`' rule and
 * not a second one. So the tick list's own empty state means here exactly
 * what it means on the photolitho card, and `betaFlowExposedLayersAll` is the
 * sentence both of them say.
 */
export interface LayoutExposureInput {
  readonly layers: readonly LayoutLayer[];
  readonly chosen: readonly LayerId[];
  readonly doseUcCm2: number | null;
  readonly beamCurrentNa: number | null;
}

export function estimateLayoutExposure({
  layers,
  chosen,
  doseUcCm2,
  beamCurrentNa,
}: LayoutExposureInput): LayoutExposureEstimate {
  // The current before the dose, which is `priceExposure`'s order, and it is
  // the arm that has to exist rather than the arm that has to be first.
  // `estimateExposureTimeFromCharge` divides the charge by the current, so a
  // zero or a blank is not a small figure or a large one: every second it
  // reports is Infinity, `Math.ceil(Infinity / 60)` is Infinity, and a surface
  // that trusted the number would print it as the minutes.
  if (beamCurrentNa === null || !Number.isFinite(beamCurrentNa) || beamCurrentNa <= 0) {
    return { kind: "current_missing" };
  }
  // The dose before the layers, in `priceExposure`'s order and for its reason: a
  // designer with neither a dose nor a layer types the dose in this same dialog
  // either way, so one sentence about one box is what they can act on.
  if (doseUcCm2 === null || !Number.isFinite(doseUcCm2) || doseUcCm2 <= 0) {
    return { kind: "dose_missing" };
  }
  const reservation = reserveExposure({
    layers,
    set: THE_SET,
    exposures: [{ doseUcCm2, layers: chosen.length === 0 ? null : chosen }],
    beamCurrentNa,
  });
  if (reservation.patternLayerCount === 0) return { kind: "no_exposed_layer" };
  return { kind: "estimated", reservation };
}

/**
 * What an e-beam step's own parameters reserve, for the 예상 노광 시간 box beside
 * the step's beam current, or null while any input is missing.
 *
 * `레이어랑 도즈, 빔 전류 고르면 자동으로 예상 노광 시간 보여주면 좋을 듯.`
 * The booking gate's own reading of the step: `exposuresOf` is the reader
 * bookings.ts prices with, every dose group counts, and the figure is
 * `reservedMinutes`, which is the one the booking panel on the same page prints
 * as 예상 노광 시간. The current is the step's, for the calculator's reason: on
 * a commissioned chip the pane locks that box to the slot's, so the two agree
 * there.
 */
export function estimateStepExposure({
  layers,
  plannedParams,
}: {
  readonly layers: readonly LayoutLayer[];
  readonly plannedParams: Readonly<Record<string, unknown>>;
}): ExposureReservation | null {
  const beamCurrentNa = plannedParams.beamCurrentNa;
  if (typeof beamCurrentNa !== "number" || !Number.isFinite(beamCurrentNa) || beamCurrentNa <= 0) {
    return null;
  }
  const exposures = exposuresOf(plannedParams);
  if (exposures.length === 0) return null;
  const reservation = reserveExposure({ layers, set: THE_SET, exposures, beamCurrentNa });
  return reservation.patternLayerCount === 0 ? null : reservation;
}
