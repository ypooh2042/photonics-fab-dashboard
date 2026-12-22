"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { sourceKey } from "@/lib/beta/loading-pattern-list";
import type { Loading, PatternCandidate } from "@/lib/beta/ebeam-jobs";
import BuilderDialog from "./BuilderDialog";
import PatternRadioList from "./PatternRadioList";

/**
 * `내 패턴 가져오기`. Where a reader brings one of their own uploads into a Batch
 * whose own origin does not offer it.
 *
 * A SECOND POPUP BEHIND THE FIRST, WHICH THE PICKER'S OWN DOCBLOCK USED TO
 * ARGUE AGAINST. It said a popup inside a popup was the thing to avoid, and the
 * owner asked for exactly this: `일단은 공정 의뢰/내 공정에 해당하는 패턴만
 * 팝업에서 우선 띄워주고, 그리고 거기 안에 "패턴 가져오기" 버튼을 눌러서 내가
 * 업로드한 패턴만 따로 가져올 수 있는 별도 팝업을 띄워서 거기서 골라야 하는거지.`
 * The nesting is the point rather than a cost: an upload is not one of the
 * patterns this Batch came to shoot, so putting it in the first list made every
 * Batch read as a file browser. Behind a press it is an import, which is what it
 * is.
 *
 * NESTED `showModal()` AND NOT A SWAPPED PANE, because the browser keeps a stack
 * of modal dialogs: Escape closes the top one and leaves the one under it open,
 * focus returns to the press that opened it, and the list behind stays on screen
 * so a reader can see what they are importing INTO. A pane that replaced the
 * picker's contents would have to re-implement all three.
 *
 * 확인 HERE CHOOSES AND THE PICKER'S 확인 WRITES. The upload comes back to the
 * picker as its chosen row, with its layers to tick, and one press there puts it
 * in the list. It used to be written here with every layer and narrowed there,
 * which stopped working when the picker's 확인 became "another line": the same
 * two presses would have put the upload in the list twice.
 */
export default function PatternImportDialog({
  open,
  loading,
  busy,
  onClose,
  onImport,
}: {
  readonly open: boolean;
  readonly loading: Loading;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onImport: (upload: PatternCandidate) => void;
}) {
  const { t } = useLanguage();
  const [picked, setPicked] = useState<string | null>(null);

  const candidate = loading.uploads.find((entry) => sourceKey(entry) === picked) ?? null;

  return (
    <BuilderDialog
      open={open}
      heading={t("betaLoadingImportPattern")}
      canConfirm={candidate !== null}
      busy={busy}
      onConfirm={() => {
        if (candidate !== null) onImport(candidate);
      }}
      onClose={onClose}
    >
      {loading.uploads.length === 0 && loading.unanalyzedUploads.length === 0 ? (
        <p className="step-sum">{t("betaLoadingPatternPickNoUpload")}</p>
      ) : (
        <div className="layer-pick-choices">
          <PatternRadioList
            name="loading-pattern-import"
            candidates={loading.uploads}
            picked={picked}
            busy={busy}
            onPick={(entry: PatternCandidate) => setPicked(sourceKey(entry))}
            unavailable={loading.unanalyzedUploads}
          />
        </div>
      )}
    </BuilderDialog>
  );
}
