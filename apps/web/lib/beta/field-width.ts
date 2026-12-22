/**
 * How wide a box is, derived from the value it has to hold.
 *
 * Nothing on this surface had ever decided this, so every box was sized by the
 * column it happened to sit in. Measured on the flow editor at 1440: a 378px
 * box for `3600`, which is 41px of text, and a second 378px box beside it for
 * `1050`. The whole editor spent 2183px on nothing across one step's eight
 * boxes. The owner's complaint was that a form with many boxes feels crude; on
 * this surface the boxes are few and each is too large, which is the same
 * complaint from the other end, because a form of six near-empty slabs reads as
 * unfinished whichever way it got there.
 *
 * The widths themselves are in the stylesheet, as four tokens. They are pixel
 * figures rather than character counts because this site is bilingual and a
 * character is not a width here: `120` and `피라냐` are both three characters
 * and 25px apart, so `ch` would size every Korean box to its latin twin.
 *
 * AND TWO OF THE SIX CARRY NO FIGURE, FOR TWO UNRELATED REASONS. A pixel figure
 * answers "how wide is the widest value", and that question fails in two ways.
 * `catalog` is the value nobody bounded, which is D22: the only cap is a column
 * an admin types into, and that member says what it costs. `widget` is the
 * control the question is not about, which is D331: a checkbox and a file input
 * take their width from the user agent and from a 20px icon cell, and no value
 * is involved at either. The other four are bounded by this repository and each
 * states its figure.
 *
 * AN ABSENT WIDTH USED TO SAY BOTH OF THOSE AND ONE MORE, AND THAT IS D331.
 * `fieldMarkup` took `FieldWidth | null`, and the `null` meant "no box a width
 * could size" in FieldBoxes' tick, the catalog's pairing form, its picture box
 * and the dicing request's file box, while in the signup form, the login form,
 * PasswordField, the catalog's name boxes, its spin curve and the 유의사항 card
 * it meant only that nobody had sized them yet. The docblock on that parameter
 * told the two apart in prose, because the type could not. `widget` is the first
 * meaning as a member; the second is gone, because every box that had merely
 * never been sized now names the width its own value measures.
 *
 * THIS MODULE HANDS OUT NO CLASS AND THAT IS D310. It held a `fieldClass` a
 * label called for its width, beside a second call in field-aria.ts for the
 * same label's name, and a form could make the first and forget the second.
 * field-markup.ts is the one function a label calls now, and the class per
 * width lives there with it. What stays here is what the six widths mean.
 */

/**
 * What a reader does with the value, which is the only thing that sets how much
 * room it needs.
 *
 * Four clusters, because four is what the surface's own values cluster into.
 * Measured in the field's own font, the widest value of each kind on every form
 * here: `6000` at 42px, `MMA/PMMA` at 102px, `JEOL JBX-6300FS (KANC)` at 203px,
 * and a step note somebody typed in anger at 358px. There is no fifth cluster
 * between any two of those, and the one population above the last wraps, which
 * `prose` says.
 *
 * A VALUE THAT LANDS BETWEEN TWO OF THEM TAKES THE WIDER, AND D331 MEASURED THE
 * ONLY ONE. The signup form's 이메일 box holds 255px for
 * `hong.gildong@nano.university.ac.kr`: 52px past the figure `name` was measured
 * from, 103px short of `prose`'s, and 25px past the 230px of glyph room `name`
 * actually leaves. One value is not a cluster, and rounding it down would be a
 * box a reader cannot proofread an address in, which is the whole of what that
 * box is for. `prose` holds it.
 *
 * TWO MEMBERS ARE NOT CLUSTERS AT ALL, so the sentence above still holds and
 * neither is a counterexample to it. D22 separated out `catalog`, which is the
 * value nothing bounds: `code` was two populations wearing one figure and only
 * one of the two has a widest value anybody can measure. D331 separated out
 * `widget`, which is not a value at all.
 *
 * A sentence and a paragraph read like two members and are one. They measure
 * the same width, because a comfortable line is a comfortable line however many
 * of them there are. What separates them is height, and the markup already
 * carries that in the choice between an `input` and a `textarea`, so a fifth
 * member would have been a second spelling of it.
 *
 * A date box has no member of its own either, though it looks like it should.
 * The widest thing it draws is its empty placeholder rather than any value:
 * `yyyy. mm. dd. -- --:--` at 155px under a Korean locale and the en-US form at
 * 154px, against 149px for a filled `2026-12-02T09:00`. Chromium's picker takes
 * 24px more inside the box. That lands it at 179px, inside `name`, which leaves
 * 51px spare and does not scroll its own content in either locale. The browser
 * sets that floor and nothing here can move it.
 */
