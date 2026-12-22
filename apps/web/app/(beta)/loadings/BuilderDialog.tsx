"use client";

import { useEffect, useId, useRef } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";

/**
 * The popup every one of this builder's four presses opens.
 *
 * FOUR DIALOGS AND ONE SET OF MECHANICS. `[+버튼]누르면 팝업창이 떠서 ... 그 다음
 * 확인을 누르면 목록에 그냥 리스트로 추가되는거지` is the grammar the chip list,
 * the Job list, the pattern picker and the placement editor all now wear, so the
 * `showModal()` call, the open effect, the heading and the 확인/취소 row are here
 * once. SlotPickerDialog, ChipLayoutDialog and ExposureLayerPickDialog each keep
 * their own copy of this; those are three instances of one idiom on three
 * different surfaces, and a fourth, fifth, sixth and seventh on ONE surface is
 * where the copy stops paying.
 *
 * `showModal()` IS WHAT MAKES THIS REACHABLE WITHOUT A POINTER, and it is the
 * reason the element is native rather than a positioned div. It carries Escape,
 * it moves focus in and puts it back where it was, and it makes the page behind
 * inert, none of which a div gets for free and all of which a reader on a
 * keyboard needs.
 *
 * 확인 IS THE WRITE AND CLOSING IS NOT. Escape and 취소 send nothing, so a reader
 * who fills four boxes and changes their mind leaves the list exactly as they
 * found it.
 *
 * THE CONTENTS ARE MOUNTED ONLY WHILE OPEN AND THE ELEMENT ALWAYS IS. `showModal`
 * is a method on the element, and a ref to something React has not rendered is
 * null. Unmounting the contents is also what reseeds a form: a dialog reopened
 * after a 취소 has to show what the row holds rather than what the abandoned
 * session held, and remounting is one rule where an effect would be two.
 */
export default function BuilderDialog({
  open,
  heading,
  headAction,
  confirmLabel,
  canConfirm,
  busy,
  onConfirm,
  otherAction,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly heading: string;
  /** A press drawn right of the heading on its line, which is where the picker keeps its trip to the uploads. */
  readonly headAction?: React.ReactNode;
  /** Defaults to 확인. The picker says what it loads instead, because a reader there is choosing out of a list. */
  readonly confirmLabel?: string;
  /** False while a box holds something the command would refuse, which draws the press as unavailable without taking it out of the tab order. */
  readonly canConfirm?: boolean;
  readonly busy: boolean;
  readonly onConfirm: () => void;
  /** A second way on, between the confirming press and 취소, for a popup that asks which of two things to do. */
  readonly otherAction?: React.ReactNode;
  readonly onClose: () => void;
  readonly children: React.ReactNode;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  // `element.open` and not `open` alone is what makes the transition a
  // transition rather than a render: `showModal()` sets it synchronously, so the
  // only run that reaches it is the one that opens the element, and an answer
  // coming back cannot reopen a dialog the reader has closed.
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
      /* THIS DIALOG'S OWN CLOSE AND NOT A DIALOG INSIDE IT, which is a guard
         against React rather than against the browser. `close` does not bubble,
         so the browser never tells an outer dialog that an inner one shut; React
         walks the fiber tree from the target upward for every event it hears at
         the root, so a non-bubbling event reaches an ancestor's handler anyway.

         MEASURED, which is the only reason this is here. With the pattern
         picker's import popup open, one Escape left ZERO dialogs open: the inner
         dialog closed, its `close` reached this handler on the outer one, the
         picker's parent unmounted it, and the reader was returned to the page
         having pressed Escape once. The browser's own modal stack was doing
         exactly what it promises. */
      onClose={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      {open ? (
        <>
          {headAction === undefined ? (
            <h2 className="tagline" id={headingId}>
              {heading}
            </h2>
          ) : (
            <div className="list-head">
              <h2 className="tagline" id={headingId}>
                {heading}
              </h2>
              {headAction}
            </div>
          )}
          {children}
          <div className="record-actions">
            {/* `aria-disabled` and never `disabled`, which is
                ExposureLayerPickDialog's own measured rule: a `disabled` element
                cannot hold focus, so a reader standing on this press would be
                dropped to the document the moment a box they are typing in makes
                the command refusable. */}
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "primary",
                tone: "neutral",
              })}
              aria-disabled={busy || canConfirm === false || undefined}
              onClick={() => {
                if (busy || canConfirm === false) return;
                onConfirm();
                dialog.current?.close();
              }}
            >
              {confirmLabel ?? t("confirm")}
            </button>
            {otherAction}
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "secondary",
                tone: "neutral",
              })}
              onClick={() => dialog.current?.close()}
            >
              {t("cancel")}
            </button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}
