"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { seatLetterSchema, type SeatLetter } from "@/lib/beta/cassette";
import type { EbeamJobCommand, Job, JobId, Loading } from "@/lib/beta/ebeam-jobs";
import { factRun } from "@/lib/beta/fact-run";
import { belowFloor, markerRun } from "@/lib/beta/loading-view";
import DeleteButton from "../DeleteButton";
import { PenIcon, PlusIcon, TargetIcon } from "../glyphs";
import BuilderDialog from "./BuilderDialog";
import MarkerDialog from "./MarkerDialog";
import MarkerFields, { blankDraft, markersOf, type MarkerDraft } from "./MarkerFields";
import { PickBox } from "./BlurBox";
import { NumberBox } from "./DialogBox";
import ReorderHandle from "./ReorderHandle";
import { useListReorder } from "./useListReorder";

/**
 * The Jobs. One line per shot the machine will make.
 *
 * ONE JOB IS ONE LINE AND THE FIGURES ARE IN A POPUP. `Job도 비슷하게 그런
 * 형식으로.` The row used to carry a radio and four boxes committing on blur, so
 * three Jobs were twelve boxes of standing edit surface; now it carries the
 * radio, the figures as a fact run, and three 20px cells.
 *
 * THE FOUR FIGURES COMMIT TOGETHER, WHICH THE POPUP MAKES STRUCTURAL. `어느 칸에서
 * 빠져나오든 셋을 함께 커밋합니다`, because `최소 scan step이 current와 dose에 함께
 * 걸려 있기` -- one at a time would check a new scan step against the sibling
 * figures still in the database. The row used to hold one draft across three
 * boxes to get that; a dialog whose 확인 is the one write gets it for nothing,
 * and the window rides along, so the refused case cannot leave the Job in a
 * window nobody is looking at.
 *
 * THE FLOOR IS SHOWN BESIDE THE scan step BOX AND NEVER TYPED INTO IT. The spec
 * asked for a prefill and `d8ebf5c` reversed it on 2026-12-14, which is this
 * project's own reading of its own spec and not the owner's ruling: the floor
 * moves when current or dose moves, so refilling destroys a figure somebody
 * chose on purpose, and unit 1 measured `scanStep 40` storing cleanly against a
 * floor of 8. Unit 1 published the floor twice for exactly this -- a Job's own
 * `minScanStep` for what is stored, and the `scan_step_floor` command for a pair
 * nobody has saved -- and the floor is asked for as the reader types, so the
 * sentence is already on screen when they reach 확인.
 *
 * A RADIO IS NOT DISABLED IN A READ-ONLY LOADING. `라디오에는 disabled가 없어 보기
 * 모드에서도 고를 수 있습니다`: which Job the canvas draws in bold is a question
 * about looking, and the 담당자 reading somebody else's rehearsal is the person
 * who most needs to ask it.
 *
 * REFUSALS STACK PER JOB. `한 Job을 고쳤다고 다른 Job의 미해결 오류가 지워지지
 * 않습니다`, which is the caller's map rather than this component's state.
 */

/** What is typed into one Job's popup and not yet committed. */
interface JobDraft {
  readonly currentNa: string;
  readonly doseUcCm2: string;
  readonly scanStep: string;
  readonly windowKey: SeatLetter;
}

/**
 * The key a floor is cached under, which is the typed pair itself.
 *
 * A CACHE KEYED ON THE PAIR IS ALSO THE RACE GUARD. The floor is asked for as
 * the reader types, so several answers are in flight at once and the last to
 * arrive is not the last to have been asked for. Keyed on what was asked, a late
 * answer lands under its own pair and can never be read as the floor for
 * another.
 */
function pairKey(currentNa: string, doseUcCm2: string): string {
  return `${currentNa.trim()}|${doseUcCm2.trim()}`;
}

function positive(raw: string): number | null {
  const value = Number(raw.trim());
  return raw.trim() !== "" && Number.isFinite(value) && value > 0 ? value : null;
}

