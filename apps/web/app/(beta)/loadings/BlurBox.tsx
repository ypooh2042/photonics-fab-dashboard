"use client";

import { useId } from "react";
import { fieldMarkup } from "@/lib/beta/field-markup";
import type { FieldWidth } from "@/lib/beta/field-width";

/**
 * A box on one of the builder's lists.
 *
 * THE FILE IS NAMED FOR A BOX IT NO LONGER HOLDS. It held the text box that
 * committed as the reader left it, and the draft hook beside it, until BatchBar's
 * name box moved into the popup behind the pen and left them with no caller.
 * What stays is the select and the rule about its name, which every list on the
 * builder still uses.
 */

/**
 * WHAT A ROW'S BOX IS CALLED, SAID TWICE BECAUSE A READER AND A NAME WALK NEED
 * DIFFERENT THINGS.
 *
 * Every box on these lists needs an accessible name nothing else on the page
 * answers to, because four chips carry four `window` selects and a harness, a
 * screen reader and a `getByRole` query all take the first match otherwise.
 * That is what the old `window 2` captions were for, and drawing them was the
 * defect: a sighted reader already knows which row they are standing in, so the
 * number is the one part of the name they do not need.
 *
 * So `caption` is what the row draws and `name` is what the control answers to.
 * The name carries the caption inside it, which is WCAG 2.5.3, and nothing else
 * on the row changes under typing: a chip's row ordinal and a Job's own
 * read-only `Job1` are both stable where the chip's own name box is not.
 */
function nameOf(caption: string, name: string | undefined): string {
  return name ?? caption;
}

/**
 * A box that picks out of a fixed run of answers, which on this screen is always
 * the equipment's own vocabulary: a cassette, a window letter, a Batch.
 *
 * IT IS A COMPONENT BECAUSE EVERY ONE OF THEM MUST GO THROUGH `fieldMarkup`, and
 * five hand-spelled `<label className="field field-code">` runs is five chances
 * to take a class and forget the name. `field-markup.test.ts` fails a branch for
 * either, and it fails this one in one place instead of five.
 *
 * ITS CHANGE IS THE COMMIT. There is nothing to leave: `set_cassette`,
 * `set_job_window` and `edit_chip`'s window all take the answer whole, so a
 * select has no half-typed state a draft would be for.
 */
export function PickBox({
  caption,
  drawCaption,
  name,
  width,
  value,
  disabled,
  options,
  onPick,
}: {
  readonly caption: string;
  /**
   * Whether the row draws the caption in front of the box. Default true, which
   * is every box on these lists but one.
   *
   * THE ONE IS THE Batch SELECT AND THE OWNER TOOK ITS WORD OFF.
   * `맨 위에 Batch 콤보박스 옆에 Batch 문구 이건 없애도 될것같고.` A caption earns
   * its track by saying what the box holds that the box cannot; this one's
   * options ARE the Batch names, so the word `Batch` beside a box already
   * reading `P/Q 2인치 리허설` is the only thing on that line a reader learns
   * nothing from.
   *
   * IT DOES NOT TOUCH THE NAME. `nameOf` still feeds the select's own
   * `aria-label`, so a keyboard reader is told what the box is and a name walk
   * still finds it; what goes is the drawn `<span>` and the grid track it held.
   * The two were one thing before this file split them, and this is the split
   * being used.
   */
  readonly drawCaption?: boolean;
  /** What the control answers to, which carries the row. Defaults to the caption. */
  readonly name?: string;
  readonly width: FieldWidth;
  readonly value: string;
  readonly disabled?: boolean;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onPick: (value: string) => void;
}) {
  const boxId = useId();
  const box = fieldMarkup({ base: boxId, caption: nameOf(caption, name), width, drawn: {} });

  return (
    <label className={box.className}>
      {drawCaption === false ? null : <span>{caption}</span>}
      <select
        /* The explicit name FieldBoxes' own `pick` branch carries. On these
           lists it is also the only thing telling four `window` selects apart,
           since the drawn caption is the same word on every row. */
        aria-label={nameOf(caption, name)}
        disabled={disabled === true}
        value={value}
        {...box.control}
        onChange={(event) => onPick(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
