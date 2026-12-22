/**
 * What may be said about a box, under the box, without being part of its name.
 *
 * A LABELABLE CONTROL WRAPPED IN A `<label>` IS NAMED BY THAT LABEL'S WHOLE
 * TEXT, and every sentence this surface writes under a box sits inside that
 * label. So the sentence joins the name: measured in Chrome's own accessibility
 * tree on `/slots/timetables`, the cadence box answered to
 * `주기 (주) 1은 매주, 2는 격주입니다.` with an empty description, and the same
 * sentence stood after it as a text node. A reader hears it twice.
 *
 * The sentence is a description and not a name, which is what `aria-describedby`
 * is for, and a box whose name is one phrase is also a box a role query can
 * address. The caller keeps drawing the sentence where the stylesheet needs it,
 * because `.beta-root .field > small` takes a direct child of the label and
 * moving the element would change what the eye gets.
 *
 * THE SENTENCE KINDS ARE A CLOSED SET AND THEIR ORDER IS THIS MODULE'S
 * DECISION, not the order a caller happens to write the keys in. A reader hears
 * the descriptions in `aria-describedby` order, so that order has to be the
 * order the sentences are drawn in or the audio and the screen disagree about
 * one box.
 *
 * THE WIRING ITSELF IS NOT HERE AND THAT IS D310. It was a `fieldAria` a label
 * called for its name, beside a second call in field-width.ts for the same
 * label's width, and a form could make one and forget the other. field-markup.ts
 * is the one function a label calls now. What stays here is which sentences a
 * box may say and in what order it is heard saying them.
 */

/**
 * The sentences a label may draw under its box, in the order every caller draws
 * them.
 *
 * `hint` is the standing rule about the box. `problem` is why what is in it is
 * refused. `offer` is an alternative the form found, which is what the free
 * choice box says when the lab turns out to publish the name somebody typed.
 */
export const FIELD_SENTENCES = ["hint", "problem", "offer"] as const;

export type FieldSentence = (typeof FIELD_SENTENCES)[number];
