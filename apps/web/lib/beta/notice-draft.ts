import {
  noticeListProblem,
  type NoticeAttachment,
  type NoticeListKey,
  type NoticeProblem,
} from "./notice-lists";
import type { DictKey } from "@/lib/i18n";

/**
 * 유의사항 관리 작성 폼에서는 저장 버튼이 아래에 작게 있는게 보기 좋지 않네.
 * 위쪽에 "저장" 텍스트 버튼이 명확히 있는 편이 좋을 것 같아.
 */

/**
 * One stored line as it crosses into the browser.
 *
 * NoticeLine's own module imports getDb, so a client component cannot name it
 * without dragging better-sqlite3 towards the bundle.
 */
export interface NoticeLineView {
  readonly bodyKo: string;
  readonly bodyEn: string;
  readonly attachment: NoticeAttachment | null;
}

export interface Draft extends NoticeLineView {
  readonly id: number;
}

/**
 * A client-side id per line, so React keeps a box with its sentence across a
 * move. Keyed on the array index instead, a move swaps the values under two
 * boxes that both stayed put, which takes the caret and the scroll position of
 * a half-written sentence with it.
 */
let lastDraftId = 0;

export function nextDraftId(): number {
  lastDraftId += 1;
  return lastDraftId;
}

export function draftsOf(lines: readonly NoticeLineView[]): readonly Draft[] {
  return lines.map((line) => ({ ...line, id: nextDraftId() }));
}

export function blankDraft(): Draft {
  return { id: nextDraftId(), bodyKo: "", bodyEn: "", attachment: null };
}

export function viewOf(line: Draft): NoticeLineView {
  return { bodyKo: line.bodyKo, bodyEn: line.bodyEn, attachment: line.attachment };
}

export function sameLines(a: readonly NoticeLineView[], b: readonly NoticeLineView[]): boolean {
  return (
    a.length === b.length &&
    a.every((line, index) => {
      const other = b[index];
      return (
        line.bodyKo === other.bodyKo &&
        line.bodyEn === other.bodyEn &&
        line.attachment === other.attachment
      );
    })
  );
}

export function changedLists(
  keys: readonly NoticeListKey[],
  draft: Readonly<Record<NoticeListKey, readonly NoticeLineView[]>>,
  stored: Readonly<Record<NoticeListKey, readonly NoticeLineView[]>>,
): readonly NoticeListKey[] {
  return keys.filter((key) => !sameLines(draft[key], stored[key]));
}

/**
 * What to say about each refusal, keyed on the union so a sixth rule cannot be
 * added without a sentence for it in both languages.
 *
 * `attachment_not_allowed` is the one with no words of its own. The form's only
 * attachment control is a select built from the list's own `attachments`, so
 * there is no way to reach it from this page and the generic refusal is the
 * honest answer for a caller that was not this form.
 */
const PROBLEM_MESSAGE: Readonly<Record<NoticeProblem, DictKey>> = {
  blank: "betaNoticeBlank",
  unbalanced: "betaNoticeUnbalanced",
  attachment_twice: "betaNoticeAttachmentTwice",
  attachment_not_allowed: "betaErrInvalidInput",
  too_many: "betaNoticeFull",
};

/**
 * What the route would refuse this list for, in the words the editor shows.
 *
 * It asks noticeListProblem, which is also what the store asks, so a list this
 * holds back is a list that would have been refused and a rule changed in one
 * place changes both answers. Before this, the four rules were written out here
 * and again in the section's own boxes and again beside the transaction, and
 * nothing failed when the copies disagreed.
 */
export function noticeProblem(
  listKey: NoticeListKey,
  lines: readonly NoticeLineView[],
): DictKey | null {
  const problem = noticeListProblem(listKey, lines);
  return problem === null ? null : PROBLEM_MESSAGE[problem];
}
