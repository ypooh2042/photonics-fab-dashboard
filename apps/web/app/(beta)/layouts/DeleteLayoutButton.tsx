"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { deleteBeta, type PostFailure } from "@/lib/beta/client";
import DeleteButton from "../DeleteButton";

/**
 * The can that removes a layout, and the question it now asks first.
 *
 * IT ARMS. 삭제 버튼 누르면 바로 삭제되는데, 확인버튼 한번 더 누르게 강제. This
 * file used to argue the other way, and the argument was that the labelled
 * button the glyph replaced deleted on one press too, so one press was the
 * semantics the owner had been living with rather than something the glyph
 * introduced. That held right up until he used it. A can is a 20px cell in a run
 * of three 20px cells, two of which are harmless, and the thing that was true of
 * a word that said 삭제 is not true of a target the size of its neighbours.
 *
 * THE SHAPE IS SLOTS', NOT A THIRD ONE. app/(beta)/slots/SlotControls.tsx
 * already asks exactly this question: the shared can with `armed`, one warning,
 * a danger confirm and a 취소 beside it, and three phases in one value rather
 * than a boolean beside a nullable. This is that, with the words changed. The
 * shared app/(beta)/DeleteButton.tsx is what the old header refused, on the
 * grounds that `aria-expanded` had nothing to be about here; it does now, and it
 * is the only thing that tells a reader standing on the can which of the two
 * presses they are about to make.
 *
 * NO TYPED PHRASE, which is the one way this question is lighter than a chip's.
 * `DELETE /api/beta/layouts` takes a layout id and nothing else, so there is no
 * name for the page to ask for and asking for one anyway would be a ceremony the
 * route does not share. Slots' close question is light for the same reason.
 *
 * NO ESCAPE HANDLER, and this is where it differs from slots. There it is
 * load-bearing: the card sits in a day panel that takes Escape and shuts, so
 * without stopping the key an operator answering a question loses the panel. No
 * such owner exists above a layout card. The two ways back out are the 취소
 * beside the confirm and the can itself, which toggles.
 *
 * `icon-btn action-danger` is still the red ground rather than red ink, which is
 * the one destructive glyph treatment this surface has: 그냥 쓰레기통 아이콘
 * 작은 버튼이 깔끔할것같아. 빨간색 배경에. DeleteButton carries it.
 *
 * The three states are one value rather than a nullable flag beside a boolean,
 * which could also hold the fourth combination that means nothing.
 */
type Phase = "idle" | "armed" | "deleting";

export default function DeleteLayoutButton({
  layoutId,
  subject,
}: {
  readonly layoutId: number;
  /** The glyph carries no text, so the name of the layout is the only thing telling one can from the next. */
  readonly subject: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState<PostFailure | null>(null);
  // The can never unmounts while the question is open, so disarming can hand
  // focus back to it. Without this a reader who presses 취소 loses focus to the
  // document and starts tabbing from the top of the page again.
  const canRef = useRef<HTMLButtonElement>(null);

  const busy = phase === "deleting";

  function disarm() {
    setPhase("idle");
    setFailure(null);
    canRef.current?.focus();
  }

  async function remove() {
    if (phase !== "armed") return;
    setPhase("deleting");
    setFailure(null);

    const result = await deleteBeta<{ deleted: number }>("/api/beta/layouts", { layoutId });

    if (!result.ok) {
      // Back to armed rather than to idle, so the message lands under the
      // warning it refused and the designer can press again.
      setPhase("armed");
      setFailure(result.failure);
      return;
    }
    router.refresh();
  }

  return (
    <>
      <DeleteButton
        ref={canRef}
        subject={subject}
        action="betaLayoutsDelete"
        armed={phase !== "idle"}
        disabled={busy}
        onPress={() => {
          if (phase !== "idle") {
            disarm();
            return;
          }
          setFailure(null);
          setPhase("armed");
        }}
      />
      {phase === "idle" ? null : (
        <>
          <p className="notice notice-error">{t("betaLayoutsDeleteWarning")}</p>
          <div className="record-actions record-confirm">
            {/* ITS OWN WORD, NOT THE CAN'S. Both named `<레이아웃> · 삭제` would
                leave the page holding two controls answering to one name, and a
                delete driven by name presses the can twice: the question arms
                and then disarms, and nothing is deleted. Slots learned this on
                its close question. */}
            <button
              className={actionClass({ form: "labelled", prominence: "primary", tone: "danger" })}
              type="button"
              disabled={busy}
              aria-label={`${subject} · ${t(busy ? "betaLayoutsDeleting" : "betaDeleteConfirm")}`}
              onClick={remove}
            >
              {t(busy ? "betaLayoutsDeleting" : "betaDeleteConfirm")}
            </button>
            <button
              className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
              type="button"
              disabled={busy}
              aria-label={`${subject} · ${t("cancel")}`}
              onClick={disarm}
            >
              {t("cancel")}
            </button>
          </div>
        </>
      )}
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
    </>
  );
}
