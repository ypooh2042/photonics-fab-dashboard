/**
 * What an action looks like, derived from what it is for.
 *
 * Nothing on this surface had ever decided what a button's visual weight was
 * supposed to mean, so every call site picked a class by feel. The admin
 * catalog ended up with a filled red button per option, one per row, on a page
 * whose purpose is adding; `스텝 삭제` ended up the same black rectangle as
 * `스텝 복제` beside it. Both follow from the same gap, which is that the
 * appearance was an independent choice rather than a consequence.
 *
 * It is a consequence here. A caller states the facts it already knows and the
 * class falls out.
 *
 * WHAT THE LAYER-3 PASS CHANGED, AND WHY IT IS A THIRD DIMENSION RATHER THAN A
 * WIDER ONE. The table shipped as prominence × tone and the surface drew six
 * silhouettes: those three, the 20px glyph cell, a borderless text control with
 * a caret that two components hand-rolled under two different class names
 * (`.layout-users-toggle` and `.slot-notice-toggle`), each with its own type and
 * only one of them with the caret, and the bar's own chrome pill. Three of the
 * six were therefore reachable only by writing a class name by hand, which is
 * the state the paragraph above says this file exists to end. D31, D70, D89,
 * D120 and D148 in docs/beta-design-debt.md are five readings of that one gap.
 *
 * THE SIXTH IS `.button-dark-utility` AND IT STAYS OUT, deliberately. It is the
 * bar's own pill, worn by the theme toggle and the language toggle and by
 * nothing else, and what it answers is not "how much attention is this action
 * owed" but "this is chrome". A cell for it would be a fourth form serving two
 * controls that never appear in a page's content, which is the count growing
 * for its own sake. It is in the press ladder and in motion.test.ts's MAY_MOVE,
 * so nothing about it is unowned. It is simply not an action on the scale.
 *
 * So `form` is here, and it is a union rather than an axis. A glyph cell has no
 * prominence to pick: twenty pixels cannot be the loudest thing on a screen and
 * should never be asked to be, so the glyph form IS the quiet rung, drawn at
 * 20px instead of at a capsule's 70. A disclosure has neither prominence nor
 * tone, because a control that reveals something takes nothing away. Written as
 * a product those would be cells like `disclosure · primary · danger`, which
 * mean nothing and which a later edit would eventually reach for.
 *
 * WHAT IS DELIBERATELY NOT HERE. D124 asked for a `designation` weight, so that
 * `공정 운영 권한 주기` would stop being the same pearl capsule as
 * `CVD · 담당 지정`. It is not here, because the table already separated those
 * two and both call sites had asked for the wrong cell. A grant appears once per
 * row and `secondary` is "a real action, but not the one the screen is for"; a
 * designation appears once per machine, three times per row, and `quiet` is
 * defined for exactly that. A fourth loudness for one page's one pair is the
 * failure `design-review.md` names when it says the flow editor's five grammars
 * meant four different nothings.
 */

/** How much of the screen's attention this action is owed. */
export type Prominence =
  /** The one thing this screen wants done. At most one per section. */
  | "primary"
  /** A real action, but not the one the screen is for. */
  | "secondary"
  /**
   * An action that repeats once per row, and which has to stay light precisely
   * because it repeats. Sixteen of anything is the loudest thing on a page.
   */
  | "quiet";

/** Whether running it takes something away. */
export type Tone = "neutral" | "danger";

/**
 * Whether the control carries a word, a glyph, or a caret over what it opens.
 *
 * THIS IS THE AXIS D148 FOUND AND MISNAMED. It measured the surface's two
 * delete grammars as splitting by audience, user pages taking a filled red
 * glyph and admin pages a red-outlined pill. The audience was a coincidence of
 * which page's verbs happen to need words: 반려, 중지 and 임시 비밀번호 발급
 * cannot be drawn, and 삭제 beside a chip's name can. Declared, the axis is
 * whether there is room for a label, and the severity question D148 raises
 * underneath it is the prominence ladder doing its job.
 */
export type ActionForm = "labelled" | "glyph" | "disclosure";

