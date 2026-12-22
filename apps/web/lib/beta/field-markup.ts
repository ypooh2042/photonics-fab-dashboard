import { FIELD_SENTENCES, type FieldSentence } from "./field-aria";
import type { FieldWidth } from "./field-width";

/**
 * Everything one box's markup is, in one answer: how wide the box is, what the
 * control is called, what is said about it, and the ids those sentences wear.
 *
 * ONE FUNCTION BECAUSE IT IS ONE ELEMENT. The width went on the `<label>` and
 * the name went on the control inside it, and they came out of two modules
 * through two calls. A form could make the first and forget the second, and the
 * label it then drew folded the sentence under the box into the box's own
 * accessible name. D234 corrected fourteen such labels and eleven of them had
 * been measured in Chrome's own accessibility tree saying their sentence twice,
 * once as the name and once as the text after it; D310 is the rest of that row.
 * Nothing caught the half call. Each half type-checks, lints, and screenshots
 * correctly on its own.
 *
 * WHY THIS IS SHARED RATHER THAN FOUR LINES PER FORM. Eighteen labels across
 * nine files draw a sentence and the decision is the same one every time. The
 * two halves have to agree about an id that exists in exactly one place, so a
 * form that copies the pattern and spells the id differently has a
 * `describedby` pointing at nothing, which no gate in this repository caught and
 * no screenshot shows.
 *
 * THE TWO VOCABULARIES ARE STILL THEIR OWN MODULES. field-width.ts says what
 * the six widths mean and what each one was measured from; field-aria.ts says
 * which sentences a box may draw and why their order is not the caller's. They
 * are two long measurement records about two different things, and neither is a
 * thing a label calls. This is what a label calls.
 */

/**
 * The whole class per width, `field` included, so no call site spells the base
 * class beside the width and none can get one without the other.
 *
 * Here and not beside the `FieldWidth` members, because a class name is an
 * answer about markup and a width exported with its class is the second entry
 * point this module exists to remove.
 *
 * THE BASE CLASS IS SPELLED SIX TIMES AND USED TO BE CONCATENATED ONCE, which
 * D331 traded deliberately. `widget` is the base class alone, so a table of
 * modifiers needs a row that is empty and a reader at the call site then meets
 * `field ` with a space on the end, or a branch, or a null the member exists to
 * have deleted. Six adjacent literals in one table are checkable by eye and
 * field-markup.test.ts sweeps every one of them for the `field` in front; the
 * composition that is gone is the one no call site could see.
 */
const WIDTH_CLASS: Readonly<Record<FieldWidth, string>> = {
  digits: "field field-digits",
  code: "field field-code",
  catalog: "field field-catalog",
  name: "field field-name",
  prose: "field field-prose",
  widget: "field",
};

export interface FieldMarkup {
  /** On the element that wraps the box, which is the `<label>` wherever the label wraps its control. */
  readonly className: string;
  /**
   * Spread onto the labelable control.
   *
   * Empty when the label draws no sentence, because such a label is already
   * correct: its whole text is the box's name and there is nothing to split
   * out. Writing the name explicitly there would be a second spelling of the
   * caption with nothing keeping the two the same.
   *
   * SO EVERY CALL SITE SPREADS IT AND MOST OF THEM SPREAD NOTHING, which is
   * what lets the sweep in field-markup.test.ts gate on the spread rather than
   * on finding the sentence. A sentence added to a form later fills this in
   * without its author touching the control at all.
   */
  readonly control: {
    readonly "aria-label"?: string;
    readonly "aria-describedby"?: string;
  };
  /**
   * The id to put on each sentence element, whether or not this render draws
   * it. Always a string, so a call site reads `box.id.hint` with no branch of
   * its own, and a sentence that is not being drawn is simply absent from
   * `aria-describedby`.
   */
  readonly id: Readonly<Record<FieldSentence, string>>;
}

export function fieldMarkup(box: {
  /**
   * An id unique to this one box. `useId()` per component, suffixed with the
   * box's own key where a component draws several.
   *
   * Asked for even where nothing is drawn, so that one call shape covers every
   * box on the surface and a form that grows a sentence needs no new hook. The
   * ids are built either way and cost nothing unwritten.
   */
  readonly base: string;
  /** The box's caption, which is the whole of its name. */
  readonly caption: string;
  /**
   * How wide the box is. Every member states one answer and `widget` states
   * that the control has no box a width is about.
   *
   * IT TOOK `FieldWidth | null` UNTIL D331 AND THE `null` MEANT TWO THINGS. It
   * was the honest answer for a checkbox or a file box, whose width is the
   * control's own; it was also what the signup form, the login form, the
   * catalog's name boxes and the 유의사항 card held, and there it said only that
   * nobody had sized them yet. The docblock that stood here told the two apart
   * in prose, which is a thing a reader can skip and a compiler cannot read.
   * field-width.ts's `widget` member is the first meaning said in the type, and
   * the second has no spelling left: a box with no width to state cannot be
   * written any more.
   */
  readonly width: FieldWidth;
  /** Which sentences this render puts in the label. `{}` is a box that says nothing, which is an answer rather than an omission. */
  readonly drawn: Readonly<Partial<Record<FieldSentence, boolean>>>;
}): FieldMarkup {
  const id = Object.fromEntries(
    FIELD_SENTENCES.map((sentence) => [sentence, `${box.base}-${sentence}`]),
  ) as Record<FieldSentence, string>;
  const described = FIELD_SENTENCES.filter((sentence) => box.drawn[sentence] === true).map(
    (sentence) => id[sentence],
  );
  const className = WIDTH_CLASS[box.width];
  return described.length === 0
    ? { className, control: {}, id }
    : {
        className,
        control: { "aria-label": box.caption, "aria-describedby": described.join(" ") },
        id,
      };
}
