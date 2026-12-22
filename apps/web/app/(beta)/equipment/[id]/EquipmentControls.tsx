"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { deleteBeta, type PostFailure } from "@/lib/beta/client";
import { RECORD_CONTROLS } from "@/lib/beta/record-shape";
import DeleteButton from "../../DeleteButton";
import RenameButton from "../../RenameButton";
import type { EquipmentFormValues, GroupOption } from "../equipment-form-values";
import EquipmentFormDialog from "../EquipmentFormDialog";

/** 수정 and 삭제 beside the machine's name, the pen and the can the slot page puts beside its own. */
export default function EquipmentControls({
  id,
  subject,
  initial,
  groups,
  listHref,
}: {
  readonly id: number;
  readonly subject: string;
  readonly initial: EquipmentFormValues;
  readonly groups: readonly GroupOption[];
  /** The machine's own tab, where a delete lands. */
  readonly listHref: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const canRef = useRef<HTMLButtonElement>(null);

  function disarm() {
    setArmed(false);
    setFailure(null);
    canRef.current?.focus();
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const result = await deleteBeta<{ equipment: { id: number } }>(`/api/beta/equipment/${id}`, {});
    if (!result.ok) {
      setBusy(false);
      setFailure(result.failure);
      return;
    }
    // The page this leaves is gone, so its history entry goes with it, and the
    // refresh drops the copies of it and of the list the browser still holds.
    router.replace(listHref);
    router.refresh();
  }

  return (
    <>
      <div className={RECORD_CONTROLS}>
        <RenameButton
          subject={subject}
          action="betaEquipmentEdit"
          opensDialog
          disabled={busy}
          onPress={() => setEditing(true)}
        />
        <DeleteButton
          ref={canRef}
          subject={subject}
          action="betaEquipmentDelete"
          armed={armed}
          disabled={busy}
          onPress={() => (armed ? disarm() : setArmed(true))}
        />
      </div>
      {armed ? (
        <>
          <p className="notice notice-error">{t("betaEquipmentDeleteWarning")}</p>
          <div className="record-actions record-confirm">
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "danger" })}
              disabled={busy}
              aria-label={`${subject} · ${t("betaDeleteConfirm")}`}
              onClick={() => void remove()}
            >
              {t("betaDeleteConfirm")}
            </button>
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
              disabled={busy}
              aria-label={`${subject} · ${t("cancel")}`}
              onClick={disarm}
            >
              {t("cancel")}
            </button>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      ) : null}
      <EquipmentFormDialog
        open={editing}
        target={{ kind: "edit", id }}
        initial={initial}
        groups={groups}
        onClose={() => setEditing(false)}
      />
    </>
  );
}