/**
 * One cell of the scale.
 *
 * `form` IS REQUIRED ON EVERY ARM AND WAS OPTIONAL ON THIS ONE FOR ABOUT AN
 * HOUR. Leaving it off the labelled arm saved forty-five call sites one word
 * each, and the cost arrived immediately: a union whose discriminant is absent
 * on its common arm narrows on the presence of `prominence` instead, so the
 * first consumer written against the new table, this file's own test sweeping
 * `CELLS` to print each cell, read `cell.prominence` and did not compile. A
 * second reader found it; nothing else could, because vitest does not
 * typecheck and the stylesheet sweep it performs passed.
 *
 * So the word is written out everywhere. `cell.form` is readable without
 * narrowing, `form === "labelled"` narrows in one step, and the illegal
 * combinations stay unwritable: there is no way to spell a glyph with a
 * prominence or a disclosure with a tone.
 */
export interface LabelledWeight {
  readonly form: "labelled";
  readonly prominence: Prominence;
  readonly tone: Tone;
}

/** The 20px cell. The quiet rung at a third the width, so it takes no prominence. */
export interface GlyphWeight {
  readonly form: "glyph";
  readonly tone: Tone;
}

/** A control that opens something in place. Nothing it does can take anything away. */
export interface DisclosureWeight {
  readonly form: "disclosure";
}

export type ActionWeight = LabelledWeight | GlyphWeight | DisclosureWeight;

export const PROMINENCES: readonly Prominence[] = ["primary", "secondary", "quiet"];
export const TONES: readonly Tone[] = ["neutral", "danger"];
export const FORMS: readonly ActionForm[] = ["labelled", "glyph", "disclosure"];

/**
 * Every cell the surface has, which is what the tests sweep and what a reader
 * counts. Nine, in five silhouettes and two inks.
 */
export const CELLS: readonly ActionWeight[] = [
  ...PROMINENCES.flatMap((prominence) =>
    TONES.map((tone) => ({ form: "labelled", prominence, tone }) as const),
  ),
  ...TONES.map((tone) => ({ form: "glyph", tone }) as const),
  { form: "disclosure" },
];

/**
 * The doc's own three button grammars, at its lines 438, 442 and 446. Only the
 * first was in use before unit 9.
 */
const SHAPE: Readonly<Record<Prominence, string>> = {
  primary: "button-primary",
  secondary: "button-secondary-pill",
  quiet: "button-pearl-capsule",
};

/** The glyph cell, which is `SHAPE.quiet` drawn at 20px with no room for a word. */
const GLYPH = "icon-btn";

/**
 * The caret control, which replaces the two class names the surface had been
 * spelling it with. The class carries the caret, the ink, the focus ring and
 * the press; what type it is at is the container's, exactly as `.text-link`
 * already works here, because one of these sits on a record's line of facts and
 * the other stands as a section heading.
 */
const DISCLOSURE = "button-disclosure";

/**
 * Applied on top of a shape, never on its own. design-system.css says why, and
 * says which part of each shape's own accent the hue is spent on: a fill at
 * primary, a border at secondary, ink at quiet and at the glyph.
 *
 * THAT LADDER IS WHY THERE IS NO SECOND DANGER INTENSITY HERE. D148 wants
 * `반려` and `삭제` to stop looking identical and D91 wants a reversible close
 * to stop carrying the loudest mark on its page. Both are the amount of red,
 * and the amount of red is already a function of the prominence, so both are
 * answered by the call site picking the right rung. A `tone` with three members
 * would have had to invent a step below "fill" at primary, and the step below a
 * fill is secondary.
 */
const DANGER = "action-danger";

/**
 * Prominence picks the shape and tone only recolours it, so two actions of one
 * prominence are the same silhouette whatever they do. Returning a shape plus a
 * modifier rather than one class per cell is what holds that: there is no cell
 * a later edit could give a shape of its own without deleting this line.
 */
export function actionClass(weight: ActionWeight): string {
  if (weight.form === "disclosure") return DISCLOSURE;
  const shape = weight.form === "glyph" ? GLYPH : SHAPE[weight.prominence];
  return weight.tone === "danger" ? `${shape} ${DANGER}` : shape;
}
