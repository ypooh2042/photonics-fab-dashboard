"use client";

/**
 * The grip that moves one row of one of the builder's three lists.
 *
 * THE HANDLE IS NEVER DISABLED, AND MEASURING IT IS WHAT SAID SO. It carried
 * `disabled={!editable}` and the comment beside it already claimed it did not,
 * which is the shape of a rule written down and not kept. `editable` falls for
 * the width of every write, so the focused handle went disabled mid-move and the
 * browser dropped focus to the body: measured, two ArrowDown presses on one
 * handle moved the pattern one position, because the second press reached
 * nothing. `useListReorder` checks `editable` itself on both the pointer path and
 * the key path, so the attribute was buying only that. FlowEditor's handle is
 * never disabled for the same reason and says so.
 *
 * IT CARRIES ITS OWN ROW NUMBER, which is how `useListReorder` knows what a press
 * moves. The hook used to hand each row a closure over its index and the React
 * Compiler's `react-hooks/refs` refused the call, so the index travels through the
 * DOM instead: one set of handlers for the whole list, and the row they act on
 * read off `event.currentTarget`.
 *
 * ITS NAME CARRIES THE ROW'S SUBJECT, because three handles answering to one name
 * are three controls nothing can drive apart and the glyph is text no screen
 * reader reads out. On the pattern list the subject is the letter, which moves
 * with the pattern, which is the point: the letter IS the name.
 */
export default function ReorderHandle({
  index,
  name,
  dragging,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
  onKeyDown,
}: {
  readonly index: number;
  readonly name: string;
  readonly dragging: boolean;
  readonly onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  readonly onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => void;
  readonly onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => void;
  readonly onPointerCancel: () => void;
  readonly onLostPointerCapture: () => void;
  readonly onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className="step-grip"
      aria-label={name}
      data-reorder-index={index}
      data-dragging={dragging ? "true" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      onKeyDown={onKeyDown}
    >
      {"⠿"}
    </button>
  );
}
