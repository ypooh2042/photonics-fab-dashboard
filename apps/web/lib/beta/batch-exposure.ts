/**
 * How long the Batch on the page would take to write, asked of the Batch.
 *
 * `노광은 Batch 단위로 되는거고.` At the machine this figure is what decides how
 * many patterns go into one window, and the builder is a rehearsal of that
 * screen, so a rehearsal that cannot answer it leaves out the one thing the real
 * screen is read for.
 *
 * IT WAS A JOB'S FIGURE FOR ONE DAY AND THAT WAS THIS MODULE'S DEFECT. `f01793c`
 * shipped `현재 Job 기준 예상 노광 시간`, which was a misreading of
 * `JobMaker 페이지에서 예상 노광시간을 보여주는 게 있으면 좋겠어` twice over. The
 * owner meant the Batch total, and the growth they named is not where this put
 * it: `Job 안에 여러 패턴이 있는 경우에 레이어가 많아져서 시간이 늘어나는게
 * 아니라 여러 Job이 있는 경우에 그 사이사이에 cal 시간이 들어가서 시간이
 * 늘어나는거임`. So patterns inside a Job add charge alone, and the Job count is
 * what the per-entry overhead is counted over. The owner runs this column.
 *
 * SO THIS COMPUTES NOTHING, which is exposure-estimate.ts's own rule and the
 * reason that file exists in the shape it does. `reserveExposedJobs` is the whole
 * of the arithmetic; this resolves what a Batch holds into the run of Jobs that
 * function takes. Nothing here may multiply an area by a dose.
 *
 * ONE RESERVATION OVER EVERY JOB, AND THAT IS THE WHOLE DESIGN. The obvious
 * reading is one reservation per Job added together, which charges the 2-minute
 * calibration once per Job and the 30 s setup once per GDS LAYER. Both halves of
 * that are wrong under the owner's model, and the second is what was on screen.
 *
 * ONE DOSE AND ONE CURRENT PER JOB, BECAUSE A JOB HOLDS ONE OF EACH, AND THAT IS
 * WHY THE SUM CANNOT BE TAKEN OVER THE BATCH'S CHARGE. `ebeam_jobs` has a
 * `current_na` and a `dose_uc_cm2` column per row and `loading_placements`
 * carries only a step and a coordinate, so two Jobs of one Batch routinely run at
 * different currents. Time is charge over current, so each Job's charge is
 * divided by its own current and the seconds are what add.
 *
 * `scan_step` IS NOT IN THIS AT ALL. It is the third figure the Job's popup takes
 * and it is not an argument to the time formula, so nothing here reads it. A
 * reader comparing two Batches that differ only in scan step reads one number
 * twice, which is correct and is worth knowing before somebody reports it.
 *
 * Values only from pure modules and types only from the rest, so this is safe in
 * a client bundle; lib/beta/client-bundle-purity.test.ts is the gate.
 */

import { requirementSet } from "./slot-requirements";
import { reserveExposedJobs, type BatchReservation, type ExposureJob, type JobWrite } from "./slot-fit";
import type { LayerId } from "./exposure-layer-pick";
import type { LayoutLayer } from "./layout-analysis";
import { patternKey } from "./loading-pattern-list";
import type { Job, Loading } from "./ebeam-jobs";

/**
 * The lab's one requirement set, which is what keeps the align markers and the
 * field blocks out of these minutes as well as out of a booking's.
 *
 * THE THIRD COPY OF THIS LINE AND THE THIRD REASON FOR IT. exposure-estimate.ts
 * names it because a calculator with no slot in hand would otherwise price a
 * merged layout 33 times high; exposure-layer-pick.ts names it because a figure
 * revealing layer 100 covers every pattern under it. Here it is because a
 * rehearsal is not a booking and has no slot to ask at all -- a loading can be
 * filed under a run or under nothing. REQUIREMENT_SET_NAMES holds `kanc_ebeam_v1`
 * alone and every window this lab opens carries it, so naming it is naming the
 * set a booking of these patterns would reach.
 */
const THE_SET = requirementSet("kanc_ebeam_v1");

