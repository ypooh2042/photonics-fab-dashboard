"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { blankDraft, fillsToSend, type CompletionFill, type FillDraft } from "@/lib/beta/completion-fill";
import type { CompletionReview } from "@/lib/beta/completion-review";
import { factRun } from "@/lib/beta/fact-run";
import { owedSays } from "@/lib/beta/step-debt";
import CompletionFillFields, { completionStepSays, storable } from "./CompletionFillFields";

/**
 * The two questions between a full spine and 공정 최종 완료.
 *
 * `미입력한 파라미터가 있는데 완료 처리할거냐고 1차로 물어보고(스텝별 미입력
 * 파라미터 목록만 띄워줌), 확인을 누르면 2차 팝업으로 측정한 실측값이 있으면
 * 입력해달라고 하는거야. 거기서 스텝별 미입력 실측값이 쫙 뜨고 거기서 입력할거
 * 입력한다음 최종 확인 누르면 완료처리되는거지.`
 *
 * A QUESTION WITH NOTHING IN IT IS NOT ASKED. A flow missing no parameter opens
 * at the second, and one with nothing left to measure closes from the first,
 * whose button then says 공정 최종 완료 instead of advancing. A flow missing neither
 * is asked the plain question the listing always asked.
 *
 * ONE DIALOG CHANGING ITS CONTENTS AND NOT TWO ELEMENTS, so Escape and 나중에 하기
 * leave the whole of it from either question and nothing is written until
 * the last press. `showModal()` carries Escape, focus in and back out, and the
 * inert page behind; the element stays mounted while its contents do not,
 * because `showModal` is a method on it.
 *
 * ASKED BY A PRESS AND NEVER BY A RENDER. ChipSpine opens it from inside the
 * press that filled the spine, so a reload of a listing full of finished flows
 * asks nothing, and a designer who took a closing back is not asked again the
 * next time they look at the list. There is no remembered 보류 anywhere: the
 * listing says 완료 보류됨 of any flow marked to the end and not closed.
 *
 * 나중에 하기 AND NOT 아니오. The designer is not saying the flow is
 * unfinished. They are saying not yet, and the row's 완료 처리 and the chip's own
 * page carry the press for whenever they mean it.
 *
 * IT SENDS THE CLOSING ITSELF, which it did not while there was nothing here to
 * lose. A refused write has to be read beside the figures that were typed, so
 * the popup stays up with them until the server has taken them. Nothing closes
 * it in between, because by then the answer is no longer 나중에 하기.
 */
export default function FlowCompletionDialog({
  open,
  chipId,
  subject,
  review,
  onFilled,
  onClose,
}: {
  readonly open: boolean;
  readonly chipId: number;
  /** Which flow is being closed, said under the heading, because a listing holds a year of them. */
  readonly subject: string;
  readonly review: CompletionReview;
  /** Told what the closing wrote onto the steps, for a page holding edits of the same steps. */
  readonly onFilled?: (fills: readonly CompletionFill[]) => void;
  readonly onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  // Held here and not in the body, because Escape is the element's own way out.
  const [sending, setSending] = useState(false);

  // Every way out goes through the element's own `close`, so Escape and
  // 나중에 하기 and 공정 최종 완료 are one transition rather than three.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={onClose}
      onKeyDown={(event) => {
        // The key as well as the request below. Chromium closes the dialog on the
        // third Escape in a row however often `cancel` is refused, and never
        // on a refused key.
        if (sending && event.key === "Escape") event.preventDefault();
      }}
      onCancel={(event) => {
        if (sending) event.preventDefault();
      }}
    >
      {open ? (
        <CompletionBody
          headingId={headingId}
          chipId={chipId}
          subject={subject}
          review={review}
          onFilled={onFilled}
          busy={sending}
          onBusy={setSending}
          onDone={() => dialog.current?.close()}
        />
      ) : null}
    </dialog>
  );
}

/**
 * The dialog's contents, mounted on every open, so what was typed and left
 * behind by one asking is not in the boxes of the next.
 */
