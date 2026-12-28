import type { DictKey } from "@/lib/i18n";
import type { BookingSubject } from "./bookings";
import { unbroken, withUnit } from "./fact-run";
import type { MinutesInSlot } from "./slot-deferral";

/**
 * The ticks on the deferral popup, as a set of `pickKey`s, and what 옮기기 sends
 * from them.
 *
 * A SET AND NOT A FLAG PER ROW, because the rows are re-read on every refresh
 * and a tick has to survive by identity rather than by position.
 */
interface Row {
  readonly bookingId: number;
  readonly subject: BookingSubject;
}

/**
 * WHICH BOOKING THIS IS, for the server and for everything a page remembers
 * between two reads of its rows.
 *
 * The number is not enough: a cancelled booking's goes to the next one, so a tick
 * kept by number alone came back on somebody else's work after a refresh.
 */
export function pickKey({ bookingId, subject }: Row): string {
  return `${bookingId}/${subject.kind}/${subject.kind === "step" ? subject.stepId : subject.commissionId}`;
}

export function toggledPick(picked: ReadonlySet<string>, row: Row): ReadonlySet<string> {
  const next = new Set(picked);
  const key = pickKey(row);
  if (!next.delete(key)) next.add(key);
  return next;
}

export function allPicked(rows: readonly Row[], picked: ReadonlySet<string>): boolean {
  return rows.length > 0 && rows.every((row) => picked.has(pickKey(row)));
}

/** 전체 선택: every row, or none once every row is already ticked. */
export function toggledAll(rows: readonly Row[], picked: ReadonlySet<string>): ReadonlySet<string> {
  return allPicked(rows, picked) ? new Set() : new Set(rows.map(pickKey));
}

/**
 * The ticked rows in the rows' own order, which is the order the lab was asked.
 * The server re-reads that order anyway; sending it this way keeps the wire
 * from looking like it means something else.
 */
export function pickedInOrder<T extends Row>(rows: readonly T[], picked: ReadonlySet<string>): readonly T[] {
  return rows.filter((row) => picked.has(pickKey(row)));
}

/** Where 옮기기 sends the ticked rows: one slot's id, the slots ahead in turn, or not chosen yet. */
export type DeferTarget = number | "in-turn" | null;

/** What the select offers, structurally, so this file reads no view type. */
interface Offered {
  readonly inTurn: "machine" | "run" | null;
  readonly slots: readonly { readonly id: number }[];
}

export function firstTarget(offered: Offered): DeferTarget {
  return offered.inTurn === null ? null : "in-turn";
}

/**
 * The choice as it stands against what is offered now.
 *
 * A PICKED SLOT THAT IS NO LONGER OFFERED GOES BACK TO NOT CHOSEN and never to
 * 차례로 넣기, which would send the work somewhere the operator did not say.
 */
export function standingTarget(offered: Offered, chosen: DeferTarget): DeferTarget {
  if (chosen === "in-turn") return firstTarget(offered);
  return offered.slots.some((slot) => slot.id === chosen) ? chosen : null;
}

/** What each offered slot would set aside for each booking, which bookings.ts reads with the command's own functions. */
interface Priced {
  readonly slots: readonly {
    readonly id: number;
    readonly takes: readonly { readonly bookingId: number; readonly minutes: MinutesInSlot }[];
  }[];
}

/**
 * What this booking would hold in the picked slot, or undefined while no one slot
 * is picked. 차례로 넣기 names none: where a booking lands depends on what else
 * is ticked, so a figure here would be a guess.
 */
export function minutesThere(
  offered: Priced,
  target: DeferTarget,
  bookingId: number,
): MinutesInSlot | undefined {
  return offered.slots
    .find((slot) => slot.id === target)
    ?.takes.find((take) => take.bookingId === bookingId)?.minutes;
}

/** `7 분`, or `7 분 → 17 분` where the picked slot changes it. Null where the booking holds no minutes. */
export function minutesLine(
  now: number | null,
  there: MinutesInSlot | undefined,
  t: (key: DictKey) => string,
): string | null {
  if (now === null) return null;
  const held = withUnit(String(now), t("betaSlotsMinutes"));
  if (there === undefined || there === null || there === now) return held;
  const next =
    there === "unpriceable"
      ? t("betaSlotsDeferUnpriceable")
      : withUnit(String(there), t("betaSlotsMinutes"));
  return unbroken(`${held} → ${next}`);
}
