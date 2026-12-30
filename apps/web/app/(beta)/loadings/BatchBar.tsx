"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { BatchExposureEstimate } from "@/lib/beta/batch-exposure";
import type { EbeamJobCommand, Loading, LoadingSummary } from "@/lib/beta/ebeam-jobs";
import { batchHref } from "@/lib/beta/loading-view";
import { BatchExposureHeadline } from "./BatchExposure";
import BatchFields, { isNamed, type BatchDraft } from "./BatchFields";
import { PickBox } from "./BlurBox";
import BuilderDialog from "./BuilderDialog";
import CreateBatchButton from "./CreateBatchButton";
import { PenIcon } from "../glyphs";
import PdfDownloadButton from "../PdfDownloadButton";

/**
 * The `Batch 줄`. Which loading is being rehearsed, what it is called, and which
 * cassette it is in.
 *
 * IT IS A Job ROW NOW, AND THAT IS THE OWNER'S OWN INSTRUCTION. `이름하고 카세트
 * 이것도 밑에 Job 마냥 이름이랑 카세트는 그냥 뜨게 하고 수정 버튼을 오른쪽에
 * 달아두는 식이 좋을것같아.` This line carried a name `<input>` and a cassette
 * `<select>`, so two boxes stood open on a screen nobody was editing: measured by
 * `drive fields` at 1440 before this, the page held four standing boxes and the
 * Batch line held three of them, taking 656px of the row. JobList.tsx has said
 * since unit 1 what to do instead -- `ONE JOB IS ONE LINE AND THE FIGURES ARE IN
 * A POPUP` -- and the Batch is now the fourth list on this surface wearing that
 * grammar.
 *
 * THE SELECT IS THE NAME, WHICH IS WHY THE NAME IS NOT ALSO WRITTEN OUT. Its
 * options are the loadings' names and its value is this one's, so a `.loading-subject`
 * beside it would print the same string twice; the screenshot of the old line
 * shows exactly that, `P/Q 2인치 리허설` in the select and again in the box next
 * to it. What the owner asked for is the name READABLE without opening anything,
 * and the select already is that. The cassette has no such control left, so it is
 * the one fact written out.
 *
 * `cassette piece2` AND NOT `cassette: piece2`. The colon form is the machine's
 * own line and it is drawn above the window, where section 2.2 records it as
 * verbatim. Repeating that string here would put one sentence on the page twice,
 * which is the shape `drive audit`'s `repeatedNotices` counts; the space form is
 * the Job row's own fact grammar, `scan step 8`, which is what this line is being
 * made to match.
 *
 * THE Batch SELECT IS NEVER DISABLED. `편집 모드와 무관하게 늘 쓸 수 있습니다`:
 * choosing which rehearsal to look at is a question about looking, so it stays
 * usable on somebody else's loading too. Everything else on the line writes and
 * is the owner's.
 *
 * IT NAVIGATES RATHER THAN SETTING STATE, because the Batch is in the URL: the
 * list of loadings and the one being read both come off the server, so a
 * different Batch is a different read and not a different component state.
 *
 * THE PEN IS AGAINST THE CASSETTE AND THE TWO PRESSES KEEP THE END.
 * `수정 펜 모양은 cassete piece 바로 오른쪽에 딱 붙어야지.` The line's one auto
 * margin used to be the pen's, so the pen led all three controls to the far end
 * and sat a card's width from the two facts it edits. It is now on the first of
 * the two labelled presses instead.
 *
 * STILL ONE auto MARGIN AND NOT TWO. Flex splits free space equally among every
 * auto margin on a line, so a second one would halve the gap and leave the pen
 * stranded in the middle of it; `.loading-batch > .action-danger` was the last
 * pair of that shape and design-system.css records what it cost.
 */