function CompletionBody({
  headingId,
  chipId,
  subject,
  review,
  onFilled,
  busy,
  onBusy,
  onDone,
}: {
  readonly headingId: string;
  readonly chipId: number;
  readonly subject: string;
  readonly review: CompletionReview;
  readonly onFilled?: (fills: readonly CompletionFill[]) => void;
  /** Whether the closing is on its way, which is when neither answer can be changed. */
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  readonly onDone: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [owedRead, setOwedRead] = useState(false);
  const [drafts, setDrafts] = useState<Readonly<Record<number, FillDraft>>>({});
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const asksOwed = !owedRead && review.owed.length > 0;
  const goesOn = asksOwed && review.fills.length > 0;
  const measures = review.fills.some((ask) => ask.measure !== null);

  /* The advance button has gone with the question it answered, and a focus left on
     nothing reads the page from the top. The heading and not the first box, so
     the new question is what is heard and no phone raises a keyboard over it. */
  useEffect(() => {
    if (owedRead) heading.current?.focus();
  }, [owedRead]);

  async function close() {
    if (!review.fills.every((ask) => storable(ask, drafts[ask.stepId] ?? blankDraft(ask)))) {
      setFailure({ key: "betaErrInvalidInput" });
      return;
    }
    onBusy(true);
    setFailure(null);
    const fills = fillsToSend(review.fills, drafts);
    const result = await postBeta<{ chip: { id: number } }>("/api/beta/flows", {
      type: "set_chip_completion",
      chipId,
      completed: true,
      fills,
    });
    onBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    onFilled?.(fills);
    router.refresh();
    onDone();
  }

  return (
    <>
      <h2 className="tagline" id={headingId} ref={heading} tabIndex={owedRead ? -1 : undefined}>
        {t(goesOn ? "betaChipsReviewOwed" : asksOwed ? "betaChipsCompleteOwedAsk" : measures ? "betaChipsCompleteMeasureAsk" : "betaChipsCompleteAsk")}
      </h2>
      <p className="step-sum">{subject}</p>
      {asksOwed ? (
        <ol className="completion-owed">
          {review.owed.map((step) => (
            <li key={step.stepId}>
              <p className="caption-strong">{completionStepSays(step, t)}</p>
              <p className="step-sum">{factRun(step.boxes.map((box) => owedSays(box, t)))}</p>
            </li>
          ))}
        </ol>
      ) : (
        <>
          {measures ? null : <p className="body">{t("betaChipsCompleteAskSays")}</p>}
          {review.fills.map((ask) => (
            <CompletionFillFields
              key={ask.stepId}
              ask={ask}
              draft={drafts[ask.stepId] ?? blankDraft(ask)}
              instruments={review.instruments}
              busy={busy}
              onChange={(next) => setDrafts((held) => ({ ...held, [ask.stepId]: next }))}
            />
          ))}
        </>
      )}
      {failure === null ? null : <p className="notice notice-error">{t(failure.key)}</p>}
      {owedRead ? null : <p className="step-sum">{t("betaChipsKeepMarks")}</p>}
      <div className="record-actions">
        {/* `aria-disabled` and never `disabled`, which is this surface's
            rule wherever a control's state can change under a reader: a
            `disabled` element cannot hold focus, so pressing it would drop
            them to the document for the length of the round trip. */}
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          aria-disabled={busy || undefined}
          autoFocus={!owedRead}
          onClick={(event) => {
            // The second click of a double press to advance lands on this button
            // after it has become 공정 최종 완료, and would close the flow over
            // boxes nobody has seen.
            if (busy || event.detail > 1) return;
            if (goesOn) setOwedRead(true);
            else void close();
          }}
        >
          {t(goesOn
            ? measures ? "betaChipsToMeasures" : "betaChipsToNext"
            : busy ? "betaChipsCompleting" : "betaChipsComplete")}
        </button>
        {/* Off while the closing is on its way: 나중에 하기 pressed then shut the
            popup over a flow that closed anyway, and took a refusal and the
            typed figures with it. `disabled`, because the press that sends
            leaves the focus on the button beside this one. */}
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
          disabled={busy}
          onClick={onDone}
        >
          {t("betaChipsCompleteNotNow")}
        </button>
      </div>
    </>
  );
}
