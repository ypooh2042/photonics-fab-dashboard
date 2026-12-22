import { choiceSchema, type Choice } from "./choice";
import { MEASURED_STEP_PARAMS } from "./measured-fields";
import { PLANNED_STEP_PARAMS, type StepType } from "./step-registry";
import type { PostFailure } from "./client";

/**
 * Where one step's edit stands, which the flow editor has to know before it
 * queues anything and the detail pane has to know before it says a word.
 *
 * It is here rather than inside the editor because the two halves of it are
 * answered by the server's own schemas, and a copy of those rules written out
 * in a component is a copy that drifts the next time a bound moves.
 */

/**
 * One step's edit as the server would receive it: what a save would store, not
 * what the boxes hold.
 *
 * Structural rather than the pane's own `Draft`, so this module stays free of
 * the component that builds one. The note is left out because nothing refuses a
 * note.
 */
export interface StepWrite {
  readonly params: Readonly<Record<string, unknown>>;
  readonly materials: Readonly<Record<string, Choice>>;
  /** What was measured, held to MEASURED_STEP_PARAMS because setStep parses it with that one. */
  readonly actual?: Readonly<Record<string, unknown>>;
}

/**
 * Where one step's edit stands with the server.
 *
 * Absent is the fourth state, and it is the one a step starts in: nobody has
 * typed into it this session. That is absence rather than a member because the
 * other half of a step's save state is `isDirty`, which is derived from the
 * edit against the row and stored nowhere; a member called `idle` would be a
 * second place for "nothing to report" to be written down and kept in step
 * with the first.
 *
 * `saved` is here and `idle` is not, which looks like the same thing and is
 * not. The pane says 저장됨 for a write that landed and says nothing at all on
 * a step nobody has touched, and those two are indistinguishable from the
 * draft, because both of them have an edit that equals the row. It is also
 * what covers the moment after a write lands and before the refresh does,
 * where the stale props still read dirty.
 *
 * `saving` carries nothing. What is in flight is held by the closure that sent
 * it, which is the only reader that needs it, and a copy here would be a value
 * every landing has to remember to clear.
 */
export type SaveState =
  | { readonly kind: "saving" }
  | { readonly kind: "saved" }
  | { readonly kind: "failed"; readonly failure: PostFailure };

/**
 * What the line under the detail pane's form is about, as one value.
 *
 * SIX STATES, AND `held` IS THE ONE THIS NAMES. It used to share a word with
 * `waiting`, and that word was 저장 대기: a sentence promising a write that
 * nothing had queued, said over boxes the server would have refused. Autosave
 * fires on a pause in the middle of typing, so half-filled boxes are the
 * ordinary state of this form rather than a mistake, and the pane has to be
 * able to say that it is not sending them.
 *
 * `quiet` and `failed` are both silence on that line and are still two states.
 * A refusal has a notice of its own above the form carrying the server's
 * sentence, and repeating a word for it beside the form would be the same fact
 * in two places; an untouched step has nothing to report at all.
 */
export type EditStanding = "quiet" | "held" | "waiting" | "saving" | "saved" | "failed";

/**
 * Whether the server would store this edit, asked with the schemas the server
 * asks with.
 *
 * THE AUTHORITY IS THE REGISTRY AND NOT A LIST OF CONDITIONS. The pane used to
 * compute four predicates of its own and hand them to a button's `disabled`,
 * and they were never complete: nothing checked a bound, and an exposure
 * layer's dose and a stale stored row were outside all four. More to the point
 * the timer never read them, so every one of those edits was posted and refused
 * 800 ms after the designer stopped typing. PLANNED_STEP_PARAMS and
 * MEASURED_STEP_PARAMS are the objects `setStep` parses with, and choiceSchema
 * is the one `readStepMaterials` parses each box with, so this cannot answer
 * differently from the write it is predicting.
 *
 * PRESENCE IS NOT COMPLETENESS HERE, which is the thing worth knowing before
 * reading this as a completeness check. PLANNED_STEP_PARAMS relaxes the top
 * level, because a flow is laid out long before it is costed and `an etch goes
 * here` has to be storable. What it does not relax is a list's entries, so a
 * spin stage missing its seconds or a deposition layer naming no metal is
 * refused while an etch with no duration at all is stored.
 *
 * It cannot answer everything the server will. Whether a listed option is one
 * this designer may still pick is a question about rows in the database, and
 * the refusal for that one is the server's to give.
 */
export function storableEdit(stepType: StepType, write: StepWrite): boolean {
  if (!PLANNED_STEP_PARAMS[stepType].safeParse(write.params).success) return false;
  if (write.actual !== undefined && !MEASURED_STEP_PARAMS[stepType].safeParse(write.actual).success) {
    return false;
  }
  return Object.values(write.materials).every((choice) => choiceSchema.safeParse(choice).success);
}

/**
 * The one place the six states are told apart, so the pane cannot grow a second
 * opinion about which word it is saying.
 *
 * `saving` and `failed` outrank everything, because both are facts about a
 * request that has already gone and the designer is owed the newer one.
 * `held` then outranks `saved`: a write that landed a moment ago is true, and
 * saying 저장됨 over boxes that have since been edited into something the
 * server would refuse tells the designer the opposite of what they need.
 * `saved` still outranks `waiting` for the reason it always did, which is the
 * window between a write landing and the refresh arriving, where the stale
 * props still read dirty and 저장 대기 would be the page contradicting itself.
 *
 * `held` is gated on `dirty`. A stored row whose values a later bound has
 * turned into history is unstorable through no act of the designer's, and a
 * step nobody has opened must not accuse them of leaving it half done.
 */
export function standingOf({
  save,
  dirty,
  storable,
}: {
  readonly save: SaveState["kind"] | null;
  readonly dirty: boolean;
  readonly storable: boolean;
}): EditStanding {
  if (save === "saving" || save === "failed") return save;
  if (dirty && !storable) return "held";
  if (save === "saved") return "saved";
  return dirty ? "waiting" : "quiet";
}
