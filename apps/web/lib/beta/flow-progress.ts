/**
 * Where a flow stands, as one position rather than a set of marks.
 *
 * 척추형 그래프는 liear한 진행을 전제로 하기 때문에, 뒤에 단계를 클릭하면 아래
 * 단계들은 자동으로 채워져야 함. A fab flow is linear: a chip cannot have its
 * metal lifted off before the resist went on, so "which steps are done" has one
 * degree of freedom and not one per step. Storage keeps a completed_at per step
 * because that is where the timestamps live, and this module is the only place
 * that says what a column of them means.
 *
 * Pure, with no import from flows.ts, because the spine that reads it is a
 * client component and flows.ts pulls better-sqlite3.
 */

/** The half of a step this module needs. ChipProgressStep and the spine's own SpineStep both satisfy it. */
export interface ProgressStep {
  readonly position: number;
  readonly done: boolean;
}

/**
 * What the listing says a flow is at. Three cases, so a row cannot say the same
 * thing about a chip with no steps and a chip at step zero.
 */
export type FlowStance<S> =
  | { readonly at: "unplanned" }
  | { readonly at: "step"; readonly step: S }
  | { readonly at: "finished" };

export interface FlowProgress<S> {
  /**
   * Positions 1..doneThrough are done. 0 means nothing is.
   *
   * Not the count of stamped rows, which is the same number only on a clean
   * prefix. A row left gapped by the step-at-a-time writer has more stamps than
   * this, and flow-progress.test.ts pins the difference.
   */
  readonly doneThrough: number;
  readonly total: number;
  readonly stance: FlowStance<S>;
}

/**
 * The frontier of a flow, read as the length of the done prefix.
 *
 * THE PREFIX AND NOT THE LAST DONE POSITION, which is the whole of what makes
 * this read safe against what is already on disk. The command this replaces
 * toggled one step at a time, so a row written before it can hold a gap: step 5
 * stamped with step 3 not. Prefix length never claims a step was done that has
 * no timestamp of its own, where the last done position would claim three.
 *
 * READING IT THIS WAY DESTROYS NOTHING; THE NEXT PRESS USUALLY DOES. The read
 * leaves every stamp alone, and that is all this function promises. The writer
 * clears everything past the frontier, so a press that does not reach the stray
 * stamp takes it: at steps 1 and 2 done, 3 and 4 not and 5 stamped, the natural
 * press is the step the flow is at, and `set_flow_progress` to 3 nulls 4 and 5.
 * Only a first press at or beyond the stray stamp keeps it, through COALESCE.
 * Said plainly because the earlier version of this comment claimed the stamp
 * always survived, which is the less likely branch.
 */
export function progressOf<S extends ProgressStep>(steps: readonly S[]): FlowProgress<S> {
  const firstOpen = steps.findIndex((step) => !step.done);
  const doneThrough = firstOpen === -1 ? steps.length : firstOpen;
  return { doneThrough, total: steps.length, stance: stanceOf(steps, doneThrough) };
}

function stanceOf<S extends ProgressStep>(steps: readonly S[], doneThrough: number): FlowStance<S> {
  if (steps.length === 0) return { at: "unplanned" };
  if (doneThrough === steps.length) return { at: "finished" };
  // Positions are 1-based, so index doneThrough is the first step nobody marked.
  return { at: "step", step: steps[doneThrough] };
}

/**
 * Where the frontier lands when the designer presses the dot at `position`.
 *
 * Pressing the frontier retreats it by one, which is how a gesture that only
 * ever advanced stays reversible: the dot that moved the marker forward is the
 * dot that moves it back. Pressing anything else sets the frontier there, which
 * both advances and rewinds.
 */
export function frontierAfterPress(position: number, doneThrough: number): number {
  return position === doneThrough ? position - 1 : position;
}

/**
 * Whether a press that left the frontier here is one to ask about closing the
 * flow over.
 *
 * `척추를 끝까지 채우면 공정 최종 완료 처리를 할 것인지를 묻는 팝업 띄우기.`
 *
 * A FUNCTION OF THE PRESS AND NOT OF THE FLOW'S STATE, which is the whole of
 * how the two cases that must not ask are answered. `이미 완료 처리된 공정에서는
 * 다시 뜨면 안 된다` is the `closed` argument. `되돌린 뒤에 또 떠서는 안 된다` is
 * answered by nothing at all, because taking a closing back is not a press of
 * the spine: this is only ever asked from inside a press, so a reopened flow
 * whose spine is still full is asked nothing until somebody presses it again.
 *
 * That is also why a deferred question needs nowhere to be stored. 지금은
 * 아니다 leaves the flow exactly as the press left it, and the next press is
 * the next time it comes up, which is what a designer means by not yet.
 *
 * `total === 0` CANNOT ASK, and that is the only case here that is not about a
 * press at all. An empty flow has a frontier of nought and a length of nought,
 * so the first comparison alone would call it finished and ask about a chip with
 * nothing in it. lib/beta/flows.ts refuses that write too.
 */
export function asksToClose(doneThrough: number, total: number, closed: boolean): boolean {
  return total > 0 && doneThrough === total && !closed;
}
