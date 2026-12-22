/**
 * What a dialog that makes a layout says beside its title once 확인 has made
 * one, and when it closes itself.
 *
 * `위에 제목 옆에 "<name> 추가 중..." 이라고 작은 글씨로 뜨게 하고, 추가 완료되면
 * 완료! 로 바뀌고 자동으로 팝업화면 닫히면 좋겠어.` 정렬 마크 추가 asked, and
 * 레지스트 타입 변환 has the same started-then-queued shape, so both read this.
 *
 * DERIVED AND NOT STORED. The dialog keeps only what its route returned, and the
 * phase is that row's analysis as the shelf last read it, so the line cannot
 * disagree with the card. A dialog closed before the job ends forgets what it
 * made, which leaves it idle and lets the card alone say how it ended.
 *
 * Pure, so the dialogs and a test read the same table.
 */

import { analysisInProgress, type LayoutAnalysisFailure } from "./layout-analysis-state";
import type { LayoutEntry, LayoutId } from "./layouts";

/** The layout a press made, as the route answered it. */
export interface MadeLayout {
  readonly id: LayoutId;
  readonly name: string;
}

export type MadeLayoutPhase =
  | { readonly kind: "idle" }
  | { readonly kind: "running"; readonly name: string }
  | { readonly kind: "done"; readonly name: string }
  | { readonly kind: "failed"; readonly name: string; readonly failure: LayoutAnalysisFailure };

/**
 * Where the made layout stands, given the shelf's record of it.
 *
 * A row the shelf has not read yet is running: the route answers before the
 * page's refresh brings the new row in.
 */
export function madeLayoutPhase(made: MadeLayout | null, entry: LayoutEntry | undefined): MadeLayoutPhase {
  if (made === null) return { kind: "idle" };
  const { name } = made;
  if (entry === undefined || analysisInProgress(entry.analysis)) return { kind: "running", name };
  if (entry.analysis === "failed") return { kind: "failed", name, failure: entry.failure };
  return { kind: "done", name };
}

/** Long enough to read 완료! and short enough that nobody reaches for 닫기 first. */
export const MADE_LAYOUT_CLOSE_MS = 1200;

/** How long after this phase the dialog closes itself, or null for a dialog that stays. */
export function closesAfterMs(phase: MadeLayoutPhase): number | null {
  return phase.kind === "done" ? MADE_LAYOUT_CLOSE_MS : null;
}
