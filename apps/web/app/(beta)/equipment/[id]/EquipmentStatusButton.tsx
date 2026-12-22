"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";

type Kind = "available" | "unavailable";

const KINDS: readonly { readonly kind: Kind; readonly label: "betaEquipmentAvailable" | "betaEquipmentUnavailable" }[] = [
  { kind: "available", label: "betaEquipmentAvailable" },
  { kind: "unavailable", label: "betaEquipmentUnavailable" },
];

/** 상태 변경: a dialog with the two states, and 사유 asked only for 사용 불가. */
export default function EquipmentStatusButton({
  id,
  subject,
  current,
  reason,
}: {
  readonly id: number;
  readonly subject: string;
  readonly current: Kind;
  readonly reason: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const boxId = useId();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(current);
  const [typed, setTyped] = useState(reason);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setKind(current);
      setTyped(reason);
      setFailure(null);
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open, current, reason]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await postBeta<{ equipment: { id: number } }>(
      `/api/beta/equipment/${id}/status`,
      kind === "unavailable" ? { kind, reason: typed } : { kind },
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setOpen(false);
    router.refresh();
  }

  const reasonBox = fieldMarkup({ base: `${boxId}-reason`, caption: t("betaEquipmentReason"), width: "prose", drawn: {} });

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
        aria-label={`${subject} · ${t("betaEquipmentChangeStatus")}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t("betaEquipmentChangeStatus")}
      </button>
      <dialog
        ref={dialog}
        className="slot-pick-dialog"
        aria-labelledby={headingId}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        {open ? (
          <form className={FIELD_PACK} onSubmit={(event) => void submit(event)}>
            <h2 className="tagline" id={headingId}>
              {t("betaEquipmentChangeStatus")}
            </h2>
            <fieldset className="mode-ask">
              <legend className="body-strong">{t("betaEquipmentStatus")}</legend>
              <div className="mode-choices">
                {KINDS.map((choice) => (
                  <label className="mode-choice" key={choice.kind} data-chosen={kind === choice.kind}>
                    <input
                      name="status"
                      type="radio"
                      value={choice.kind}
                      disabled={busy}
                      checked={kind === choice.kind}
                      onChange={() => setKind(choice.kind)}
                    />
                    <span className="mode-name">{t(choice.label)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {kind === "unavailable" ? (
              <label className={reasonBox.className}>
                <span>{t("betaEquipmentReason")}</span>
                <textarea
                  name="reason"
                  rows={3}
                  required
                  maxLength={500}
                  disabled={busy}
                  value={typed}
                  {...reasonBox.control}
                  onChange={(event) => setTyped(event.target.value)}
                />
              </label>
            ) : null}
            {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
            <div className="record-actions">
              <button
                type="submit"
                className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
                aria-disabled={busy || undefined}
              >
                {t("save")}
              </button>
              <button
                type="button"
                className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (!busy) setOpen(false);
                }}
              >
                {t("cancel")}
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
