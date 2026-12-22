/**
 * Text that must not break where a break would change what it says.
 *
 * Three things live here. `FACT_SEPARATOR` is what stands between two facts,
 * which is this surface's one declaration of the mark and of what may break
 * around it. `factRun` is a record's run of short facts, as one string that
 * wraps between facts and never inside one. `withUnit` at the bottom is the
 * narrowest, a figure and its unit, which every page composes and most of which
 * never go through a run at all.
 *
 * A NUMBER SEPARATED FROM ITS UNIT IS THE DEFECT THIS EXISTS FOR, and
 * `features/design-review.md` names it as its own first example of a finding
 * that changes what a page means. Measured on a layout card at 1440, 833 and
 * 400 before this: `전체 크기 40.000 × 40.000` ended one line and
 * `mm · 2026-11-23 08:37` began the next, so the page showed a figure with no
 * unit on it. A run joined with a plain `" · "` gives the browser a break
 * opportunity at every space it contains, and the spaces inside a value are
 * the ones that cost something.
 *
 * SO THE SEPARATOR CARRIES THE ONLY BREAK. Every space inside a fact becomes a
 * non-breaking one, and the facts are joined by `FACT_SEPARATOR` below, which
 * is a non-breaking space, the dot, and a plain space. The one place the
 * browser may break is therefore after a `·`, which means a line always ends
 * with a whole fact and the mark that says another follows. That is also the
 * second half of what was wrong: measured across eleven cards, the run ended in
 * a dangling `·` at 1440 and began a line with one at 400, so the same list
 * punctuated itself two ways at two widths.
 *
 * AFTER THE DOT AND NOT BEFORE IT, which is the one choice here and was made
 * the other way first. Breaking in front of the mark starts every continuation
 * line with a `·`, and a second reader read that as a bullet before reading it
 * as a separator. Keeping the mark on the line it ends is the convention a
 * comma and a hyphen already follow.
 *
 * WHAT IT COSTS IS A WORSE BREAK AND NOT AN OVERFLOW, and this paragraph said
 * overflow until unit 186 measured it. `.beta-root` declares
 * `overflow-wrap: anywhere`, which every descendant inherits, so a token wider
 * than its line is broken mid-glyph rather than pushed past the gutter. The
 * `withUnit` docblock below has had that reading all along, so the two
 * paragraphs contradicted each other inside one file.
 *
 * Measured at 400 on a slot booked through the page, a 담당자 display name
 * registered at 27 characters: 246px of fact in the 233.8px cell the booking
 * panel draws a slot's facts into, and 310.5px of the same fact in the 308px
 * line a picker row has. Both come back as two rects for one fact, and `shot`
 * reports `scrollWidth == clientWidth` and an empty `problems` at 1440, 768 and
 * 400 in both themes on each. So the ceiling is legibility and not the gutter,
 * which is why `withUnit` is the narrow form and why a run is `unbroken` per
 * fact and never per line.
 */

/**
 * U+00A0.
 *
 * `String.fromCharCode` AND NOT THE CHARACTER, AND NOT AN ESCAPE EITHER. This
 * line used to hold the raw character under a comment saying it was written as
 * an escape, which is the one thing a reader of this file cannot check: the two
 * spaces are indistinguishable in source, so the comment and the byte could
 * disagree for as long as they did. An escape is not enough on its own, because
 * a formatter or an editor's own normalising can turn `\u00a0` back into the
 * character and nothing in a review would show it. Measured at unit 180: a
 * `Write` of the escape landed as the raw byte. A call is the only spelling
 * whose own text says which character it is.
 *
 * EXPORTED BECAUSE THE GATE CLOSED THE ONLY OTHER WAY TO WRITE ONE. A raw
 * U+00A0 in source is now forbidden by `fact-separator-sites.test.ts`, which is
 * right, and that left `unbroken` on a composed string as the only reachable
 * spelling. `unbroken` rewrites EVERY space it is given, so a caller who wanted
 * one no-break space between a label and its figure was also making the label's
 * own words unbreakable. Measured at unit 189: five of the six call sites that
 * did this hold a label with a space in it, and
 * `betaSlotsDeferredRuns` reads `Runs they went to` in English, so
 * `Runs they went to 3` became one unbreakable token of nineteen characters
 * against `unbroken`'s own stated precondition that short is not decorative.
 * A caller that needs exactly one of these joins on this.
 */
