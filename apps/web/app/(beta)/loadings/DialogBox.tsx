"use client";

import { useId } from "react";
import { fieldMarkup } from "@/lib/beta/field-markup";
import type { FieldWidth } from "@/lib/beta/field-width";

/**
 * A box in one of the builder's popups.
 *
 * IT HAS NO COMMIT, WHICH IS THE WHOLE DIFFERENCE FROM THE LISTS' BOXES. Those
 * sit on a list with no save button, so each one's change is its write; these
 * sit in a dialog whose 확인 is the write, so leaving one sends nothing and the
 * dialog holds the draft. A box that took an `onCommit` and was passed a no-op
 * would read as a box that saves and happens not to, which is the state somebody
 * eventually "fixes".
 *
 * ITS NAME IS ITS CAPTION, with no row prefix, because a dialog holds one of
 * each: a popup editing chip 3 has one `window` select on it where the list
 * behind it has one per row. That is also why the lists' `PickBox` takes a
 * `name` argument and these do not; the two answer to different rules about
 * what a name has to carry.
 *
 * BOTH GO THROUGH `fieldMarkup`, which is PickBox's own argument: a hand-spelled
 * `<label className="field field-digits">` is a chance to take the class and
 * forget the name, and `field-markup.test.ts` fails that in one place instead of
 * four.
 */

function Box({
  caption,
  width,
  value,
  numeric,
  onType,
}: {
  readonly caption: string;
  readonly width: FieldWidth;
  readonly value: string;
  readonly numeric: boolean;
  readonly onType: (raw: string) => void;
}) {
  const boxId = useId();
  const box = fieldMarkup({ base: boxId, caption, width, drawn: {} });

  return (
    <label className={box.className}>
      <span>{caption}</span>
      <input
        type={numeric ? "number" : "text"}
        step={numeric ? "any" : undefined}
        value={value}
        {...box.control}
        aria-label={caption}
        onChange={(event) => onType(event.target.value)}
      />
    </label>
  );
}

export function TextBox(props: {
  readonly caption: string;
  readonly width: FieldWidth;
  readonly value: string;
  readonly onType: (raw: string) => void;
}) {
  return <Box {...props} numeric={false} />;
}

export function NumberBox(props: {
  readonly caption: string;
  readonly width: FieldWidth;
  readonly value: string;
  readonly onType: (raw: string) => void;
}) {
  return <Box {...props} numeric />;
}
