"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import type { CompletionFill } from "@/lib/beta/completion-fill";
import type { CompletionReview } from "@/lib/beta/completion-review";
import DismissDialog from "../../DismissDialog";
import FlowCompletionDialog from "../FlowCompletionDialog";

/**
 * Where a finished flow is closed, and where a closing is taken back.
 *
 * `여기서 완료를 누르면 최종 완료 처리됨. 다만 다시 되돌리는 기능도 만들어야 함.`
 *
 * ON THE CHIP'S OWN PAGE, WHICH IS THE ONLY PLACE THE WAY BACK CAN LIVE.
 * ChipSpine asks the question at the moment the last mark goes on, and that
 * moment has passed by the time anybody wants to undo the answer. A standing
 * control is what stops 되돌리기 from being a door with no handle on the inside.
 * It also carries the forward press, as the listing's 완료 처리 does, for the
 * designer who is reading the flow when they decide to close it.
 *
 * ONE CONTROL AND TWO DIRECTIONS, matching the one command behind it. There is
 * no state in which both are offered, so there is no pair of buttons to put in
 * an order.
 *
 * NOTHING AT ALL ON A FLOW THAT IS NEITHER, which is most flows. A chip whose
 * spine is short has nothing to close, and offering a disabled 공정 최종 완료 on
 * every unfinished flow would put a greyed control at the head of every page
 * this surface has. 척추를 끝까지 채우면 is the condition on the question, so it
 * is the condition on the control; lib/beta/flows.ts refuses the write as well,
 * because a client-side rule is the one kind an out-of-date page can break.
 *
 * The one primary action beside the three quiet export controls. Undo stays
 * outlined because the marks remain and the reader can close the flow again.
 *
 * A FLOW WITH SOMETHING STILL EMPTY ASKS FIRST, in the popup the listing opens:
 * the parameters nobody filled, then the 실측값 and the 장비 to fill now. With
 * nothing empty it closes at once. What the page has not saved yet goes out
 * before the popup opens, so a box typed into a moment ago is not in its list.
 */
export default function ChipCompletion({
  chipId,
  name,
  closed,
  flowFinished,
  review,
  onBeforeAsk,
  onFilled,
}: {
  readonly chipId: number;
  /** The chip's name, which the dialog's heading says. */
  readonly name: string;
  /** Whether the designer has declared this flow finished. */
  readonly closed: boolean;
  /** Whether every step of the flow carries a mark, which is what closing it requires. */
  readonly flowFinished: boolean;
  readonly review: CompletionReview;
  readonly onBeforeAsk: () => Promise<void>;
  readonly onFilled: (fills: readonly CompletionFill[]) => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [asking, setAsking] = useState(false);

  async function send(completed: boolean) {
    setBusy(true);
    setFailure(null);

    const result = await postBeta<{ chip: { id: number } }>("/api/beta/flows", {
      type: "set_chip_completion",
      chipId,
      completed,
    });

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    router.refresh();
  }

  async function press() {
    if (busy) return;
    if (closed || (review.owed.length === 0 && review.fills.length === 0)) {
      await send(!closed);
      return;
    }
    await onBeforeAsk();
    setAsking(true);
  }

  if (!closed && !flowFinished) return null;

  return (
    <>
      <button
        type="button"
        className={actionClass({
          form: "labelled",
          prominence: closed ? "secondary" : "primary",
          tone: closed ? "danger" : "neutral",
        })}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        onClick={() => void press()}
      >
        {t(
          closed
            ? busy
              ? "betaChipsReopening"
              : "betaChipsReopen"
            : busy
              ? "betaChipsCompleting"
              : "betaChipsComplete",
        )}
      </button>
      <DismissDialog
        open={failure !== null}
        heading={t(closed ? "betaChipsReopen" : "betaChipsComplete")}
        onClose={() => setFailure(null)}
      >
        {failure && <p className="notice notice-error" role="alert">{t(failure.key)}</p>}
      </DismissDialog>
      <FlowCompletionDialog
        open={asking}
        chipId={chipId}
        subject={name}
        review={review}
        onFilled={onFilled}
        onClose={() => setAsking(false)}
      />
    </>
  );
}