export const NBSP = String.fromCharCode(0xa0);

/**
 * What stands between two facts, wherever this surface puts two facts in a row.
 *
 * ONE DECLARATION BECAUSE IT IS ONE DECISION WITH TWO PARTS, the mark and what
 * may break around it, and it was spelled three times: `factRun` below,
 * unique-names.ts' own `JOIN`, and the text node SlotPickerDialog.tsx renders
 * between a row's facts. `factRun` carried the U+00A0 and the other two a plain
 * U+0020, so one surface's run broke after the mark and another's could break
 * in front of it and begin a line with a `·`. D325 and D326 are that
 * disagreement and the three literals behind it, and they are one row because
 * fixing either alone leaves the decision in three places.
 *
 * HERE AND NOT IN unique-names.ts, WHICH IS WHERE THE SHARING STARTED. That
 * module's comment already said the separator is shared so `nameTail` cannot
 * read one `nameAt` does not write, and the sharing stopped at its edge. It
 * cannot be the home either way round: the declaration needs `NBSP` above it,
 * so putting it there and importing it back would be a cycle. This file owns
 * the break rule, owns the character, and imports nothing.
 *
 * IT IS ALSO WHAT AN ACCESSIBLE NAME IS SPELLED WITH, which is not a second
 * decision. `withUnit` below says a name has no line to break, so the U+00A0
 * protects nothing there and is kept so the name quotes the cell character for
 * character. A separator is that same case one level up: slot-pick-naming.ts
 * builds a picker row's name out of the facts the row draws, and a separator
 * that differed between the two would be a name that no longer holds the
 * visible text, which is WCAG 2.5.3 and is the guarantee that file is built on.
 *
 * THE TRAILING SPACE IS A U+0020 AND NO READER OF THIS LINE CAN SEE THAT. It is
 * the same blindness `NBSP` above is a call rather than a character for, and
 * composing one half leaves the other half unreadable. fact-run.test.ts reads
 * the three code points out instead, so a formatter or an editor that
 * normalised the plain one fails a test rather than passing a review.
 */
export const FACT_SEPARATOR = `${NBSP}· `;

/**
 * One short phrase the browser may not break inside, which is the primitive
 * both of the others are built out of.
 *
 * SHORT IS THE PRECONDITION AND IT IS NOT DECORATIVE. A phrase longer than the
 * line it is on does not stay whole; it is broken somewhere worse, because the
 * whole surface inherits `overflow-wrap: anywhere` from `.beta-root` to stop an
 * unbreakable token running past the gutter. So this is for a figure with its
 * unit and a two-word term of art, and not for a sentence.
 *
 * AND THE THRESHOLD IS THE SLACK LEFT ON THE LINE, NOT THE LINE, which this
 * paragraph had wrong in the direction that reads as safe. Under
 * `overflow-wrap: anywhere` Chromium fills a line greedily and breaks INSIDE a
 * token even when the break opportunity in front of it would have moved the
 * whole token to the next line, where it would have fitted. `break-word` is the
 * value that only breaks inside as a last resort; this surface does not use it.
 *
 * Measured at unit 190 on `/admin/accounts` at 320 in both themes, with the
 * roster's four facts in one `factRun`: `마지막 로그인 2026-11-27 13:28:37`, 211px
 * wide, began at x=124.3 with 172px of its line left and came back `lines: 2`,
 * split mid-glyph through the date, where the next line's full 272px would have
 * held it. The same run's three facts of 90 to 106px are `lines: 1` at every
 * width. So a fact is short enough when it fits whatever is left of the line it
 * lands on, which no author can know; the usable rule is that a fact worth
 * making unbreakable is a small fraction of the narrowest line it will ever sit
 * on. AccountRow.tsx carries the one run on this surface measured to be over
 * that, and joins its long fact with `FACT_SEPARATOR` instead.
 *
 * CONFIRMED ON A BARE PAGE, AND THE SWEEP IS WHY ONE WIDTH PROVES NOTHING. The
 * same four-fact run, the token's own intrinsic width measured with a `nowrap`
 * clone at 215px, boxed at five widths:
 *
 *     box 160  slack  22  a fresh line holds it? no   ->  3 lines
 *     box 200  slack 102  a fresh line holds it? no   ->  2 lines
 *     box 240  slack 185  a fresh line holds it? YES  ->  2 lines
 *     box 272  slack 234  a fresh line holds it? yes  ->  1 line
 *     box 320  slack  30  a fresh line holds it? YES  ->  2 lines
 *
 * 272 is the width where the token lands with 234px of slack and so is never
 * asked to move, and a reading taken only there says the token moves whole. It
 * does not: at 240 and at 320 a fresh line would have held all 215px and
 * Chromium broke mid-glyph anyway. A WIDER BOX CAN BREAK A FACT A NARROWER BOX
 * KEEPS WHOLE, because what decides it is where the token happens to land. So a
 * sweep is the only honest reading of this and a single width is a coin flip.
 */
