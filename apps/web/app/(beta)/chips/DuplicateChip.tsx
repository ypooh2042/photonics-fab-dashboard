"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { layoutPickRows, type LayoutChoiceView, type LayoutPick } from "@/lib/beta/layout-pick";
import { DuplicateIcon } from "../glyphs";
import LayoutPickList from "./LayoutPickList";

/** chipNameSchema's cap in lib/beta/flows.ts, which a long source name plus the suffix can pass. */
const CHIP_NAME_MAX = 120;

/**
 * The copy's name, the source's with the reader's word for a copy after it.
 *
 * Built here because the language is the browser's and the server has none:
 * lib/beta/flows.ts refuses to invent a name for that reason. Cut to the cap
 * rather than refused, because the dialog has no box to fix it in.
 */
export function duplicateNameOf(name: string, suffix: string): string {
  return `${name} ${suffix}`.slice(0, CHIP_NAME_MAX);
}

/**
 * Starts the next chip from a flow on the listing: an icon on the row, then a
 * popup where the copy's layout is picked.
 *
 * ON THE LISTING ROW AND NOT ON THE CHIP'S OWN PAGE. `공정 복제 버튼이 공정 플로우
 * 편집 페이지에 있으면 안돼. 바깥에 내 플로우 목록에 duplicate 모양 아이콘을
 * 추가해서 누르면 ...` There is no name box: the copy takes `duplicateNameOf`,
 * and the chip's own page renames it.
 */
export default function DuplicateChip({
  chipId,
  name,
  rowName,
  layouts,
}: {
  readonly chipId: number;
  /** The stored name the copy's name is built from. */
  readonly name: string;
  /** What this row's controls are called, ChipRowControls says why it can differ from `name`. */
  readonly rowName: string;
  /** Every live layout this designer owns, which is what the popup may offer. */
  readonly layouts: readonly LayoutChoiceView[];
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "glyph", tone: "neutral" })}
        aria-label={`${rowName} · ${t("betaChipsDuplicate")}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <DuplicateIcon />
      </button>
      <DuplicateChipDialog
        open={open}
        chipId={chipId}
        name={name}
        rowName={rowName}
        layouts={layouts}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/**
 * The popup itself: the row it copies, the sentence, the layout picker's rows,
 * and 확인.
 *
 * `아예 여기 팝업에서 레이아웃 고르게 하는걸로 하자.` The copy is born on the
 * picked layout in the one write, so nobody opens it afterwards only to set one.
 * It opens on 레이아웃 없음, the picker's own first row, so a 확인 that touches
 * nothing still makes the layout-less copy it made before.
 *
 * FlowCompletionDialog's mechanics, down to the class. On 확인 the dialog stays
 * open until the write answers, so a refusal lands under the row it refused.
 */
export function DuplicateChipDialog({
  open,
  chipId,
  name,
  rowName,
  layouts,
  onClose,
}: {
  readonly open: boolean;
  readonly chipId: number;
  readonly name: string;
  readonly rowName: string;
  readonly layouts: readonly LayoutChoiceView[];
  readonly onClose: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [pending, setPending] = useState<LayoutPick>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setPending(null);
      setFailure(null);
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);

  async function duplicate() {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await postBeta<{ chip: { id: number } }>("/api/beta/flows", {
      type: "duplicate_chip",
      chipId,
      name: duplicateNameOf(name, t("betaChipsDuplicateSuffix")),
      layoutId: pending,
    });
    if (!result.ok) {
      setBusy(false);
      setFailure(result.failure);
      return;
    }
    router.push(`/chips/${result.data.chip.id}`);
  }

  return (
    <dialog
      ref={dialog}
      className="slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={() => {
        if (!busy) onClose();
      }}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      {open ? (
        <>
          <h2 className="tagline" id={headingId}>
            {t("betaChipsDuplicate")}
          </h2>
          <p className="step-sum">{rowName}</p>
          <p className="body">{t("betaChipsDuplicateSays")}</p>
          <LayoutPickList
            rows={layoutPickRows({ kind: "none" }, layouts, t)}
            pending={pending}
            onPick={(pick) => {
              if (!busy) setPending(pick);
            }}
          />
          <div className="record-actions">
            {/* `aria-disabled` and never `disabled`, FlowCompletionDialog's
                rule: a disabled button drops focus to the document. */}
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-disabled={busy || undefined}
              onClick={() => void duplicate()}
            >
              {t(busy ? "betaChipsDuplicating" : "confirm")}
            </button>
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-disabled={busy || undefined}
              onClick={() => {
                if (!busy) dialog.current?.close();
              }}
            >
              {t("cancel")}
            </button>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      ) : null}
    </dialog>
  );
}
