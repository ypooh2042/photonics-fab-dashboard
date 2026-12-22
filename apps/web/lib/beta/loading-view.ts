import type { AlignmentMarkers } from "./alignment-markers";
import { findWindow, type CassetteType, type CassetteWindow, type SeatLetter } from "./cassette";
import { chipFill, jobAccent, jobAccentInk } from "./loading-canvas";
import { factRun, NBSP } from "./fact-run";
import { patternKey, type PickedLayer } from "./loading-pattern-list";
import { patternFrame, type PatternFrame } from "./pattern-frame";
import { slotDetailHref } from "./slot-calendar";
import type { JobId, Loading, LoadingChipId, PlacementId, SavedLoading } from "./ebeam-jobs";

/**
 * WHAT THE BUILDER'S RIGHT-HAND COLUMN IS LOOKING AT, derived from one loading
 * and two choices the reader has made: which window the canvas shows and which
 * Job the radio holds.
 *
 * It is a module rather than arithmetic in the component for the two things the
 * spec's own list of easy mistakes names, both of which are a derivation and
 * both of which a test can hold:
 *
 * A LETTER IS NOT A WINDOW. `A는 카세트마다 다른 창입니다. piece1에서 8mm,
 * piece2에서 28mm입니다.` The reader's choice is a letter, so resolving it
 * against the loading's current cassette is the one place that pair is made, and
 * a letter that is a wafer seat on the cassette now in the select has to fall
 * back rather than draw nothing.
 *
 * THE CANVAS DRAWS EVERY JOB IN THE WINDOW. `선택된 Job만 그리면 Job끼리 겹치는
 * 것을 사용자가 볼 수 없습니다`, which is the one thing the rehearsal is for. So
 * the selection is a flag on each drawn Job rather than a filter in front of
 * them, and `jobsInWindow` cannot be called in a way that hides the rest.
 *
 * Types only from ebeam-jobs.ts, which erase, so this is safe in a client
 * bundle. lib/beta/client-bundle-purity.test.ts is the gate on that.
 */

/**
 * WHERE THE BUILDER IS, AND WHICH OF THE THREE THINGS A LINK MAY NAME.
 *
 * `들어오는 길이 둘, 빌더는 하나`: there is one screen, so there is one route,
 * and what differs between the ways in is which loading the URL asks it to open.
 * Five places write one of these -- the Batch select, the two presses that make
 * and delete a loading, a flow's own e-beam step and a run's holdings list --
 * against one parse in the page, so spelling the parameter by hand in each of
 * them is five chances for a writer and the reader to come apart.
 *
 * NONE OF THESE CREATES ANYTHING, which is the property the whole of this
 * feature rests on. Following any of them is a GET, the page answers it with a
 * read, and a way in with nothing to show meets an empty state rather than a new
 * row. Section 8 item 9 refuses the four reads of the old tool that wrote, and a
 * link is the easiest place to put a fifth back.
 */

/** The front door, where a reader lands on their own first loading or on its empty state. */
export const JOB_BUILDER = "/loadings";

/**
 * The builder opened on one Batch, which is what the own-process way in resolves to.
 *
 * `from` is set by the chip list's `Job info` alone, because that is the one way
 * in whose page the Batch itself cannot name: every other way back is read off
 * the Batch's own run or step.
 */
export function batchHref(batchId: number, from?: "chips"): string {
  return `${JOB_BUILDER}?batch=${batchId}${from === undefined ? "" : `&from=${from}`}`;
}

/**
 * The builder opened on one run's loading.
 *
 * The run and not a Batch, because the list that draws this link knows which
 * window it is looking at and knows no Batch at all; whether there is one yet is
 * the page's read. A run with none lands on the empty state that makes one for
 * it, which is why the slot has to survive the link.
 */
export function slotHref(slotId: number): string {
  return `${JOB_BUILDER}?slot=${slotId}`;
}

/**
 * The builder opened for one e-beam step, which is what makes a rehearsal
 * findable from the flow it was built for.
 *
 * `모의 JobMaker로 Job을 만들면 그 정보가 공정 플로우에 저장되도록 하면 좋을 것
 * 같아.` The step and not a Batch, for the reason `slotHref` names about a run:
 * the pane drawing this link knows which exposure it is looking at, and whether
 * anything has been filed under it is the page's read. A step with nothing filed
 * lands on the empty state that makes one, and the loading it makes is filed
 * under this step, which is the whole of what saving into the flow is.
 *
 * STILL NOT A WRITE. Following it is a GET and the page answers it with a read,
 * which is the property every one of these three links has: section 8 item 9
 * refuses the old tool's four reads that wrote, and a link is the easiest place
 * to put a fifth back.
 */
