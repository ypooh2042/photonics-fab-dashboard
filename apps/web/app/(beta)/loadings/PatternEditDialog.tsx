"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { BatchId, EbeamJobCommand, PatternSlot } from "@/lib/beta/ebeam-jobs";
import BuilderDialog from "./BuilderDialog";
import { patternRef } from "@/lib/beta/loading-pattern-list";
import PatternPickFields, { pickDraftOf, pickFormOf, sentSettings } from "./PatternPickFields";

/**
 * The pattern row's pen: which layers one line of the list writes and the
 * region of its layout it loads.
 *
 * `불러올 패턴 영역을 지정할 수 있도록 해줘`, and the region is edited later from
 * the pattern's own row in 패턴 목록. This is the one way to change a line: the
 * picker behind the card's `+` adds one, even for a pattern the list holds.
 *
 * THE PICKER'S FIELDS AND NOT A SECOND COPY OF THEM, which is
 * `PatternPickFields`, so the ticks, the corners and the refusals are the ones
 * the picker shows. What is left here is the heading and the one command, which
 * replaces the line's settings and leaves every placement's centre and chip
 * marks where they are.
 */
export default function PatternEditDialog({
  batchId,
  pattern,
  name,
  busy,
  onClose,
  run,
}: {
  readonly batchId: BatchId;
  readonly pattern: PatternSlot;
  /** What the row calls the pattern, which the heading repeats. */
  readonly name: string;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(() => pickDraftOf(pattern));
  const form = pickFormOf(pattern, pattern, draft);
  const settings = sentSettings(form);

  return (
    <BuilderDialog
      open
      heading={`${pattern.letter} · ${name} · ${t("betaLoadingEditPattern")}`}
      canConfirm={settings !== null}
      busy={busy}
      onConfirm={() => {
        if (settings === null) return;
        void run({ type: "set_pattern", batchId, pattern: patternRef(pattern), ...settings });
      }}
      onClose={onClose}
    >
      <div className="layer-pick-body">
        <PatternPickFields form={form} open busy={busy} onDraft={setDraft} />
      </div>
    </BuilderDialog>
  );
}
