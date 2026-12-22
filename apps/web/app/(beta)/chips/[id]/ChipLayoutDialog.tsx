"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { PostFailure } from "@/lib/beta/client";
import {
  layoutPickOf,
  layoutPickRows,
  type ChipLayoutView,
  type LayoutChoiceView,
  type LayoutPick,
} from "@/lib/beta/layout-pick";
import LayoutPickList from "../LayoutPickList";

/**
 * Where a designer chooses the GDS the chip is drawn from.
 *
 * `공정 편집 페이지에서 gds 파일 선택을 누르면 콤보박스가 그 자리에 나타나는데,
 * 이거는 UI가 난잡해져서 별로... 팝업창 띄워서 리스트에서 선택하도록 하는게
 * 나을듯.` The row that used to grow a box, a 저장 and a 취소 under the chip's
 * own name now grows nothing. It keeps the layout's name and the pen, and
 * everything the choice needs happens in the top layer.
 *
 * SlotPickerDialog's mechanics exactly, because it is the same gesture on the
 * same page and a second dialog idiom here would be two sets of rules for one
 * surface. `showModal()` carries Escape, focus in and back out, and the inert
 * page behind; `pending` is the row being looked at; the chip learns nothing
 * until 확인.
 *
 * ONE THING DIVERGES AND IT IS THE MOMENT OF CLOSING. The slot picker's 확인
 * hands a number to a panel that then runs its own preflight, so nothing can
 * refuse it from inside the dialog. This 확인 is the write, and the write can be
 * refused: a booking priced off the chip's old layout area is exactly what
 * betaErrChipLayoutBooked guards. So the element is closed by the owner once the
 * write came back clean, and a refusal is read here, beside the row the designer
 * picked, rather than on a row that still names the old layout.
 */

export default function ChipLayoutDialog({
  open,
  layout,
  layouts,
  busy,
  failure,
  onConfirm,
  onClose,
}: {
  readonly open: boolean;
  readonly layout: ChipLayoutView;
  /** Every live layout this designer owns, which is what the list may offer. */
  readonly layouts: readonly LayoutChoiceView[];
  readonly busy: boolean;
  /** The refusal the last 확인 came back with, or nothing. Rendered here because this is where the picked row is. */
  readonly failure: PostFailure | null;
  readonly onConfirm: (pick: LayoutPick) => void;
  readonly onClose: () => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<LayoutPick>(null);
  const headingId = useId();

  const opensOn = layoutPickOf(layout);

  // Every way out of the dialog goes through the element's own `close`, so
  // Escape and 취소 and a clean write are one transition rather than three.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setPending(opensOn);
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open, opensOn]);

  const rows = layoutPickRows(layout, layouts, t);
  const chosen = rows.find((row) => row.pick === pending);
  const settled = chosen !== undefined && !chosen.blocked && !busy;

  return (
    <dialog
      ref={dialog}
      className="slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={onClose}
    >
      {/* The element stays mounted while its contents do not: `showModal` is a
          method on it, and a ref to something React has not rendered is null. */}
      {open ? (
        <>
          <h2 className="tagline" id={headingId}>
            {t("betaFlowLayoutEdit")}
          </h2>
          <LayoutPickList rows={rows} pending={pending} onPick={setPending} />
          <div className="record-actions">
            {/* `aria-disabled` and never `disabled`: a `disabled` element cannot
                hold focus, so a reader who reached this control before picking a
                row would be dropped to the document the moment a row changed its
                state. It is unavailable while the write is out, and while the
                row in hand is the tombstone, which is the one row whose 확인
                would send the chip the layout it already names. */}
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-disabled={settled ? undefined : true}
              onClick={() => {
                if (!settled) return;
                onConfirm(pending);
              }}
            >
              {t("confirm")}
            </button>
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-disabled={busy || undefined}
              onClick={() => {
                if (busy) return;
                dialog.current?.close();
              }}
            >
              {t("cancel")}
            </button>
            {/* 바꾸는 중... was how the row said a write was in flight, and this
                dialog has no dimmed glyph to say it instead. Always in the DOM
                and empty until the press, because a live region inserted at the
                same moment as its text does not announce. */}
            <span className="said-aloud" role="status" aria-live="polite">
              {busy ? t("betaFlowLayoutSaving") : ""}
            </span>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      ) : null}
    </dialog>
  );
}