function natural(raw: string): number | null {
  const value = positive(raw);
  return value !== null && Number.isInteger(value) ? value : null;
}

/**
 * THE THREE SENTENCES §2.4 ASKS FOR, SAID HERE BECAUSE THE WIRE CANNOT SAY THEM.
 *
 * `현재 카세트 타입에서...` and the scan step floor are real refusal codes the
 * server raises and the dictionary maps. These three are not. The commands'
 * schema takes `currentNa: z.number().positive()`, `doseUcCm2` the same and
 * `scanStep: z.number().int().positive()`, so an empty or negative box fails
 * the parse, and a parse failure is one generic `bad_request` for all of them --
 * `Number("")` is NaN and NaN is just as unparseable as `-3`. The old screen
 * answers each with its own words, which the spec lists at lines 894-896, and
 * the wire cannot carry them because a parse failure has no arm to name.
 */
function paramProblems(draft: JobDraft): {
  readonly currentNa: boolean;
  readonly doseUcCm2: boolean;
  readonly scanStep: boolean;
} {
  return {
    currentNa: positive(draft.currentNa) === null,
    doseUcCm2: positive(draft.doseUcCm2) === null,
    scanStep: natural(draft.scanStep) === null,
  };
}

/**
 * The floor for a pair nobody has saved, straight off the one command that
 * writes nothing.
 *
 * Not routed through the page's `run`, because this is not a write: it must not
 * set the page busy, must not clear a Job's standing refusal and must not
 * replace the loading. A failure answers null, which draws no sentence.
 */
async function askScanStepFloor(currentNa: number, doseUcCm2: number): Promise<number | null> {
  const result = await postBeta<{ minScanStep?: number }>("/api/beta/ebeam-jobs", {
    type: "scan_step_floor",
    currentNa,
    doseUcCm2,
  });
  return result.ok && typeof result.data.minScanStep === "number" ? result.data.minScanStep : null;
}

/**
 * The popup, for adding a Job and for editing one.
 *
 * `NEW_JOB`'S FIGURES ARE WRITTEN HERE AS WELL AS IN THE MODULE, and that is the
 * one duplication on this screen worth having. `5nA / 350µC/cm² / 8` is what the
 * old builder gives a Job it creates; the module still fills them in for a
 * command that names none, which is what keeps every older caller working, and
 * the popup has to SHOW them because a reader looking at four empty boxes cannot
 * tell what pressing 확인 would make.
 *
 * THE MARKERS ARE HERE ON THE PRESS THAT CREATES AND NOWHERE ELSE ON THIS POPUP.
 * `마커 설정을 Job 생성할 때 입력 팝업창에서도 값을 설정할 수 있게 해줘.` A Job
 * that does not exist yet cannot be reached by the row's crosshair, so without
 * this the only way to state a marker is to make a Job and then go back and open
 * a second popup. A Job that DOES exist has that crosshair, so repeating the six
 * boxes under the pen would be two doors to one write and a second place for the
 * next marker to be forgotten.
 *
 * ITS MARK BOXES OPEN EMPTY. Marks are made and placed differently by different
 * people, so no template's figures are typed in for the reader, and 확인 waits
 * until the arm, the width and the two marks P and Q are typed.
 */
