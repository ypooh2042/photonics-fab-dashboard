import { readFileSync } from "node:fs";
import { getDb } from "@/lib/db";
import { AccountError } from "./errors";
import { layerKey } from "./exposure-layer-pick";
import { MARK_LAYER } from "./align-marks";
import {
  addAlignMarks,
  analyzeLayout,
  convertLayoutToPositive,
  reanalyzeLayout,
  type AnalysisBase,
} from "./layout-analysis";
import { LAYOUT_ANALYSIS_FAILURES, type LayoutAnalysisFailure } from "./layout-analysis-state";
import {
  claimNextLayoutAnalysis,
  failLayoutAnalysis,
  finishLayoutAnalysis,
  landConversion,
  readConversionBase,
  requeueInterruptedAnalyses,
  type LayoutAnalysisJob,
  type PendingConversion,
} from "./layouts";

/**
 * The one place a layout gets analyzed: at most one analysis at a time in this
 * server process, oldest upload first.
 *
 * WHY ONE AT A TIME. The owner's own layout takes 106 s and a 6.19 GB peak in
 * the analyzer, on a machine with about 17 GB free. Two at once is a peak this
 * machine may not have, so the queue runs them in turn: 메모리를 많이 먹는 게
 * 문제긴 한데, 한번에 분석하는게 아니라 차례대로 분석하게 하면 되는 문제.
 *
 * THE DATABASE IS THE QUEUE. Nothing about which layout is next lives in this
 * process: each turn claims the oldest `waiting` row, so an upload, a 다시 분석
 * and a restart all reach the queue the same way, by being a row in that state.
 * `requeueInterruptedAnalyses` at server start is what makes a restart
 * mid-analysis converge (instrumentation.ts calls `resumeLayoutAnalysis`).
 *
 * A CONVERSION IS ONE TURN OF THIS QUEUE, the tone conversion's moat or 정렬
 * 마크 추가's marks, convert then analyze in the same claim, for the reason
 * everything else here is one at a time: the analyzer runs its klayout work
 * serially, so a conversion run anywhere else waits behind this queue's work or
 * holds it up, and one abandoned by its caller keeps holding it.
 *
 * ON `globalThis`, because Next bundles the instrumentation hook and each route
 * separately and a module-level flag would then exist once per bundle, which is
 * one queue per bundle running side by side.
 */
interface QueueState {
  running: boolean;
}

const QUEUE_KEY = Symbol.for("fab-dashboard.layout-analysis-queue");

function queueState(): QueueState {
  const holder = globalThis as typeof globalThis & { [QUEUE_KEY]?: QueueState };
  holder[QUEUE_KEY] ??= { running: false };
  return holder[QUEUE_KEY];
}

function failureOf(error: unknown): LayoutAnalysisFailure {
  const known = LAYOUT_ANALYSIS_FAILURES.find((failure) => error instanceof AccountError && error.code === failure);
  if (known !== undefined) return known;
  console.error("layout analysis failed", error);
  return "internal";
}

/**
 * The job whose bytes are the layout's own: the claimed one, or the one its
 * conversion landed. Null for a layout deleted meanwhile.
 */
async function convertedJob(job: LayoutAnalysisJob): Promise<LayoutAnalysisJob | null> {
  if (job.conversion === null) return job;
  return landConversion(getDb(), job, await convertedBytes(job, job.conversion));
}

/** What the analyzer answers for the conversion the layout waits on. */
function convertedBytes(job: LayoutAnalysisJob, conversion: PendingConversion): Promise<Buffer> {
  const gds = readFileSync(job.gdsPath);
  switch (conversion.kind) {
    case "tone":
      return convertLayoutToPositive(
        gds,
        job.originalFilename,
        conversion.layers.map(layerKey),
        conversion.isolationGapUm,
      );
    case "marks":
      return addAlignMarks(gds, job.originalFilename, conversion.marks);
  }
}

/**
 * What the analyzer says about the job's bytes. Marks with their source's
 * analysis to start from change only the marker layer, so the analyzer is told
 * that and reuses the rest; `PendingConversion`'s `base` says what that saves.
 */
function analysisOf(job: LayoutAnalysisJob, base: AnalysisBase | null) {
  const gds = readFileSync(job.gdsPath);
  return base === null
    ? analyzeLayout(gds, job.originalFilename)
    : reanalyzeLayout(gds, job.originalFilename, [layerKey(MARK_LAYER)], base);
}

async function analyzeOne(claimed: LayoutAnalysisJob): Promise<void> {
  const db = getDb();
  const startedAt = Date.now();
  console.info(`layout analysis ${claimed.id} started${claimed.conversion === null ? "" : " with its conversion"}`);
  try {
    const base = readConversionBase(claimed);
    const job = await convertedJob(claimed);
    const landing = job === null ? "gone" : finishLayoutAnalysis(db, job, await analysisOf(job, base));
    const outcome = landing === "landed" ? "ready" : "discarded, layout deleted";
    console.info(`layout analysis ${claimed.id} ${outcome} after ${Date.now() - startedAt} ms`);
  } catch (error) {
    const failure = failureOf(error);
    failLayoutAnalysis(db, claimed, failure);
    console.info(`layout analysis ${claimed.id} failed (${failure}) after ${Date.now() - startedAt} ms`);
  }
}

/**
 * Runs the queue until nothing is waiting, then stops. `running` is cleared in
 * the same synchronous turn as the claim that found nothing, so an upload
 * landing a moment later finds the queue stopped and starts it again rather
 * than handing its row to a loop that has already decided to end.
 */
async function drain(state: QueueState): Promise<void> {
  for (;;) {
    let job: LayoutAnalysisJob | null;
    try {
      job = claimNextLayoutAnalysis(getDb());
    } catch (error) {
      state.running = false;
      console.error("layout analysis queue stopped", error);
      return;
    }
    if (job === null) {
      state.running = false;
      return;
    }
    try {
      await analyzeOne(job);
    } catch (error) {
      // Only the failure's own write can reach here. The row stays `analyzing`
      // and the next server start puts it back in the queue.
      console.error(`layout analysis ${job.id} could not record its outcome`, error);
    }
  }
}

/** Starts the queue if it is not already running. Call it after anything that leaves a layout `waiting`. */
export function kickLayoutAnalysis(): void {
  const state = queueState();
  if (state.running) return;
  state.running = true;
  void drain(state);
}

/**
 * At server start: whatever a restart cut off goes back in the queue, then the
 * queue starts. Answers how many were requeued.
 *
 * ONLY WHILE THIS PROCESS IS ANALYZING NOTHING. The claim happens in the same
 * synchronous turn that sets `running`, so an idle queue here holds no row and
 * every `analyzing` row is a dead process's. A running one holds exactly one,
 * and putting that back would have the analyzer draw it twice.
 */
export function resumeLayoutAnalysis(): number {
  if (queueState().running) return 0;
  const requeued = requeueInterruptedAnalyses(getDb());
  if (requeued > 0) console.info(`layout analysis: ${requeued} interrupted analysis requeued`);
  kickLayoutAnalysis();
  return requeued;
}