export default function BatchBar({
  loading,
  summaries,
  answer,
  busy,
  run,
}: {
  readonly loading: Loading;
  /** Every loading this person owns, for the select. Empty of somebody else's. */
  readonly summaries: readonly LoadingSummary[];
  /** The Batch's exposure answer, of which this line prints the minutes alone. */
  readonly answer: BatchExposureEstimate;
  readonly busy: boolean;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [editing, setEditing] = useState(false);

  const editable = loading.mine && !busy;

  return (
    <div className="flow-card">
      {/* The head and not the pack, for the reason design-system.css records on
          `.loading-head`: `.field-pack > :not(.field)` is `flex: 1 0 100%`, so
          the presses at the end of this row were drawn as full-width bars across
          the card. A pack holds boxes. */}
      <div className="loading-head">
        <div className="loading-cells">
          {/* Somebody else's loading is not in this person's own list, so it is
            added as the one option that is showing. Without it the select would
            open on a blank and a 담당자 could not see which Batch they are
            reading. */}
          {/* `catalog` AND NOT `code`, BECAUSE THE OPTIONS ARE NAMES. A Batch is
            born `Batch{n}` and the popup behind the pen renames it to anything up
            to 120 characters, so 176px of `code` would show the reader the front
            of a name they chose and nothing else. The token exists for this:
            `inline-size: max-content` with a 100% cap, which sizes to the widest
            option and stops at the row. */}
          {/* THE WORD IS NOT DRAWN AND THE BOX IS STILL NAMED BY IT.
            `맨 위에 Batch 콤보박스 옆에 Batch 문구 이건 없애도 될것같고.` The
            options are the loadings' names, so the box already reads the Batch
            out; the caption beside it was the one thing on the line that told a
            reader nothing. BlurBox.tsx's `drawCaption` says what survives. */}
          <PickBox
            caption="Batch"
            drawCaption={false}
            width="catalog"
            value={String(loading.id)}
            options={[
              ...(summaries.some((summary) => summary.id === loading.id)
                ? []
                : [{ value: String(loading.id), label: loading.name }]),
              ...summaries.map((summary) => ({
                value: String(summary.id),
                label: summary.name,
              })),
            ]}
            onPick={(picked) => router.push(batchHref(Number(picked)))}
          />
        </div>
        <span className="loading-line-name meta">{`cassette ${loading.cassetteType}`}</span>
        {/* The Batch's own pen, named for the Batch it edits, which is the Job
            row's rule: four chips carry four pens and a name walk takes the first
            match, so a glyph with no word in it says which record it acts on in
            its accessible name. */}
        <button
          type="button"
          className={actionClass({ form: "glyph", tone: "neutral" })}
          disabled={!editable}
          aria-label={`${loading.name} · ${t("betaLoadingEditBatch")}`}
          onClick={() => setEditing(true)}
        >
          <PenIcon />
        </button>
        {/* The same control the empty page offers, so there is one way to make a
            loading rather than two that have to agree about what it sends.

            IT CARRIES THIS LOADING'S OWN RUN. A window states how many loadings
            it runs, so a second Batch for one run is an ordinary arrangement,
            and a press made while looking at a commissioned rehearsal that
            produced a loose one would quietly take the second cassette out of
            the run. Null on the own-process path, which is every loading the
            Batch select here can reach from a flow. */}
        {/* Both carried from the loading on screen, so a second Batch made while
            looking at a run or at a step belongs where the first one does. */}
        <CreateBatchButton
          prominence="quiet"
          ownNames={summaries.map((summary) => summary.name)}
          slotId={loading.slotId}
          flowStepId={loading.flowStepId}
        />
        {/* This Batch alone, whoever built it and whichever slot it is for: a
            담당자 reading somebody else's prints it as they read it. Not while
            one of this page's own commands is being saved, which is what the
            file would be missing. */}
        <PdfDownloadButton path={`/api/beta/ebeam-jobs/${loading.id}/pdf`} label="betaPdfBatch" prominence="quiet" saving={busy} />
        <button
          type="button"
          className={actionClass({
            form: "labelled",
            prominence: "quiet",
            tone: "danger",
          })}
          disabled={!editable}
          aria-expanded={armed}
          onClick={() => setArmed(!armed)}
        >
          {t("betaLoadingDeleteBatch")}
        </button>
      </div>
      {/* `Batch 예상 노광시간만 딱 뜨게 해줘라.` A second line of this card and
          not a sixth item on the line above it: the line above is what the Batch
          IS and this is what it would COST, and a figure wedged between a cassette
          and a delete would be the sixth thing to read in one breath on a line
          the owner is already calling 난잡.

          AND IT IS THE ONLY EXPOSURE FIGURE LEFT ON THE PAGE. What the minutes
          are made of was four more rows in the Job card and unit 247 deleted
          them on the owner's second asking, so nothing crowds this one and
          nothing repeats it. */}
      <BatchExposureHeadline answer={answer} />
      {armed ? (
        <>
          <p className="notice notice-error">{t("betaLoadingDeleteBatchWarning")}</p>
          <div className="record-actions record-confirm">
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "primary",
                tone: "danger",
              })}
              disabled={!editable}
              aria-label={`${loading.name} · ${t("betaDeleteConfirm")}`}
              onClick={() => void run({ type: "delete_loading", batchId: loading.id })}
            >
              {t("betaDeleteConfirm")}
            </button>
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "quiet",
                tone: "neutral",
              })}
              disabled={busy}
              aria-label={`${loading.name} · ${t("cancel")}`}
              onClick={() => setArmed(false)}
            >
              {t("cancel")}
            </button>
          </div>
        </>
      ) : null}
      {/* Mounted on the press, which is what reseeds the two boxes: a popup
          reopened after a 취소 has to show what the Batch holds rather than what
          the abandoned session held. JobList and MarkerDialog are mounted the
          same way for the same reason. */}
      {editing ? (
        <BatchDialog
          loading={loading}
          busy={busy}
          onClose={() => setEditing(false)}
          run={run}
        />
      ) : null}
    </div>
  );
}