export function stepHref(stepId: number): string {
  return `${JOB_BUILDER}?step=${stepId}`;
}

/**
 * One saved rehearsal as a flow's pages draw it: what it is, what is in it, and
 * where it opens. One shape for the e-beam step's pane and the chip list's `Job
 * info`, because the owner asked for the same list in both places.
 */
export interface SavedLoadingView {
  readonly name: string;
  readonly cassetteType: CassetteType;
  /** `Job1`, `Job2`, ... in the loading's own order, which is what `저장된 Job 목록` means on these pages. */
  readonly jobNames: readonly string[];
  readonly href: string;
}

/**
 * The server's answer flattened for a client component, which is where the
 * branded Batch id stops.
 *
 * A HREF AND NOT AN ID, for the reason `StepView.jobBuilderHref` gave before it:
 * what a page does with a saved loading is open it, and the route it opens at is
 * this module's to spell.
 */
export function savedLoadingView(loading: SavedLoading, from?: "chips"): SavedLoadingView {
  return {
    name: loading.name,
    cassetteType: loading.cassetteType,
    jobNames: loading.jobNames,
    href: batchHref(loading.id, from),
  };
}

/**
 * The page the builder's `< 돌아가기` returns to.
 *
 * READ OFF THE WAY IN AND NOT OFF `history.back()`, which leaves the site when
 * the builder was opened from a bookmark or a new tab. Every way in names a run,
 * a step, a Batch filed under one of them, or the chip list, and that is enough
 * to say which page drew the link.
 */
export type BuilderOrigin =
  | { readonly kind: "slot"; readonly slotId: number }
  | { readonly kind: "step"; readonly chipId: number; readonly stepId: number }
  | { readonly kind: "chips" }
  | { readonly kind: "home" };

/**
 * Which page drew the link, from the run and step the URL or, failing that, the
 * Batch names.
 *
 * THE STEP BEFORE THE RUN, for the reason the page answers `?step=` first: it is
 * the narrower of the two. A step on a chip this reader cannot open is no way
 * back, which is a 담당자 reading a designer's rehearsal, so it falls to the run.
 */
export function builderOrigin(
  fromChipList: boolean,
  named: { readonly slotId: number | null; readonly stepId: number | null },
  chipOfStep: (stepId: number) => number | null,
): BuilderOrigin {
  if (fromChipList) return { kind: "chips" };
  const chipId = named.stepId === null ? null : chipOfStep(named.stepId);
  if (named.stepId !== null && chipId !== null) {
    return { kind: "step", chipId, stepId: named.stepId };
  }
  if (named.slotId !== null) return { kind: "slot", slotId: named.slotId };
  return { kind: "home" };
}

export function backHref(origin: BuilderOrigin): string {
  switch (origin.kind) {
    case "slot":
      return slotDetailHref(origin.slotId);
    case "step":
      return `/chips/${origin.chipId}?step=${origin.stepId}`;
    case "chips":
      return "/chips";
    case "home":
      return "/";
  }
}

/** One placement as the canvas needs it: a letter, a coordinate and its pattern's frame, if it has one. */
export interface DrawnPlacement {
  readonly id: PlacementId;
  /** Never null here. A placement whose pattern is gone is in the list below instead. */
  readonly letter: string;
  readonly frame: PatternFrame | null;
  readonly centerXUm: number;
  readonly centerYUm: number;
  /**
   * This placement's own chip marks, measured from its centre, or null for none.
   * Two placements of one pattern can carry two different sets, because the
   * placement owns them; `chipMarksAt` puts them about this placement's centre.
   */
  readonly chipMarks: AlignmentMarkers | null;
}

/** One Job's placements in the window being drawn, with the ink that tells it from its siblings. */
export interface DrawnJob {
  readonly id: JobId;
  readonly name: string;
  /** From the Job's position in the loading, so a Job keeps its ink whichever window is being looked at. */
  readonly accent: string;
  /**
   * Black or white, whichever reads on `accent`, for the disc a chosen
   * placement wears. It is paired here rather than worked out at the drawing,
   * because this is the one line that knows the Job's index, and a reversal
   * colour that drifts from the ground it reverses out of is how a letter goes
   * 2.4:1 without anybody noticing. `jobAccentInk` holds the measurements.
   */
  readonly accentInk: string;
  readonly selected: boolean;
  readonly placements: readonly DrawnPlacement[];
  /**
   * The crosses this Job aligns on, which the drawing shows and the beam never
   * writes.
   *
   * BESIDE `placements` AND NOT AMONG THEM, which is the owner's own caution:
   * `마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면 되는거니까 조심해!`
   * The list above holds one entry per thing that gets exposed; this is a fixed
   * set of positions. Each carries `xUm`/`yUm` where a placement carries
   * `centerXUm`/`centerYUm`, so neither list can be built out of the other.
   */
  readonly markers: AlignmentMarkers;
}

