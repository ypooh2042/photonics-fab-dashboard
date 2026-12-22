"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { sourceKey, sourceRef } from "@/lib/beta/loading-pattern-list";
import type { EbeamJobCommand, Loading, PatternCandidate } from "@/lib/beta/ebeam-jobs";
import BuilderDialog from "./BuilderDialog";
import PatternImportDialog from "./PatternImportDialog";
import PatternPickFields, {
  pickDraftOf,
  pickFormOf,
  sentSettings,
  type PickDraft,
} from "./PatternPickFields";
import PatternRadioList from "./PatternRadioList";

/**
 * Where a reader loads a pattern into the list, and says which layers it writes.
 *
 * `패턴 목록 오른쪽에 [+버튼]을 누르면 팝업창이 뜨고 로딩된 패턴을 불러오는 형태면
 * 될듯?? 아 그리고 노광할 레이어를 선택가능하게 하고. 이미 선택된 패턴이면
 * (선택됨)으로 표시해주면 될것같고.`
 *
 * A PATTERN IS A FILE AND NOT A PROCESS STEP, WHICH IS WHAT THIS DIALOG USED TO
 * GET WRONG. It offered every e-beam step the reader could place whichever Batch
 * it was opened from, so a reader on their own flow edit page was handed their
 * whole lab's exposures to choose one GDS out of. `내가 지적하고 싶었던 건 왜
 * 굳이 + 버튼을 눌렀을 때 gds 파일이 여러개 뜨냐는거였어 ... 내 공정 플로우 편집
 * 페이지에서 열 때엔 gds 패턴이 1개만 뜨는게 맞지않아?` and `다른 플로우에서
 * 가져오기보다는 내 패턴에서 가져오기가 맞을듯. 업로드 공간이 따로 있잖아.`
 *
 * SO THE ROWS ARE WHAT THIS BATCH ACTUALLY SHOOTS, decided in
 * lib/beta/ebeam-jobs.ts and arriving here already chosen. A Batch filed under a
 * run offers the steps booked into THAT run, because an operator shooting other
 * people's chips needs the step to say whose and a Batch is one day's loading of
 * one cassette; a Batch filed under one of this person's own steps offers that
 * one step; a Batch filed under neither offers none, and its patterns are
 * imports. This component draws the list it is handed and never asks which.
 *
 * AN UPLOAD IS AN IMPORT AND NOT ONE OF THESE ROWS, which is the owner's own
 * correction of the arrangement that shipped before this: `일단은 공정 의뢰/내
 * 공정에 해당하는 패턴만 팝업에서 우선 띄워주고, 그리고 거기 안에 "패턴 가져오기"
 * 버튼을 눌러서 내가 업로드한 패턴만 따로 가져올 수 있는 별도 팝업을 띄워서
 * 거기서 골라야 하는거지.` A list of every GDS the reader has ever uploaded made
 * every Batch read as a file browser rather than as a rehearsal of one run. So
 * the uploads are behind the press below, in `PatternImportDialog`, and an
 * imported one comes back here as the chosen row.
 *
 * A PATTERN ALREADY IN THE LIST IS MARKED AND NOT HIDDEN, which is the owner's
 * own instruction and is also the only reading that works: a reader looking for
 * the pattern they placed last week has to find it, and a picker that silently
 * omits it reads as the pattern having been lost.
 *
 * 확인 PUTS A PATTERN ON A LINE OF ITS OWN, HELD OR NOT. A line writes one set of
 * layers and a Job runs at one dose, so two layers of one drawing at two doses
 * are two lines of it. On a marked one this used to edit the line instead, and
 * the list then held a drawing once. The row's pen is where a line is edited, it
 * draws the same `PatternPickFields`, and a marked row says so when it is picked.
 *
 * THE PATTERN AND ITS LAYERS ARE ONE DIALOG. A reader picks the pattern with a
 * radio and then ticks its layers, because the layers a pattern offers are the
 * layout's and are nothing to go looking for in another popup. The tick list is
 * empty for a chip naming no layout, which is an ordinary state on this surface
 * and says so in a sentence rather than refusing the pattern.
 *
 * THE IMPORT IS THE ONE THING BEHIND A SECOND POPUP, and this paragraph used to
 * say a popup inside a popup was the thing to avoid. It is what the owner asked
 * for, and the distinction it was missing is that layers are a FACT ABOUT THE
 * PATTERN IN FRONT OF THE READER where an import is a TRIP SOMEWHERE ELSE: the
 * uploads are a different shelf, most of which has nothing to do with this
 * Batch. A trip is what a nested dialog is good at, and the browser's own modal
 * stack carries Escape and focus back for it.
 */
