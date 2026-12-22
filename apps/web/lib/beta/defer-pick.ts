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