/** One chip rectangle in the window being drawn. */
export interface DrawnChip {
  readonly id: LoadingChipId;
  readonly name: string;
  readonly fill: string;
  readonly widthUm: number;
  readonly centerXUm: number;
}

/**
 * The window the canvas is to draw.
 *
 * `letter` is what the reader last picked, which may be a letter this cassette
 * does not have: the select is still showing the old cassette's letters for the
 * moment between the press and the answer, and `piece2`'s D is a wafer seat on
 * `piece1`. The loading's own default is the answer then, which is `B` on
 * `piece2` and the first window on `piece1`.
 */
export function shownWindow(loading: Loading, letter: SeatLetter | null): CassetteWindow {
  if (letter === null) return loading.defaultWindow;
  return findWindow(loading.cassetteType, letter) ?? loading.defaultWindow;
}

/**
 * Every Job that shoots this window, in the loading's own order.
 *
 * A placement with no letter is dropped here and only here: there is nothing to
 * write in the box and no frame to size it with, so the canvas would put an
 * unmarked rectangle at the origin. The placement list keeps every one of them,
 * which is where a person sees them and can delete them.
 *
 * TWO DIFFERENT PLACEMENTS ARE DROPPED BY THAT ONE TEST AND THE LIST TELLS THEM
 * APART. `pattern === null` is a pattern whose source is gone. A letter missing
 * while the source is alive means it is not in THIS reader's own pattern list,
 * which `patternsOf` builds from their own chips, their own uploads and the runs
 * they operate — so a 담당자 reading a loading they did not build sees the
 * owner's own-flow patterns as letterless, and the drawing is emptier than the
 * loading is.
 *
 * NOT SOLVED HERE, BECAUSE THE FIGURE IS NOT HERE. Both the letter and the
 * frame come from `patternsOf`, and widening it for a reader who does not own
 * the pattern would widen what that reader can see about somebody else's chips.
 * That is a question about the read arm in lib/beta/ebeam-jobs.ts and about what
 * a 담당자 is entitled to, not a question this module may answer by itself. What
 * this surface does instead is stop claiming the pattern is gone.
 */
export function jobsInWindow(
  loading: Loading,
  win: CassetteWindow,
  selectedJobId: JobId | null,
): readonly DrawnJob[] {
  const patterns = new Map(loading.patterns.map((pattern) => [patternKey(pattern), pattern]));
  return loading.jobs
    .map((job, index) => ({ job, accent: jobAccent(index), accentInk: jobAccentInk(index) }))
    .filter(({ job }) => job.window.letter === win.letter)
    .map(({ job, accent, accentInk }) => ({
      id: job.id,
      name: job.name,
      accent,
      accentInk,
      selected: job.id === selectedJobId,
      markers: job.markers,
      placements: job.placements.flatMap((placement) => {
        if (placement.letter === null || placement.pattern === null) return [];
        const pattern = patterns.get(patternKey(placement.pattern));
        return [
          {
            id: placement.id,
            letter: placement.letter,
            frame: pattern === undefined ? null : patternFrame(pattern),
            centerXUm: placement.centerXUm,
            centerYUm: placement.centerYUm,
            chipMarks: placement.chipMarks,
          },
        ];
      }),
    }));
}

/** The chips sitting in this window, each keeping the fill its position in the loading gives it. */
export function chipsInWindow(loading: Loading, win: CassetteWindow): readonly DrawnChip[] {
  return loading.chips.flatMap((chip, index) =>
    chip.window.letter === win.letter
      ? [
          {
            id: chip.id,
            name: chip.name,
            fill: chipFill(index),
            widthUm: chip.widthUm,
            centerXUm: chip.centerXUm,
          },
        ]
      : [],
  );
}

/**
 * The list with one member lifted out and put back at a 1-based position.
 *
 * `reorder_patterns` takes the whole permutation rather than a move, which is
 * the old route's own shape, so the page computes the order it wants and sends
 * it. The position arrives from `dropPositionAt`, which counts the midpoints the
 * pointer has passed in the list with the dragged row already lifted out, so the
 * two halves agree by construction and a drop back where it started comes out as
 * the list unchanged.
 *
 * Generic because flow-blocks.ts's own `movedBlockTo` takes a `FlowBlock` and
 * the pattern list is a flat run of steps. One row is one block here, which is
 * the whole of the difference.
 */