export function JobDialog({
  open,
  job,
  loading,
  busy,
  onClose,
  run,
}: {
  readonly open: boolean;
  /** The Job being edited, or null for the press that adds one. */
  readonly job: Job | null;
  readonly loading: Loading;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly run: (command: EbeamJobCommand, jobId: JobId | null) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<JobDraft>({
    currentNa: String(job?.currentNa ?? 5),
    doseUcCm2: String(job?.doseUcCm2 ?? 350),
    scanStep: String(job?.scanStep ?? 8),
    windowKey: job?.window.letter ?? loading.defaultWindow.letter,
  });
  const [floors, setFloors] = useState<ReadonlyMap<string, number>>(
    job === null ? new Map() : new Map([[pairKey(String(job.currentNa), String(job.doseUcCm2)), job.minScanStep]]),
  );
  const [markerDraft, setMarkerDraft] = useState<MarkerDraft>(blankDraft);

  const problems = paramProblems(draft);
  const floor = floors.get(pairKey(draft.currentNa, draft.doseUcCm2)) ?? null;
  const under = belowFloor(draft.scanStep, floor);
  // The marker boxes are on this popup only while it creates, so an edit's 확인
  // cannot be held back by a marker nobody can see or fix from here.
  const markers = job === null ? markersOf(markerDraft) : null;
  const sound =
    !problems.currentNa &&
    !problems.doseUcCm2 &&
    !problems.scanStep &&
    !under &&
    (job !== null || markers !== null);

  /**
   * The floor for a typed pair, asked at most once per pair.
   *
   * No debounce, deliberately. The command runs one pure function over the
   * admin's dwell settings and writes nothing, and a pair already held costs no
   * request, so typing `350` asks three times and then never again for any of
   * the three. A timer here would be state to tear down on unmount for a saving
   * nobody can measure.
   */
  async function askFloor(next: JobDraft) {
    const currentNa = positive(next.currentNa);
    const doseUcCm2 = positive(next.doseUcCm2);
    if (currentNa === null || doseUcCm2 === null) return;
    const key = pairKey(next.currentNa, next.doseUcCm2);
    if (floors.has(key)) return;
    const answer = await askScanStepFloor(currentNa, doseUcCm2);
    if (answer !== null) setFloors((held) => new Map(held).set(key, answer));
  }

  function type(change: Partial<JobDraft>) {
    const next = { ...draft, ...change };
    setDraft(next);
    void askFloor(next);
  }

  function confirm() {
    const params = {
      currentNa: Number(draft.currentNa),
      doseUcCm2: Number(draft.doseUcCm2),
      scanStep: Number(draft.scanStep),
      windowKey: draft.windowKey,
    };
    if (job === null) {
      if (markers === null) return;
      void run({ type: "add_job", batchId: loading.id, ...params, markers }, null);
    } else void run({ type: "edit_job", jobId: job.id, ...params }, job.id);
  }

  /* THE FLOOR IS THE SENTENCE BESIDE THE BOX, and that sentence turns into the
     old builder's own refusal when the typed figure is below it.
     `betaLoadingScanStepBelow` carries `장비 스펙상 이 current/dose 조건에서 scan
     step은 최소 {n} 이상이어야 합니다` with the number back in it, which the
     wire's refusal had to drop because a code carries no detail. */
  const scanStepSentence = problems.scanStep
    ? { text: t("betaLoadingScanStepNatural"), error: true }
    : floor === null
      ? null
      : {
          text: under
            ? t("betaLoadingScanStepBelow").replace("{min}", String(floor))
            : t("betaLoadingScanStepFloor").replace("{min}", String(floor)),
          error: under,
        };

  return (
    <BuilderDialog
      open={open}
      heading={job === null ? t("betaLoadingAddJob") : `${job.name} · ${t("betaLoadingEditJob")}`}
      canConfirm={sound}
      busy={busy}
      onConfirm={confirm}
      onClose={onClose}
    >
      <div className="loading-dialog-fields">
        <NumberBox
          caption="current(nA)"
          width="digits"
          value={draft.currentNa}
          onType={(raw) => type({ currentNa: raw })}
        />
        <NumberBox
          caption="dose(µC/cm²)"
          width="digits"
          value={draft.doseUcCm2}
          onType={(raw) => type({ doseUcCm2: raw })}
        />
        <NumberBox
          caption="scan step"
          width="digits"
          value={draft.scanStep}
          onType={(raw) => type({ scanStep: raw })}
        />
        <PickBox
          caption="window"
          width="digits"
          value={draft.windowKey}
          options={loading.windows.map((option) => ({
            value: option.letter,
            label: option.letter,
          }))}
          onPick={(picked) => type({ windowKey: seatLetterSchema.parse(picked) })}
        />
      </div>
      {problems.currentNa ? (
        <p className="notice notice-error">{t("betaLoadingCurrentPositive")}</p>
      ) : null}
      {problems.doseUcCm2 ? (
        <p className="notice notice-error">{t("betaLoadingDosePositive")}</p>
      ) : null}
      {scanStepSentence === null ? null : (
        <p className={scanStepSentence.error ? "notice notice-error" : "step-sum"}>
          {scanStepSentence.text}
        </p>
      )}
      {job === null ? (
        <>
          <p className="caption-strong loading-dialog-section">{t("betaLoadingMarkers")}</p>
          <MarkerFields
            draft={markerDraft}
            busy={busy}
            onType={(change) => setMarkerDraft({ ...markerDraft, ...change })}
          />
        </>
      ) : null}
    </BuilderDialog>
  );
}

/**
 * The radio that says which Job is being looked at, with the Job's own name
 * beside it.
 *
 * `이름은 읽기 전용입니다. 시스템이 Job1, Job2로 붙이고 사용자가 못 고칩니다.` So
 * there is no box for the name anywhere, the popup included, and the word is what
 * you press to select the Job.
 */
function JobRadio({
  job,
  selected,
  onSelect,
}: {
  readonly job: Job;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  const { t } = useLanguage();

  return (
    <label className="loading-pick">
      <input
        type="radio"
        name="loading-job"
        /* The Job's name is in the control's own name as well as in the text
           beside it, because the visible word is the name alone and a reader
           standing on it has to hear what the press does. */
        aria-label={`${job.name} · ${t("betaLoadingSelectJob")}`}
        checked={selected}
        onChange={onSelect}
      />
      {/* The colon is the owner's own line shape, `Chip1: Window B • ...`, and it
          goes inside the radio's label so the name and its separator cannot
          drift apart when one list is restyled. */}
      <span className="loading-subject">{`${job.name}: `}</span>
    </label>
  );
}

export default function JobList({
  loading,
  selectedJobId,
  failures,
  busy,
  onSelect,
  run,
}: {
  readonly loading: Loading;
  readonly selectedJobId: JobId | null;
  /** One refusal per Job, keyed by its id. Held by the caller so a fix to one Job clears only that one. */
  readonly failures: ReadonlyMap<number, PostFailure>;
  readonly busy: boolean;
  readonly onSelect: (id: JobId) => void;
  readonly run: (command: EbeamJobCommand, jobId: JobId | null) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [armed, setArmed] = useState<JobId | null>(null);
  const [editing, setEditing] = useState<JobId | null>(null);
  const [marking, setMarking] = useState<JobId | null>(null);
  const [adding, setAdding] = useState(false);
  const editable = loading.mine && !busy;

  const reorder = useListReorder({
    count: loading.jobs.length,
    editable,
    onMove: (from, toPosition) => {
      const moving = loading.jobs[from];
      if (moving === undefined) return;
      const without = loading.jobs.filter((_, index) => index !== from);
      const at = Math.min(Math.max(toPosition, 1), loading.jobs.length);
      void run(
        {
          type: "reorder_jobs",
          batchId: loading.id,
          jobIds: [...without.slice(0, at - 1), moving, ...without.slice(at - 1)].map(
            (job) => job.id,
          ),
        },
        null,
      );
    },
  });

  // `reorder.listRef` inline is refused by `react-hooks/refs`; useListReorder.ts says why.
  const { listRef } = reorder;

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaLoadingJobsHeading")}</span>
        <button
          type="button"
          className={`${actionClass({ form: "glyph", tone: "neutral" })} loading-add`}
          disabled={!editable}
          aria-label={t("betaLoadingAddJob")}
          onClick={() => setAdding(true)}
        >
          <PlusIcon />
        </button>
      </div>
      {loading.jobs.length === 0 ? <p className="meta">{t("betaLoadingJobsNone")}</p> : null}
      <div className="loading-lines" ref={listRef}>
        {loading.jobs.map((job, index) => {
          const failure = failures.get(Number(job.id));
          return (
            <div
              className="loading-line loading-line-job"
              key={job.id}
              data-reorder-row={index}
              data-dragging={reorder.draggingAt === index ? "true" : undefined}
              data-drop={reorder.dropBefore === index ? "before" : undefined}
            >
              <JobRadio
                job={job}
                selected={job.id === selectedJobId}
                onSelect={() => onSelect(job.id)}
              />
              <span className="loading-line-name meta">
                {factRun([
                  `Window ${job.window.letter}`,
                  `${job.currentNa}nA`,
                  `${job.doseUcCm2}µC/cm²`,
                  `scan step ${job.scanStep}`,
                ])}
              </span>
              <ReorderHandle
                name={`${t("betaLoadingJobOrderHandle")} ${job.name}`}
                dragging={reorder.draggingAt === index}
                index={index}
              {...reorder.handlers}
              />
              <button
                type="button"
                className={actionClass({ form: "glyph", tone: "neutral" })}
                disabled={!editable}
                aria-label={`${job.name} · ${t("betaLoadingEditJob")}`}
                onClick={() => setEditing(job.id)}
              >
                <PenIcon />
              </button>
              {/* A SECOND GLYPH AND NOT SIX MORE BOXES IN THE FIRST POPUP. The
                  pen's four figures are what the machine takes together and
                  refuses together; markers are six more that no floor couples to,
                  and the machine itself asks the two on two screens. The crosshair
                  is the picture an alignment target has everywhere, which is why
                  it is not the plus every 추가 on this surface wears. */}
              <button
                type="button"
                className={actionClass({ form: "glyph", tone: "neutral" })}
                disabled={!editable}
                aria-label={`${job.name} · ${t("betaLoadingEditMarkers")}`}
                onClick={() => setMarking(job.id)}
              >
                <TargetIcon />
              </button>
              <DeleteButton
                subject={job.name}
                armed={armed === job.id}
                disabled={!editable}
                onPress={() => setArmed(armed === job.id ? null : job.id)}
              />
              <p className="step-sum loading-line-sub">{markerRun(job.markers)}</p>
              {armed === job.id ? (
                <div className="loading-line-confirm">
                  <p className="notice notice-error">{t("betaLoadingDeleteJobWarning")}</p>
                  <div className="record-actions record-confirm">
                    <button
                      type="button"
                      className={actionClass({
                        form: "labelled",
                        prominence: "primary",
                        tone: "danger",
                      })}
                      disabled={!editable}
                      aria-label={`${job.name} · ${t("betaDeleteConfirm")}`}
                      onClick={async () => {
                        if (await run({ type: "delete_job", jobId: job.id }, job.id)) {
                          setArmed(null);
                        }
                      }}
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
                      aria-label={`${job.name} · ${t("cancel")}`}
                      onClick={() => setArmed(null)}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </div>
              ) : null}
              {failure === undefined ? null : (
                <p className="notice notice-error loading-line-confirm">{t(failure.key)}</p>
              )}
            </div>
          );
        })}
      </div>
      {adding ? (
        <JobDialog
          key="add"
          open
          job={null}
          loading={loading}
          busy={busy}
          onClose={() => setAdding(false)}
          run={run}
        />
      ) : null}
      {loading.jobs.map((job) =>
        editing === job.id ? (
          <JobDialog
            key={`edit-${job.id}`}
            open
            job={job}
            loading={loading}
            busy={busy}
            onClose={() => setEditing(null)}
            run={run}
          />
        ) : null,
      )}
      {/* Mounted per Job only while that Job's popup is open, which is what
          reseeds the draft: a dialog reopened after a 취소 has to show what the
          row holds rather than what the abandoned session held. */}
      {loading.jobs.map((job) =>
        marking === job.id ? (
          <MarkerDialog
            key={`markers-${job.id}`}
            job={job}
            busy={busy}
            onClose={() => setMarking(null)}
            run={run}
          />
        ) : null,
      )}
    </div>
  );
}