/**
 * The two facts the Batch line prints, behind the pen that prints them.
 *
 * ITS 확인 SENDS ONE COMMAND PER FACT THAT MOVED, WHICH IS NOT `MarkerDialog`'S
 * RULE AND IS NOT A DRIFT FROM IT. That file refuses two commands behind one
 * press because its six figures are one set -- `a state where the arm landed and
 * the positions did not` is a Job whose markers disagree with themselves. A name
 * and a cassette are two independent facts with no shared validation, and until
 * this unit each committed on its own anyway: the name on blur, the cassette on
 * change. So an untouched fact sends nothing and a fact that moved sends its own
 * command, which is the same set of writes the two boxes made, now behind one
 * press instead of two gestures.
 *
 * THE NAME GOES FIRST BECAUSE THE CASSETTE IS THE ONE THAT CAN BE REFUSED.
 * `현재 카세트 타입에 없는 window에 이미 배치된 칩/패턴이 있어 변경할 수 없습니다.
 * 먼저 해당 배치를 옮기거나 삭제해주세요.` That refusal lands on the page behind
 * this popup, which is where every refusal on this surface that is not a Job's
 * own lands; ordering it last means the reader meets it with the rename already
 * saved rather than with both still in the air.
 *
 * CHANGING THE CASSETTE IS REFUSED RATHER THAN CASCADED, which is why the select
 * offers both always. Whether a change is allowed depends on where every chip and
 * Job is sitting, and a select cannot say that in a disabled option.
 */
function BatchDialog({
  loading,
  busy,
  onClose,
  run,
}: {
  readonly loading: Loading;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly run: (command: EbeamJobCommand) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<BatchDraft>({
    name: loading.name,
    cassetteType: loading.cassetteType,
  });
  const named = isNamed(draft);

  async function confirm() {
    if (!named) return;
    if (draft.name.trim() !== loading.name) {
      const renamed = await run({
        type: "rename_loading",
        batchId: loading.id,
        name: draft.name.trim(),
      });
      if (!renamed) return;
    }
    if (draft.cassetteType !== loading.cassetteType) {
      await run({
        type: "set_cassette",
        batchId: loading.id,
        cassetteType: draft.cassetteType,
      });
    }
  }

  return (
    <BuilderDialog
      open
      heading={`${loading.name} · ${t("betaLoadingEditBatch")}`}
      canConfirm={named}
      busy={busy}
      onConfirm={() => void confirm()}
      onClose={onClose}
    >
      <BatchFields draft={draft} onChange={setDraft} />
    </BuilderDialog>
  );
}
