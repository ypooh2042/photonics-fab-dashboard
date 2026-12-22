"use client";

import type { LayoutPick, LayoutPickRow } from "@/lib/beta/layout-pick";
import { RECORD } from "@/lib/beta/record-shape";
import { uniqueNames } from "@/lib/beta/unique-names";

/**
 * The rows a layout is picked from, which both layout popups draw: the chip
 * page's 레이아웃 변경 and the listing's 공정 복제.
 *
 * One list for both, because the second popup was asked for as the first one's
 * choice moved earlier (`아예 여기 팝업에서 레이아웃 고르게 하는걸로 하자`), and
 * two copies of the rows would be two answers to which layouts may be picked.
 * `layoutPickRows` decides what is on offer; this draws it and refuses a
 * blocked row.
 */
export default function LayoutPickList({
  rows,
  pending,
  onPick,
}: {
  readonly rows: readonly LayoutPickRow[];
  readonly pending: LayoutPick;
  readonly onPick: (pick: LayoutPick) => void;
}) {
  const named = uniqueNames(
    rows.map((row) => ({ key: String(row.pick), facts: [row.label], row })),
  );

  return (
    <ul className="slot-pick-dialog-list">
      {named.map(({ row, name }) => (
        <li key={name} className={RECORD} data-chosen={row.pick === pending} data-blocked={row.blocked}>
          {/* `aria-pressed` and not `aria-expanded`, which is what the slot
              rows carry: a window's conditions open under its name and a
              layout's name is the whole row, so there is nothing here for an
              expanded state to be about. */}
          <button
            type="button"
            className="slot-pick-row-name"
            aria-pressed={row.pick === pending}
            aria-disabled={row.blocked || undefined}
            aria-label={name}
            onClick={() => {
              if (row.blocked) return;
              onPick(row.pick);
            }}
          >
            {row.label}
          </button>
        </li>
      ))}
    </ul>
  );
}
