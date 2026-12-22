import type { BookingBlock } from "./booking-verdict";
import type { StepType } from "./step-registry";
import type { DictKey } from "@/lib/i18n";

/**
 * Where a refused booking is put right, for the refusals that have one such place.
 *
 * The refusal's own rule is in bookings.ts and nothing here judges it again. A
 * refusal about the slot itself, full or out of minutes, answers null: the way
 * on from it is another slot, and the button that picks one is already above
 * the sentence.
 */
export type BookingFix =
  | { readonly kind: "open_prep"; readonly stepId: number }
  | { readonly kind: "open_exposure"; readonly stepId: number }
  | { readonly kind: "add_prep" }
  | { readonly kind: "choose_layout" };

/** What each fix's button says. */
export const BOOKING_FIX_KEYS: Readonly<Record<BookingFix["kind"], DictKey>> = {
  open_prep: "betaBookFixOpenPrep",
  open_exposure: "betaBookFixOpenExposure",
  add_prep: "betaBookFixAddPrep",
  choose_layout: "betaBookFixChooseLayout",
};

/** The least a step has to say to be somewhere a fix can go. */
export interface FixStep {
  readonly id: number;
  readonly position: number;
  readonly stepType: StepType;
}

/** The prep step whose substrate thickness an exposure at `position` is read with, which substrate-thickness-read.ts reads too. */
export function prepBefore<S extends FixStep>(flow: readonly S[], position: number): S | null {
  return flow.findLast((step) => step.stepType === "chip_prep" && step.position < position) ?? null;
}

/** A step whose boxes say something its row does not, and why it was not saved. */
export interface UnsavedStep {
  readonly id: number;
  readonly position: number;
  readonly stepType: StepType;
  /** `held` is a value the server would not store, so nothing was sent; `failed` was sent and refused. */
  readonly why: "held" | "failed";
}

/** What the booking panel says for each, before the step it is about. */
export const UNSAVED_KEYS: Readonly<Record<UnsavedStep["why"], DictKey>> = {
  held: "betaBookUnsavedHeld",
  failed: "betaBookUnsavedFailed",
};

/**
 * The steps whose stored values a booking of `body` is judged by: its own, and
 * the prep step its exposure's substrate thickness is read from.
 */
export function readByBooking<S extends FixStep>(flow: readonly S[], body: readonly S[]): readonly S[] {
  const exposure = body.find((step) => step.stepType === "ebeam_litho");
  const prep = exposure === undefined ? null : prepBefore(flow, exposure.position);
  return prep === null ? body : [prep, ...body];
}

/**
 * The one place to go for this refusal, or null for none.
 *
 * Null as well when that place is the step already open, because its boxes are
 * on the pane the refusal is on and a button there would go nowhere.
 */
export function bookingFixOf(
  block: BookingBlock,
  { flow, body, openStepId }: {
    readonly flow: readonly FixStep[];
    /** The steps this booking covers, whose exposure is what the thickness is asked for. */
    readonly body: readonly FixStep[];
    readonly openStepId: number | null;
  },
): BookingFix | null {
  switch (block.kind) {
    case "layout_missing":
      return { kind: "choose_layout" };
    case "thickness_missing": {
      const exposure = body.find((step) => step.stepType === "ebeam_litho");
      if (exposure === undefined) return null;
      const prep = prepBefore(flow, exposure.position);
      return prep === null ? { kind: "add_prep" } : { kind: "open_prep", stepId: prep.id };
    }
    case "dose_missing":
    case "no_exposed_layer": {
      const exposure = flow.find((step) => step.position === block.position);
      if (exposure === undefined || exposure.id === openStepId) return null;
      return { kind: "open_exposure", stepId: exposure.id };
    }
    default:
      return null;
  }
}