export default function PatternPickDialog({
  open,
  loading,
  busy,
  onClose,
  run,
}: {
  readonly open: boolean;
  readonly loading: Loading;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState<PickDraft>(() => pickDraftOf(undefined));
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<readonly PatternCandidate[]>([]);

  const candidates = [
    ...new Map([...loading.candidates, ...imported].map((entry) => [sourceKey(entry), entry])).values(),
  ];
  const candidate = candidates.find((entry) => sourceKey(entry) === picked) ?? null;
  const form = candidate === null ? null : pickFormOf(candidate, undefined, draft);
  const settings = form === null ? null : sentSettings(form);

  /**
   * Picking a pattern clears the draft. The ticks are keyed on the layer rather
   * than on the pattern, so without this a layer ticked for one pattern would
   * still be ticked for its neighbour.
   */
  function pick(entry: PatternCandidate) {
    setPicked(sourceKey(entry));
    setDraft(pickDraftOf(undefined));
  }

  return (
    <BuilderDialog
      open={open}
      heading={t("betaLoadingAddPattern")}
      /* ON THE HEADING'S LINE AND OUTSIDE THE EMPTY-LIST BRANCH. `"패턴
         가져오기" 버튼을 "내 패턴 가져오기"로 바꾸고, "패턴 불러오기" 오른쪽에
         두기.` 패턴 불러오기 is this popup's heading, and a Batch whose origin
         offers nothing is exactly the Batch whose reader needs an import, so the
         press is drawn whatever the list holds.

         QUIET, because it is not what this popup is for. 확인 loads the pattern
         the reader came to load; this is the trip they take when the one they
         want is not in the list. */
      headAction={
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
          disabled={busy}
          onClick={() => setImporting(true)}
        >
          {t("betaLoadingImportPattern")}
        </button>
      }
      canConfirm={settings !== null}
      busy={busy}
      onConfirm={() => {
        if (candidate === null || settings === null) return;
        void run({
          type: "add_pattern",
          batchId: loading.id,
          pattern: sourceRef(candidate),
          ...settings,
        });
      }}
      onClose={onClose}
    >
      {candidates.length === 0 ? (
        <p className="step-sum">{t("betaLoadingPatternPickNone")}</p>
      ) : (
        <div className="layer-pick-body">
          <div className="layer-pick-choices">
            <PatternRadioList
              name="loading-pattern-pick"
              candidates={candidates}
              picked={picked}
              busy={busy}
              onPick={pick}
            />
            {candidate?.chosen ? (
              <p className="meta">{t("betaLoadingPatternAnotherLine")}</p>
            ) : null}
          </div>
          <PatternPickFields form={form} open={open} busy={busy} onDraft={setDraft} />
        </div>
      )}
      {/* Mounted only while open, which is BuilderDialog's own rule read from the
          outside: the inner dialog reseeds its radio from nothing each time it is
          opened, so a reader who imported one upload and comes back does not find
          their last choice still held. */}
      {importing ? (
        <PatternImportDialog
          open
          loading={loading}
          busy={busy}
          onClose={() => setImporting(false)}
          onImport={(upload) => {
            setImported((held) => [...held, upload]);
            pick(upload);
          }}
        />
      ) : null}
    </BuilderDialog>
  );
}