/**
 * One pattern a Job writes: the layout's measured layers and which of them this
 * rehearsal exposes.
 *
 * `chosen` IS THE REHEARSAL'S PICK AND NOT THE STEP'S PLAN, which is
 * `PatternSlot.exposedLayers` and that field's docblock holds why the two are
 * deliberately unjoined. A booking is priced off the step's `exposures[].layers`;
 * this is what the person at the machine means to write on the day.
 *
 * NULL AND EMPTY BOTH MEAN EVERY LAYER THE LAYOUT DRAWS. That is `PatternPick`'s
 * own reading -- a stored list of every layer goes stale the moment the layout is
 * re-uploaded with one more -- and the `set_pattern` command already normalises
 * an emptied tick list to null on the way in. The empty arm is here for a
 * hand-edited row, and it is what keeps this figure agreeing with the pattern
 * preview, whose `figureLayerKeys` reads an empty pick the same way.
 */
export interface JobPattern {
  readonly layers: readonly LayoutLayer[];
  readonly chosen: readonly LayerId[] | null;
}

/**
 * The patterns one Job's placements resolve to, in placement order.
 *
 * THE PATTERN LIST IS THE AUTHORITY AND THE PLACEMENT TABLE IS NOT, which is
 * loading-preview.ts's rule and has to be the same one here: `노광을 안 할 수도
 * 있는거니까 시간 모자라서`, so a placement whose pattern has been taken out of
 * the list is a rectangle the machine will not shoot, and minutes that counted
 * it would be minutes for an exposure nobody is going to make. That one test
 * also covers a source that was deleted, because a deleted step or layout is one
 * the list does not hold.
 *
 * THE JOIN IS ON `patternKey` AND NOT ON A STEP ID, which is the whole of what
 * this unit changed in this file: a pattern may be a flow step or one of the
 * person's own uploads, and the two id spaces overlap. Nothing about the
 * arithmetic below moves, because a pattern contributes its layers and its layer
 * narrowing and nothing else, and both sources answer both.
 *
 * ONE LAYOUT MAY ARRIVE TWICE AND BOTH COPIES COUNT. Two chips can name one
 * layout and each has its own step, so a Job can hold both with different layer
 * picks. The beam writes the file twice, so the area is counted twice; nothing
 * about the overhead moves, because the overhead is per Job.
 */
export function jobPatterns(loading: Loading, job: Job): readonly JobPattern[] {
  return job.placements.flatMap((placement) => {
    if (placement.pattern === null) return [];
    const key = patternKey(placement.pattern);
    const pattern = loading.patterns.find((entry) => patternKey(entry) === key);
    if (pattern === undefined) return [];
    return [{ layers: pattern.layoutLayers, chosen: pattern.exposedLayers }];
  });
}

/** What one Job of the Batch holds, as the three things its write time comes from. */
export interface BatchJobInput {
  /**
   * Whatever the caller identifies this Job by, echoed on its share.
   *
   * A KEY RATHER THAN A POSITION, because the surface reading one Job's line
   * holds a `JobId` from a radio and not an index into this array. Indexing by
   * position would couple the two lists silently, and a Job deleted between a
   * render and a press is exactly the case that coupling gets wrong.
   */
  readonly key: number;
  readonly patterns: readonly JobPattern[];
  readonly doseUcCm2: number | null;
  readonly beamCurrentNa: number | null;
}

/**
 * One Job's line under the Batch total: what the beam spends on it, or why it
 * spends nothing.
 *
 * TWO OF THE THREE ARMS ARE THE BATCH'S OWN REFUSALS READ ONE JOB DOWN, and they
 * keep those spellings for the reason exposure-estimate.ts keeps `priceExposure`'s.
 * `no_pattern` and `no_exposed_layer` ask for different things -- place a
 * pattern, against untick the marker layer -- and a reader handed the wrong one
 * goes looking in the wrong list.
 *
 * NEITHER OF THEM REFUSES THE BATCH, which is the question the Batch unit asks
 * that a Job's figure never did. Three Jobs of four write fine when the fourth
 * holds nothing, so the fourth's line says so and the Batch's figure stands. It
 * does not carry a `PER_JOB_SECONDS` either, which is `chargedJobCount`'s own
 * argument.
 */
export type JobExposureShare =
  | { readonly key: number; readonly kind: "written"; readonly write: JobWrite }
  | { readonly key: number; readonly kind: "no_pattern" }
  | { readonly key: number; readonly kind: "no_exposed_layer" };

