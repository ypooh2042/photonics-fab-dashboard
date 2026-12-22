import type { SlotRations } from "./booking-verdict";

/**
 * What an answer about a slot was read off, and whether it still is.
 *
 * Three things and not the boxes alone. A box that was saved once goes on
 * showing what was typed after another page has changed the row, and a slot can
 * be put at another current while it stays in the list. Either way the panel kept
 * a cleared verdict for 15 minutes on screen and the press under it booked 27.
 *
 * This is about what the panel shows. That no booking takes other minutes than
 * the ones shown is bookSubject's to hold, in bookings.ts.
 */

/** The values a booking is judged by, each side in one string to compare. */
export interface BookingReads {
  /** As the boxes hold them. */
  readonly boxes: string;
  /** As the page last read them off the rows. */
  readonly rows: string;
}

export interface VerdictGround extends BookingReads {
  readonly slot: string;
}

/** The facts of a slot a verdict turns on. Not what it has left, which every other booking moves and the booking itself checks again. */
export function slotFacts(
  slot:
    | {
        readonly when: string;
        readonly beamCurrentNa: number | null;
        readonly chipSquareMm: number | null;
        readonly hasRequirements: boolean;
        readonly rations: SlotRations;
      }
    | undefined,
): string {
  return slot === undefined
    ? ""
    : JSON.stringify([
        slot.when,
        slot.beamCurrentNa,
        slot.chipSquareMm,
        slot.hasRequirements,
        slot.rations.kind === "minutes" ? slot.rations.durationMinutes : null,
      ]);
}

/**
 * A row may move to what the boxes say and nowhere else: that is the refresh
 * after the save the question itself waited for, and withdrawing on it would take
 * away every verdict asked for right after typing.
 */
export function stillStands(judged: VerdictGround | null, now: VerdictGround): boolean {
  return (
    judged !== null &&
    judged.boxes === now.boxes &&
    judged.slot === now.slot &&
    (now.rows === judged.rows || now.rows === now.boxes)
  );
}