export type FieldWidth =
  /**
   * A number a person types by hand. Up to five digits and a point.
   *
   * Five and not six, which D28 and D93 asked about from the narrow end and a
   * remeasurement answered from the wide one. The ceiling of this member is not
   * the values sitting in the database, it is each box's own `max()` in
   * step-registry.ts, and the widest of those is `thicknessNm`'s `max(100_000)`.
   * Measured in the box at 1440, `100000` is 59px against the 54px the token
   * leaves, so at its own declared bound this box clips by 5px. It is not a
   * thickness anybody spins: a 100 micron resist is three orders off what this
   * lab coats, and the bound is a sanity check rather than a value. The widest
   * figure a person types here is five characters, `30000` for a spin
   * acceleration, at 45px.
   *
   * So the slack D28 and D93 measured, 43px on a patterning count whose own max
   * is 8 and 38px on a two-digit loading count, is what one shared token costs
   * the two narrowest boxes and not evidence the token is generous. Splitting it
   * buys 38px and spends a right edge on every form that holds both.
   */
  | "digits"
  /**
   * A token out of a fixed vocabulary, recognised rather than read: a layer, a
   * gas, a beam current, a step type, a deposition method.
   *
   * THE VOCABULARY IS THIS REPOSITORY'S, which is the half the first draft of
   * this entry left out and D22 is the bill for. Every value that reaches this
   * member is in `lib/i18n.ts` or is a figure the form itself offers, so the
   * widest of them is known when the stylesheet is written and 176px holds it:
   * measured at 1440, `KANC e-beam` at 110px and `e-beam 노광` at 94px against
   * 129px of glyph room.
   */
  | "code"
  /**
   * An entry out of `step_catalog_options`, whose text is whatever an admin
   * typed into the catalog.
   *
   * IT TAKES NO FIGURE, AND THAT IS THE MEMBER RATHER THAN A GAP IN IT. The
   * column accepts 64 characters and the admin form offers no narrower bound, so
   * the widest value is about 900px of Korean and any pixel token leaves a tail
   * cut off. D22 measured the tail that is already here: a cleaning recipe
   * reading `피라냐 10분 → DI 린스 3회 → N2 블로우 건조 (표준)` is 348px of text
   * in 129px of box, so the form showed `피라냐 10분 → DI 르` with the last glyph
   * sliced and nothing saying it was cut. A substrate was 214px in the same box
   * and a film 233px. Growing the token trades a defect that is certain for one
   * that is merely likely, which is why this member exists instead.
   *
   * So the box takes the measure its own options need and the column is the only
   * cap. WHAT THAT COSTS, SAID OUT LOUD: the box is as wide as the longest
   * option in the catalog even while a short one is chosen, because a select
   * sized to the chosen value would change width under the reader's hand every
   * time they changed it. A long catalog therefore buys legibility with ink, and
   * `drive frame` will read that as the page inking more of its column.
   */
  | "catalog"
  /**
   * Something a person named, or a date. It has to be legible in full.
   *
   * WHAT A PERSON NAMES INCLUDES WHAT THEY CALL THEMSELVES, which is the half
   * D331 added and measured. The account forms' three typed boxes are this
   * member: `크리스토퍼 안데르손` at 135px, `Christopher Andersson` at 167px and
   * a login id of `designer_u10_2026` at 151px, all inside the 230px of glyph
   * room this token leaves.
   *
   * Each of those three has a declared `maxLength` far past its figure, 64, 64
   * and 32, and none of them is the bound this member answers to, for the reason
   * `digits` already states about `max(100_000)`: a 32-character login id is not
   * a login id anybody picks. The bound is a sanity check and the figure is what
   * a person types. Driven against the longest values this repo has ever put in
   * these three boxes, the token still holds them: the stress display name
   * `long-owner-scene.sh` registers measures 190px, a hyphenated latin name
   * 216px and a 22-character login id 192px, all inside 230px.
   */
  | "name"
  /**
   * Words a person wrote. One line or several; the width is the same either way.
   *
   * IT IS ALSO THE WIDEST FIGURE THE SURFACE HAS, so a value whose own ceiling
   * is a column rather than a vocabulary lands here rather than growing a sixth
   * token. D331 measured the four: the signup 이메일 box at 255px, the catalog's
   * 이름 and 영문 이름 boxes at 348px and 305px, the 유의사항 card's
   * 문장에 붙일 것 select at 330px for its widest English option, and a password,
   * which is read back only through its own eye and is bounded at 72 UTF-8 bytes
   * by nothing narrower. Every one of them fits the 454px of glyph room here,
   * and every one of them overruns `name`.
   *
   * A SHORT MEMBER OF ONE OF THOSE POPULATIONS IS NOT THE FIGURE, which the mail
   * box is the case for. A lab address of 21 characters measures 175px and would sit in
   * `name` comfortably; `hong.gildong@nano.university.ac.kr` measures 255px and
   * would not, and a box has to hold the longer of the two or stop being a box
   * somebody proofreads an address in.
   *
   * A VALUE ABOVE THIS TOKEN IS NOT A SIXTH CLUSTER WHERE A TEXTAREA HOLDS IT.
   * The widest stored 유의사항 line is 1018px of text in English and 635px in
   * Korean, and in a `prose` box those are three lines and two of a four-line
   * textarea, which is this member's first sentence working rather than a bound
   * being missed.
   *
   * AND INSIDE A `.form-stack` THIS TOKEN IS THE COLUMN. That shell caps its
   * grid at 420px, so `min(100%, 480px)` resolves to 420 at 1440 and to the
   * viewport below it: measured on `/signup` at 1440 and 400, a `prose` box
   * there is 420px and 352px, the same figures it had before D331 named it. The
   * declaration is still the honest one, because it says what the box would take
   * if the form ever gave it the room, and because it is what stops the next
   * author reading the full column as nobody's decision.
   */
  | "prose"
  /**
   * A control with no box a width is about: a checkbox, and the file boxes.
   *
   * THE FIGURE IS THE CONTROL'S AND NEVER A VALUE'S, which is what makes this a
   * member rather than a missing one. A tick is the square Chromium draws, which
   * `.recipe-check`'s own comment in design-system.css puts at 13px, and the
   * words beside it are a `<span>`, which is also what keeps the stylesheet's
   * `inline-size` rule off it, since that rule takes a direct child. A file input
   * is clipped out of sight by `.file-input` because Chromium's own 파일 선택
   * widget cannot be restyled or translated, and what a reader presses is the
   * 20px `.icon-btn` label in front of it; measured through `drive fields` on the
   * catalog's picture box, the input itself reports a 1px box. Neither width
   * moves when the value does, so neither has a widest value to measure.
   *
   * It therefore carries no token and no class of its own: field-markup.ts gives
   * it the base class alone, which is the full column, and the column is what
   * the label beside the control takes. That is the same markup an absent width
   * produced before D331, so naming this member moved no pixel. What it moved is
   * that nothing else can mean it by accident.
   */
  | "widget";