/**
 * The builder's answer, or why there is no figure to give.
 *
 * THREE OF THE FOUR REFUSALS ARE SPELT AS exposure-estimate.ts SPELLS THEM, down
 * to the names, because `dose_missing`, `current_missing` and `no_exposed_layer`
 * are one rule read on a third surface rather than a third rule that happens to
 * agree today. bookings.ts holds the first and the third under those same names.
 *
 * `no_exposed_layer` IS A REFUSAL AND NOT A ZERO, which is the half a calculator
 * is tempted to get wrong twice over here. `reserveExposedJobs` over nothing
 * written answers two minutes, because the write time is nothing and the fixed
 * calibration is not, and a Batch showing `2 분` for patterns narrowed to the
 * marker layer would read as an exposure that writes nothing taking two minutes.
 *
 * `no_pattern` IS THE FOURTH AND IT COVERS A BATCH WITH NO JOB AS WELL AS A
 * BATCH WHOSE JOBS ARE ALL EMPTY. Both are one ask -- place a pattern -- and a
 * Batch is born holding neither a Job nor a placement, so it is the ordinary
 * state a reader meets first. A per-Job version of the same two arms is
 * `JobExposureShare`, and the Batch refuses only when NO Job writes.
 *
 * `current_missing` AND `dose_missing` CANNOT BE REACHED FROM THIS PAGE and are
 * in the union anyway, which is the same argument exposure-estimate.ts makes for
 * its own current arm: `CHECK (current_na > 0)` and `CHECK (dose_uc_cm2 > 0)`
 * hold every stored row, and `number` cannot say "positive and finite", so a
 * caller holding a hand-edited row can still hand this a zero. Dividing a charge
 * by it reports Infinity for every second, and `Math.ceil(Infinity / 60)` is
 * Infinity, which a surface that trusted the number would print as the minutes.
 *
 * ONE BAD JOB REFUSES THE WHOLE BATCH, and that is the one place this does not
 * follow `JobExposureShare`. A Job writing nothing contributes nothing and the
 * total is still true; a Job dividing by nought makes the total Infinity, and
 * there is no honest Batch figure to print beside the line that explains it.
 */
export type BatchExposureEstimate =
  | {
      readonly kind: "estimated";
      readonly reservation: BatchReservation;
      /** One per Job the caller named, in that order. */
      readonly shares: readonly JobExposureShare[];
    }
  | { readonly kind: "current_missing" }
  | { readonly kind: "dose_missing" }
  | { readonly kind: "no_pattern" }
  | { readonly kind: "no_exposed_layer" };

export function estimateBatchExposure({
  jobs,
}: {
  readonly jobs: readonly BatchJobInput[];
}): BatchExposureEstimate {
  // The current, then the dose, then the patterns, which is `priceExposure`'s
  // order and `estimateLayoutExposure`'s, read one Job at a time. A Batch
  // holding one hand-edited row refuses before anything is summed, because an
  // Infinity added into a total is a figure a reader cannot tell from a long
  // exposure.
  const priced: ExposureJob[] = [];
  for (const job of jobs) {
    const { beamCurrentNa, doseUcCm2 } = job;
    if (!positive(beamCurrentNa)) return { kind: "current_missing" };
    if (!positive(doseUcCm2)) return { kind: "dose_missing" };
    priced.push({
      beamCurrentNa,
      patterns: job.patterns.map((pattern) => ({
        layers: pattern.layers,
        set: THE_SET,
        exposures: [
          {
            doseUcCm2,
            layers: pattern.chosen === null || pattern.chosen.length === 0 ? null : pattern.chosen,
          },
        ],
      })),
    });
  }
  if (jobs.every((job) => job.patterns.length === 0)) return { kind: "no_pattern" };

  const reservation = reserveExposedJobs({ jobs: priced });
  if (reservation.chargedJobCount === 0) return { kind: "no_exposed_layer" };

  return {
    kind: "estimated",
    reservation,
    shares: jobs.map((job, index) => shareOf(job, reservation.jobs[index])),
  };
}

/**
 * A figure the arithmetic can divide by or multiply with.
 *
 * `number` cannot say "positive and finite", and this is the guard that stands
 * in for what the type could not do. It narrows, which is why the loop above
 * builds its run rather than mapping over one.
 */
function positive(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0;
}

function shareOf(job: BatchJobInput, write: JobWrite): JobExposureShare {
  if (job.patterns.length === 0) return { key: job.key, kind: "no_pattern" };
  if (write.patternLayerCount === 0) return { key: job.key, kind: "no_exposed_layer" };
  return { key: job.key, kind: "written", write };
}

/** Every Job of a loading as this module's input, in the order the Batch names them. */
export function batchJobs(loading: Loading): readonly BatchJobInput[] {
  return loading.jobs.map((job) => ({
    key: Number(job.id),
    patterns: jobPatterns(loading, job),
    doseUcCm2: job.doseUcCm2,
    beamCurrentNa: job.currentNa,
  }));
}
