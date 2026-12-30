"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";

/**
 * A popup whose only way out is 닫기.
 *
 * IT WAS `RecipeStageDialog` AND THE NAME WAS THE ONLY THING ABOUT A RECIPE.
 * The docblock it carried said so in its own last paragraph -- `IT KNOWS
 * NOTHING ABOUT A STAGE. The boxes are the caller's` -- and the second caller
 * proved it: the chip listing's `Job info` needed exactly this element, found a
 * component that already was it, and would otherwise have copied thirty lines of
 * dialog mechanics under a third name.
 *
 * SlotPickerDialog's and ChipLayoutDialog's mechanics exactly, because a third
 * dialog idiom on one surface would be three sets of rules for one gesture.
 * `showModal()` carries Escape, focus in and back out, and the inert page
 * behind; `.slot-pick-dialog` is the shell those two already paint, and the
 * element stays mounted while its contents do not, because `showModal` is a
 * method on it and a ref to something React has not rendered is null.
 *
 * ONE THING DIVERGES AND IT IS THE PAIR OF BUTTONS, which this has one of. The
 * other two hold a `pending` row and learn nothing until 확인, because each is
 * choosing one value and the panel behind it must not act on a row somebody only
 * looked at. Neither caller here has anything to confirm. The recipe stage
 * autosaves on a pause in the typing, so a 확인 would be a second, quieter
 * promise about when the write goes; the Job info list writes nothing at all.
 * 닫기 therefore closes and nothing else, and it is what this component is named
 * after rather than either caller.
 *
 * WHAT IS INSIDE IT IS THE CALLER'S. `수정 버튼(펜 아이콘)을 클릭했을 때 팝업이
 * 뜨면서 파라미터 수정이 되는 형태가 좋아보임. 그렇게 해야 깔끔할것같아.` That is
 * what keeps the one recipe editor one editor: the control draws the same
 * materials and the same figures whether they land on the card or in here.
 */
export default function DismissDialog({
  open,
  heading,
  closeInHeading = false,
  onClose,
  children,
}: {
  readonly open: boolean;
  /** What the popup is about, already in the reader's language, which is also the press's own subject. */
  readonly heading: string;
  /** For a dialog whose body already ends with its own row of actions. */
  readonly closeInHeading?: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  // Every way out goes through the element's own `close`, so Escape and 닫기
  // are one transition rather than two.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      element.showModal();
      // showModal focuses the first control, and a popup of plain text has only
      // 닫기 under it, so a long one would open at its end.
      element.scrollTop = 0;
    }
    if (!open && element.open) element.close();
  }, [open]);

  const dismiss = (
    <button
      type="button"
      className={actionClass({ form: "labelled", prominence: closeInHeading ? "quiet" : "secondary", tone: "neutral" })}
      onClick={() => dialog.current?.close()}
    >
      {t("close")}
    </button>
  );
  const title = <h2 className="tagline" id={headingId}>{heading}</h2>;

  return (
    <dialog ref={dialog} className="slot-pick-dialog" aria-labelledby={headingId} onClose={onClose}>
      {open ? (
        <>
          {closeInHeading ? <div className="dialog-heading">{title}{dismiss}</div> : title}
          {children}
          {!closeInHeading && <div className="record-actions">{dismiss}</div>}
        </>
      ) : null}
    </dialog>
  );
}