export const FIELD_WIDTHS: readonly FieldWidth[] = [
  "digits",
  "code",
  "catalog",
  "name",
  "prose",
  "widget",
];

/**
 * The four that state a figure, in the order they state it.
 *
 * Exported because the ordering is a claim worth failing a build over: widths
 * that do not increase are several names for one width. Neither `catalog` nor
 * `widget` is in it and neither can be, which is the whole of what those two
 * members say: one is a value nothing bounds and the other is not a value.
 */
export const MEASURED_FIELD_WIDTHS: readonly FieldWidth[] = ["digits", "code", "name", "prose"];

/**
 * A run of boxes a reader works across.
 *
 * It packs left to right and wraps, rather than dividing the column into equal
 * shares. Equal shares is what put `세정 시간 (s)` and `온도 (°C)` at 378px
 * each, and it does not improve when the boxes shrink: it would leave the
 * second label at the middle of the pane with 300px of nothing in front of it.
 * Packed, a row ends where its boxes end.
 */
export const FIELD_PACK = "field-pack";

/**
 * A box and the single button that consumes it, as one control.
 *
 * It exists for one measured case. The flow editor's move control is a box
 * labelled `스텝` in a row with `이 위치로 이동`, `스텝 복제` and `스텝 삭제`,
 * all four at the same 12px apart, so nothing says which button the box feeds.
 * The width was never the problem there: that box measured 84px for a two-digit
 * position, already snug. The gap was.
 */
export const FIELD_ACTION = "field-action";
