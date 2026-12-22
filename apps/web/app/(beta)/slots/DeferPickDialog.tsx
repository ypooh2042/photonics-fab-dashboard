"use client";

import { useEffect, useId, useRef } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { DeferChoice } from "@/lib/beta/bookings";
import type { PostFailure } from "@/lib/beta/client";
import { allPicked } from "@/lib/beta/defer-pick";
import { withUnit } from "@/lib/beta/fact-run";
import { displayNameFor } from "@/lib/beta/person-name";

/**
 * WHERE AN OPERATOR CHOOSES WHICH OF A SLOT'S FLOWS GO TO THE RUNS AHEAD.
 *
 * `다음 런으로 미루기를 할 때 미룰 공정 플로우를 선택하게 해주라.`
 *
 * ExposureLayerPickDialog's mechanics and classes, a tick list in the
 * `.slot-pick-dialog` shell, and not DismissDialog: that one always draws 닫기,
 * which beside 미루기 취소 would be two exits that look like different things,
 * the shape D164 removed from the slot card.
 *
 * THE TICKS ARE THE CALLER'S. SlotDeferButton owns the move, its failure and
 * the outcome left on the page after the popup closes, and the ticks are what
 * that move sends, so they live beside it and this draws them.
 */
export default function DeferPickDialog({
  open,
  subject,
  choices,
  picked,
  busy,
  failure,
  onToggle,
  onToggleAll,
  onConfirm,
  onClose,
}: {
  readonly open: boolean;
  /** The run being moved out of, which names every control here. */
  readonly subject: string;
  /** What the slot holds, in the order the lab was asked. */
  readonly choices: readonly DeferChoice[];
  readonly picked: ReadonlySet<number>;
  readonly busy: boolean;
  readonly failure: PostFailure | null;
  readonly onToggle: (bookingId: number) => void;
  readonly onToggleAll: () => void;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) {
  const { t, lang } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const ready = choices.some((choice) => picked.has(choice.bookingId));

  // Every way out goes through the element's own `close`, so Escape and 미루기
  // 취소 are one transition, and the element hands focus back to the arm.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const cancel = (
    <button
      type="button"
      className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
      aria-label={`${subject} · ${t("betaSlotsDeferCancel")}`}
      onClick={() => dialog.current?.close()}
    >
      {t("betaSlotsDeferCancel")}
    </button>
  );

  return (
    <dialog
      ref={dialog}
      className="slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={onClose}
    >
      {open ? (
        <>
          <h2 className="tagline" id={headingId}>
            {`${subject} · ${t("betaSlotsDefer")}`}
          </h2>
          {choices.length === 0 ? (
            <>
              <p className="notice">{t("betaSlotsHoldingsNone")}</p>
              <div className="record-actions">{cancel}</div>
            </>
          ) : (
            <>
              <ul className="layer-pick-list">
                <li className="layer-pick-row">
                  <label>
                    <input
                      type="checkbox"
                      name="deferPickAll"
                      checked={allPicked(choices, picked)}
                      disabled={busy}
                      onChange={onToggleAll}
                    />
                    <span className="body-strong">{t("betaSlotsDeferPickAll")}</span>
                  </label>
                </li>
                {choices.map((choice) => (
                  <li className="layer-pick-row" key={choice.bookingId}>
                    <label>
                      <input
                        type="checkbox"
                        name={`deferPick${choice.bookingId}`}
                        checked={picked.has(choice.bookingId)}
                        disabled={busy}
                        onChange={() => onToggle(choice.bookingId)}
                      />
                      <span className="body-strong">{choice.title}</span>
                      <span className="step-sum">{displayNameFor(choice.requester, lang)}</span>
                      {choice.reservedMinutes === null ? null : (
                        <span className="step-sum">
                          {withUnit(String(choice.reservedMinutes), t("betaSlotsMinutes"))}
                        </span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
              <p className="notice notice-warn">{t("betaSlotsDeferWarning")}</p>
              <div className="record-actions record-confirm">
                {/* `aria-disabled` and never `disabled`, so a reader who reached
                    this before ticking a row keeps their place when it turns
                    live. */}
                <button
                  type="button"
                  className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
                  aria-disabled={busy || !ready || undefined}
                  aria-label={`${subject} · ${t(busy ? "betaSlotsDeferring" : "betaSlotsDeferConfirm")}`}
                  onClick={() => {
                    if (busy || !ready) return;
                    onConfirm();
                  }}
                >
                  {t(busy ? "betaSlotsDeferring" : "betaSlotsDeferConfirm")}
                </button>
                {cancel}
              </div>
              {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
            </>
          )}
        </>
      ) : null}
    </dialog>
  );
}
