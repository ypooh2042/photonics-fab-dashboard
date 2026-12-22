/**
 * What a record is made of, and where each part stands.
 *
 * WHAT THIS FILE USED TO SAY, AND WHY IT WAS THE WRONG QUESTION. It offered a
 * caller two densities, `row` and `card`, and asked them to pick by reading one
 * record: a name and a few short facts was a row, a paragraph or a picture was a
 * card. D73 measured what the two actually drew. `.record-card` was a top rule
 * and block padding; `.record-row` was a top rule, block padding and three
 * tracks. No fill, no border, no shadow on either. The choice the file agonised
 * over had no visible consequence beyond which way the head ran, and the rule it
 * stated was a rule about something else.
 *
 * Because what it tested, prose, is not a property of the head at all. A row
 * already carries prose: everything in a record past its name, its facts and its
 * controls takes the full measure on a line of its own, which is how a chip's
 * spine, a spin curve and a layout's flow list already render inside rows. So a
 * card was never a record with prose in it. A card was a record whose head had
 * stopped sharing a line, and nothing in the file said when that should happen.
 *
 * A4 is the same gap seen from the call site. `.record-card` as a direct child
 * of `.record-list` lands one per grid cell, so three cards stood in three
 * columns and a record's button sat 400px below its own name, and the type
 * offered both densities as equals so no caller could know.
 *
 * THE FOUR PARTS. A record is a name, the few short facts that follow from it,
 * the controls that act on it, and anything else it has to say. The first three
 * have names here because they take tracks. The fourth has none and must not get
 * one: it is the default, so a chart, a memo, a preview, a nested list, a spine
 * and a disclosure all take the full measure without a caller asking. Two of the
 * four are optional and both absences are real. D14's catalog entry has no facts
 * and D73's slot has no controls.
 *
 * WHEN THE HEAD SHARES A LINE, which is the input D73 says this file never had.
 * It is the width, and the caller does not know it: D62 records the panel that
 * holds a slot swinging between 352px and 785px, and at 1440 this tree measures
 * the narrow end of that, 354px inside a 1392px column. The container
 * knows it, and on this surface the container already says so by what it is. A
 * record standing in a `.record-list` shares that list's tracks, so every
 * record's control lands at one x and the gap a short name leaves is the width
 * of its longest sibling. A record standing anywhere else has no sibling to line
 * up with, so its head stacks.
 *
 * THE EVIDENCE IS THE MARKUP THAT WAS ALREADY THERE, and it is weaker than the
 * first draft of this paragraph claimed. That draft said the rule was measured
 * rather than chosen and then, two sentences later, that being in a list is
 * what makes a record lined, which is the rule restating itself as its own
 * proof. A second reader caught it.
 *
 * What was actually observed, by reading all eighteen call sites on the commit
 * before this one: every record that asked for `row` and got a lined head was
 * a direct child of a `.record-list` (the chips, the catalog's sections and
 * their options, the steps reference, the accounts, the layout rows, a held
 * flow's steps), and every record that asked for `card` stood somewhere else (a
 * slot card, a shelf card, a notice section and its lines, the flow editor's
 * step footer). Two call sites asked for `row` from outside a `.record-list`,
 * both of them picker rows in a dialog, and both already carried a
 * hand-written override putting them back to one column. So the correspondence
 * held for sixteen of eighteen and the two exceptions were already paying to
 * opt out; this rule absorbs them and deletes their override.
 *
 * From here it is a definition rather than an observation, and that is the
 * point: A4 cannot happen again, because being in the list is now what makes a
 * record lined.
 *
 * A container query was the other way to write this and is not here. The one
 * record whose container is narrow while the window is wide is the slot card,
 * and it is already named by its container; `container-type` on `.record-list`
 * would put `contain: layout` on the parent of a subgrid, which is an
 * interaction this surface has never tested. It is worth taking when a
 * `.record-list` first appears inside a panel that resizes.
 */

/** One record. The stylesheet decides whether its head lines up, from where it stands. */
export const RECORD = "record";

/**
 * The run of records the tracks are shared across.
 *
 * It exists because the alternative is a sawtooth. A name column sized to each
 * name puts every control at a different x, which is true per row and wrong
 * down a page: sixteen catalog options came out as a zigzag nobody could
 * measure one row at a time. Sized to the longest name in the list instead, the
 * controls share one x and the gap a short name leaves is the width of its
 * longest sibling, which is a gap the list itself explains.
 */
export const RECORD_LIST = "record-list";

/**
 * A record nested inside another record, which is how a catalog's options sit
 * under the catalog. It indents and takes a rule on its leading edge instead of
 * a second hairline across the top, so the nesting is the hierarchy rather than
 * something a heading has to assert.
 */
export const NESTED_RECORD = `${RECORD} record-nested`;

/**
 * What the record is called.
 *
 * It takes a class rather than being the first child, which is what the
 * stylesheet used to test. Position was load-bearing for exactly one of the
 * three parts and nothing said so, so `LayoutName` had to wrap itself in a
 * spare `<div>` to stop its own button run being read as the record's controls,
 * and a record that opens a form in place of its name had no way to say that
 * the form is not a name.
 */
export const RECORD_NAME = "record-name";

/**
 * A record's few short facts, between its name and its controls.
 *
 * The middle track rather than a line of its own, because a date or a step
 * count is what the width buys: it is the thing that fills the space an aligned
 * control opens up, and on its own line it costs a row twice its height.
 */
export const RECORD_FACTS = "record-facts";

/**
 * The controls that act on this one record, which belong on its name's line.
 *
 * Distinct from `.record-actions`, which is any run of buttons: a form's submit
 * and cancel, a confirmation box with the phrase it asks you to type. Those
 * must stay where they were written, under the warning that explains them.
 *
 * One class meant all three, so the stylesheet had to tell them apart by
 * sibling position, and two comments existed only to warn a reader not to
 * reorder the JSX. The position is no longer load-bearing and the comments are
 * gone.
 */
export const RECORD_CONTROLS = "record-controls";
