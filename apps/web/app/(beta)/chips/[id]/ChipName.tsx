"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_ACTION } from "@/lib/beta/field-width";
import CancelButton from "../../CancelButton";
import RenameButton from "../../RenameButton";
import SaveButton from "../../SaveButton";

/**
 * The chip's name, and the control that changes it, as one element.
 *
 * Two children of .flow-head's own row when closed, so the pen sits beside the
 * name and the step summary stays on the same line. One child when open: the
 * box replaces the name where the name was read.
 *
 * The pen is always offered. There is no state a chip can be in that refuses a
 * rename: the archive that was the one such state is gone, and a name governs
 * nothing, which is what lib/beta/flows.ts says about renameChip.
 */
export default function ChipName({
  chipId,
  name,
}: {
  readonly chipId: number;
  readonly name: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const boxId = useId();
  /* `name`, because what is typed here is a name and has to be legible in
     full. Through the one call so that the class and the box's own name cannot
     be asked for separately; this box says nothing under itself, so what the
     call returns for the control is empty. */
  const nameBox = fieldMarkup({
    base: boxId,
    caption: t("betaChipsFieldName"),
    width: "name",
    drawn: {},
  });

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft === null) return;
    setBusy(true);
    setFailure(null);

    const result = await postBeta<unknown>("/api/beta/flows", { type: "rename_chip", chipId, name: draft });

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    // Closed only on success, so a refused name is still in the box and the
    // designer can read the message against what they actually typed.
    setDraft(null);
    router.refresh();
  }

  if (draft === null) {
    return (
      <>
        <span className="body-strong">{name}</span>
        <RenameButton subject={name} onPress={() => setDraft(name)} />
      </>
    );
  }

  return (
    <form onSubmit={save}>
      <div className="record-actions">
        {/* Both glyphs inside field-action, where the pills they replaced could
            not both fit. 취소 sat outside it because a 256px box and two
            labelled buttons is wider than this header at 400. Measured at 400
            and at 1440, the box and the two 20px cells come to 307 and sit on
            one line. */}
        <span className={FIELD_ACTION}>
          <label className={nameBox.className}>
            <span>{t("betaChipsFieldName")}</span>
            <input
              name="name"
              type="text"
              autoFocus
              disabled={busy}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              {...nameBox.control}
            />
          </label>
          <SaveButton subject={name} action="betaRenameSave" busyAction="betaRenaming" busy={busy} />
          <CancelButton
            subject={name}
            disabled={busy}
            onPress={() => {
              setDraft(null);
              setFailure(null);
            }}
          />
        </span>
      </div>
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
    </form>
  );
}