export function unbroken(text: string): string {
  return text.replaceAll(" ", NBSP);
}

export function factRun(facts: readonly string[]): string {
  return facts.filter((fact) => fact !== "").map(unbroken).join(FACT_SEPARATOR);
}

/**
 * A figure and the unit it is a figure of, as the one thing they are.
 *
 * D177 AND D204, WHICH ARE THE SAME DEFECT SEEN FROM TWO ENDS. D177 measured
 * `180` ending a line and `°C` beginning the next at 400px on the coating page,
 * and `5` / `mTorr` on the etch page. D204 counted seventeen places that print a
 * run of facts and one that was protected. The answer to both is not to protect
 * every run: it is to protect the pair, where the pair is made.
 *
 * SO THIS IS NARROWER THAN `factRun` ABOVE AND IS WHY MOST CALLERS NEED NEITHER.
 * `factRun` makes a whole fact unbreakable, which is right for a layout card,
 * whose longest fact is 200px against a 316px box. It is wrong for a run that
 * outgrows its column: the surface inherits `overflow-wrap: anywhere`, so an
 * unbreakable fact longer than the line is broken mid-word instead, which is a
 * worse break than the space it replaced. A figure and its unit are never long
 * enough to reach that, so this one is safe everywhere.
 *
 * It is also correct SI typography. ISO 80000-1 puts a space between a value and
 * its unit and says the two are not separated across a line.
 *
 * WHAT IT PUTS IN IS U+00A0, AND SOME OF THIS OUTPUT IS AN ACCESSIBLE NAME
 * RATHER THAN A LINE OF TEXT. `slot-naming.ts` spells a slot's unique name out
 * of rungs built here, and that name becomes the `aria-label` of the slot row's
 * two controls. A name has no line to break, so the character protects nothing
 * there; that module's own comment says as much and keeps it so the rung reads
 * character for character like the cell it is quoting.
 *
 * THE TWO READERS OF SUCH A NAME DO NOT HOLD THE SAME BYTES, which is the thing
 * to know before putting this in a string whose only destination is a name.
 * Measured on `/slots` with two e-beam windows of one day, whose names
 * climb to the minutes rung. Chrome's own `Accessibility.getFullAXTree` reports
 * that name with the U+00A0 standing between the figure and the unit, so that
 * is what assistive technology is handed. The verification harness collapses
 * it. `drive buttons` prints the same name with a plain U+0020, and
 * `drive colors` landed on the control whether it was given the U+00A0
 * spelling or the plain one, because `playwright-core` 1.62.1's
 * `normalizeWhiteSpace` is `.replace(/\s+/g, " ")` and JavaScript's `\s`
 * includes U+00A0.
 *
 * So a name carrying this character is NOT a name the harness cannot address,
 * and a report of one is a different defect wearing this file's clothes.
 * `ChoiceField`'s docblock holds the divergence that is real, where the harness
 * joins a `<select>`'s options into the name and Chrome does not.
 */
export function withUnit(figure: string, unit: string): string {
  return unbroken(`${figure} ${unit}`);
}
