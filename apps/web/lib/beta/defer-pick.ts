/**
 * The ticks on the deferral popup, as a set of booking ids, and what 옮기기
 * sends from them.
 *
 * A SET AND NOT A FLAG PER ROW, because the rows are re-read on every refresh
 * and a tick has to survive by identity rather than by position.
 */
interface Row {
  readonly bookingId: number;
}

export function toggledPick(picked: ReadonlySet<number>, bookingId: number): ReadonlySet<number> {
  const next = new Set(picked);
  if (!next.delete(bookingId)) next.add(bookingId);
  return next;
}

export function allPicked(rows: readonly Row[], picked: ReadonlySet<number>): boolean {
  return rows.length > 0 && rows.every((row) => picked.has(row.bookingId));
}

/** 전체 선택: every row, or none once every row is already ticked. */
export function toggledAll(rows: readonly Row[], picked: ReadonlySet<number>): ReadonlySet<number> {
  return allPicked(rows, picked) ? new Set() : new Set(rows.map((row) => row.bookingId));
}

/**
 * The ticked rows in the rows' own order, which is the order the lab was asked.
 * The server re-reads that order anyway; sending it this way keeps the wire
 * from looking like it means something else.
 */
export function pickedInOrder(rows: readonly Row[], picked: ReadonlySet<number>): number[] {
  return rows.filter((row) => picked.has(row.bookingId)).map((row) => row.bookingId);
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