export function reorderedBy<T>(list: readonly T[], from: number, toPosition: number): readonly T[] {
  const moving = list[from];
  if (moving === undefined) return list;
  const without = list.filter((_, index) => index !== from);
  const at = Math.min(Math.max(toPosition, 1), list.length);
  return [...without.slice(0, at - 1), moving, ...without.slice(at - 1)];
}

/**
 * Whether a typed scan step is under the floor that current and dose put it on.
 *
 * THE PAGE ASKS THIS BEFORE IT SUBMITS, which is the one place the port leaves
 * the old builder's behaviour and improves on it rather than copying it. The old
 * page offers no floor at all and the person finds out by being refused; the
 * spec's own `이식본이 할 일` paragraph asked instead for the floor to be written
 * into the box, and `d8ebf5c` reversed that paragraph on 2026-12-14: the floor
 * moves when current or dose moves, so refilling the box destroys a figure
 * somebody chose on purpose, and `scanStep 40` with a floor of 8 is a real
 * choice the equipment allows. So the floor is shown beside the box and never
 * typed into it, and this is what decides whether the sentence under it is
 * drawn. THE OWNER HAS NOT RULED ON IT. That commit is this project's own
 * reading of its own spec, and `.claude/RUN-STATE.md` says in its own words that
 * the prefill is one line away if the owner asks for it.
 *
 * An unreadable box is not below anything. It fails `set_job_params`'s own
 * `scan step은 자연수여야 합니다` schema, and saying both at once would be one
 * mistake wearing two sentences.
 */
export function belowFloor(typed: string, floor: number | null): boolean {
  if (floor === null) return false;
  const value = Number(typed.trim());
  if (typed.trim() === "" || !Number.isInteger(value) || value < 1) return false;
  return value < floor;
}

/**
 * WHAT A ROW SAYS WAS CHOSEN, in the unit a person thinks the figure in.
 * `JobMaker에서 칩 중심 좌표는 mm단위로.` and, for the markers, chip marks and
 * layers, `고른 레이어 번호들을 보여줘야지`: a row states the choice itself
 * rather than a count of it or a dialog that holds it.
 *
 * Every figure here stops at the third decimal, which is one micrometre for a
 * millimetre and a thousandth of one for a micrometre; nothing the builder
 * stores is finer, so a longer tail would be float noise rather than a choice.
 */
export function figureOf(value: number): string {
  const rounded = Number(value.toFixed(3));
  return String(rounded === 0 ? 0 : rounded);
}

const UM_PER_MM = 1000;

/** A length stored in micrometres, as the millimetres a box and a row print. */
export function mmText(um: number): string {
  return figureOf(um / UM_PER_MM);
}

/**
 * A box's millimetres as the micrometres the row stores, or null for text that
 * is not a number or is finer than one micrometre. Refused rather than rounded,
 * so the figure a person reads back is the figure they typed.
 */
export function umOfMm(raw: string): number | null {
  const typed = raw.trim();
  const mm = Number(typed);
  if (typed === "" || !Number.isFinite(mm)) return null;
  const um = Math.round(mm * UM_PER_MM);
  return Math.abs(um - mm * UM_PER_MM) < 1e-6 ? um : null;
}

/**
 * A set of markers or chip marks as one line, `P (x, y) · Q (x, y) µm`, with R
 * and S only when set and null for a placement holding none. Micrometres,
 * because that is what MarkerFields' boxes take.
 */
export function markerRun(markers: AlignmentMarkers | null): string | null {
  if (markers === null) return null;
  const set = [
    ["P", markers.p],
    ["Q", markers.q],
    ["R", markers.r],
    ["S", markers.s],
  ] as const;
  const facts = set.flatMap(([letter, at]) =>
    at === null ? [] : [`${letter} (${figureOf(at.xUm)}, ${figureOf(at.yUm)})`],
  );
  return `${factRun(facts)}${NBSP}µm`;
}

/** A pattern's chosen layers as `layer/datatype`, the layouts dialog's own spelling, in number order. */
export function layerRun(layers: readonly PickedLayer[]): string {
  return factRun(
    [...layers]
      .sort((a, b) => a.layer - b.layer || a.datatype - b.datatype)
      .map((one) => `${one.layer}/${one.datatype}`),
  );
}
