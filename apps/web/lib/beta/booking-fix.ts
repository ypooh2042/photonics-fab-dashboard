import type { BookingBlock } from "./booking-verdict";
import { blocksOf } from "./flow-blocks";
import { progressOf } from "./flow-progress";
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
  /** A block position, which is what add_step takes. */
  | { readonly kind: "add_prep"; readonly atPosition: number }
  | { readonly kind: "choose_layout" };

/** Why the one thing that would put a refusal right cannot be done from here, which is said in place of a button. */
export type BookingDeadEnd =
  | { readonly kind: "prep_behind_done" }
  | { readonly kind: "flow_full" };

export type BookingWayOn = BookingFix | BookingDeadEnd;

export const BOOKING_DEAD_END_KEYS: Readonly<Record<BookingDeadEnd["kind"], DictKey>> = {
  prep_behind_done: "betaBookPrepBehindDone",
  flow_full: "betaBookFlowFull",
};

export function isDeadEnd(way: BookingWayOn): way is BookingDeadEnd {
  return way.kind in BOOKING_DEAD_END_KEYS;
}

/**
 * A flow longer than this is a mistake rather than a recipe. The number is a
 * ceiling on a page's size, not a statement about this lab's processes: the
 * longest flow anybody has described here is in the twenties.
 *
 * Here and not in flows.ts, which refuses an add past it, because the button
 * that adds one is drawn in the browser and flows.ts reads the database.
 */
export const MAX_FLOW_STEPS = 200;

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
  readonly commissionId: number | null;
  readonly done: boolean;
}

/** The prep step whose substrate thickness an exposure at `position` is read with, which substrate-thickness-read.ts reads too. */
export function prepBefore<S extends FixStep>(flow: readonly S[], position: number): S | null {
  return flow.filter((step) => step.stepType === "chip_prep" && step.position < position).at(-1) ?? null;
}

/**
 * Where a prep step the flow lacks goes in, so that the exposure of `body` is
 * read with it and nothing already done is undone.
 *
 * BEHIND WHAT IS DONE. A new step is not done, and a flow's progress is the run
 * of done steps from the front, so one put before a finished step set the flow
 * back to there, and the next step marked done cleared the marks behind it. With
 * nothing done that is the front of the flow.
 *
 * Before the body as well, because a prep behind the exposure is not read. Where
 * a step of the body is done already the two leave no place, and nothing is
 * added. Nothing is added to a full flow either.
 */
function placeForPrep(flow: readonly FixStep[], body: readonly FixStep[]): BookingWayOn {
  if (flow.length >= MAX_FLOW_STEPS) return { kind: "flow_full" };
  const blocks = blocksOf(flow);
  const { doneThrough } = progressOf(flow);
  const begun = blocks.filter((block) => block.members.some((step) => step.position <= doneThrough)).length;
  const bodyAt = blocks.findIndex((block) => block.members.some((step) => step.id === body[0]?.id));
  return begun > bodyAt ? { kind: "prep_behind_done" } : { kind: "add_prep", atPosition: begun + 1 };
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

/** The step of a body that is exposed, or null for a body that is one standalone step. */
export function exposureIn<S extends FixStep>(body: readonly S[]): S | null {
  return body.find((step) => step.stepType === "ebeam_litho") ?? null;
}

/**
 * The steps whose stored values a booking of `body` is judged by: its own, and
 * the prep step its exposure's substrate thickness is read from.
 */
export function readByBooking<S extends FixStep>(flow: readonly S[], body: readonly S[]): readonly S[] {
  const exposure = exposureIn(body);
  const prep = exposure === null ? null : prepBefore(flow, exposure.position);
  return prep === null ? body : [prep, ...body];
}

/**
 * The one place to go for this refusal, or null for none.
 *
 * Null as well when that place is the step already open, because its boxes are
 * on the pane the refusal is on and a button there would go nowhere.
 *
 * THE EXPOSURE IS THE BODY'S OWN AND NEVER THE STEP AT `block.position`. That is
 * where it stood when the slot was judged, and a step moved since has put
 * another one there: the button opened the etch.
 */
export function bookingFixOf(
  block: BookingBlock,
  { flow, body, openStepId }: {
    readonly flow: readonly FixStep[];
    /** The steps this booking covers, whose exposure is what a dose, a layer and the thickness are asked for. */
    readonly body: readonly FixStep[];
    readonly openStepId: number | null;
  },
): BookingWayOn | null {
  switch (block.kind) {
    case "layout_missing":
      return { kind: "choose_layout" };
    case "thickness_missing": {
      const exposure = exposureIn(body);
      if (exposure === null) return null;
      const prep = prepBefore(flow, exposure.position);
      return prep === null ? placeForPrep(flow, body) : { kind: "open_prep", stepId: prep.id };
    }
    case "dose_missing":
    case "no_exposed_layer": {
      const exposure = exposureIn(body);
      if (exposure === null || exposure.id === openStepId) return null;
      return { kind: "open_exposure", stepId: exposure.id };
    }
    default:
      return null;
  }
}
