import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { computeMinPixelResolution } from "@fab-dashboard/scheduling/resolution";
import { listStepsHeldByMyRuns, runsSlotHoldingStep } from "./bookings";
import {
  cassetteTypeSchema,
  DEFAULT_CASSETTE,
  defaultWindowOf,
  requireWindow,
  seatLetterSchema,
  windowsOf,
  type CassetteType,
  type CassetteWindow,
  type SeatLetter,
} from "./cassette";
import { AccountError } from "./errors";
import { nextName } from "./machine-names";
import type { PersonNames } from "./person-name";
import {
  flowStepIdSchema,
  listOwnPlaceableSteps,
  readOwnStep,
  type ChipId,
  type FlowStepId,
  type PlaceableStep,
} from "./flows";
import {
  alignmentMarkersSchema,
  type AlignmentMarkers,
  type MarkerPos,
} from "./alignment-markers";
import type { LayoutLayer } from "./layout-analysis";
import { isReadyLayout, listLayouts, ownsLayout, type Layout, type LayoutEntry, type LayoutId } from "./layouts";
import {
  nextLineOf,
  parsePatternList,
  patternKey,
  patternPick,
  patternRef,
  patternRefSchema,
  patternRegionSchema,
  patternSourceSchema,
  reordered,
  serializePatternList,
  sourceKey,
  UNSET_PICK,
  withPattern,
  withoutPattern,
  type PatternList,
  type PatternRef,
  type PatternRegion,
  type PatternSourceRef,
  type PickedLayer,
  type PickSettings,
} from "./loading-pattern-list";
import { exposedBox, regionShortfalls } from "./pattern-frame";
import { asSlotRunner, readBookableSlot, slotIdSchema, type SlotId } from "./slots";
import { readSubstrateThicknessUm } from "./substrate-thickness-read";
import type { ActiveCaller } from "./session";

/**
 * THE e-BEAM JOB BUILDER, HEADLESS. Storage, permission and the commands, for
 * the four tables 0051 built. `docs/ebeam-job-builder-spec.md` is the brief and
 * 0051's header is the argument for the shape.
 *
 * IT IS A REHEARSAL OF THE MACHINE'S OWN SCREEN. `이게 실제 KANC 이빔 장비에서
 * Job 짤 때 UI랑 똑같거든. 그래서 그때 고생하지 않도록 미리 job 짜볼 수 있게
 * 만들어 둔 거야.` Every refusal here therefore says what the machine says, in
 * the machine's words, and a box the machine has stays even where this module
 * could compute it.
 *
 * NO READ MAKES A ROW, WHICH IS THE ONE BEHAVIOUR OF THE OLD TOOL DELIBERATELY
 * LEFT BEHIND. Four of its reads wrote: `listJobs` made a Batch, `listExposureJobs`
 * made a Job, `ensurePatternSlotsForBatch` reconciled a slot table and
 * `mirrorPatternSnapshot` copied one. Section 8 item 9 refuses to carry that
 * over, because a screen drawn twice would then hold two rows with nobody having
 * done anything. The only GET routes on this surface answer a file's bytes, and
 * the ones that print a loading go through these same reads: a read is a server component calling
 * `readLoading`, and every command hands back the whole loading so a page never
 * needs to read again to see what it just did.
 *
 * WHO MAY WRITE: THE LOADING'S OWNER AND NOBODY ELSE. `equipment_owners` grants
 * nothing -- 0024 says `THIS TABLE GRANTS NOTHING` in its own words -- so being
 * named for the machine is not a qualification here, and `SlotRunner` gains no
 * write arm.
 *
 * WHO MAY READ: THE OWNER, AND WHOEVER HAS TO RUN THE SLOT IT IS FOR. The spec
 * leaves this open and this module closes it. A rehearsal is unpublished work,
 * so the default is the owner alone, which is beta's answer for a chip and a
 * layout. The one person who needs it besides is the 담당자 standing at the
 * machine, because the loading they have to run is the thing being rehearsed and
 * `담당자` is not a fixed person: 0049 backfilled the column and a 공정 관리자 may
 * change it after the Batch was built, so an owner-only read would lock the
 * named operator out of the arrangement they are about to load. That question is
 * `asSlotRunner`'s and is asked here exactly the way layouts.ts and storage.ts
 * ask it -- holding the proof is the permission. A loading with no slot is the
 * own-process path and has no second reader at all.
 *
 * NOT-FOUND AND NOT-YOURS ANSWER IDENTICALLY, which is flows.ts's rule: a URL
 * cannot be used to learn that somebody else's loading exists.
 *
 * TWO WAYS IN AND BOTH ARE READS. `들어오는 길이 둘, 빌더는 하나`: a flow's own
 * e-beam step and a slot's holdings list. `loadingsHoldingSteps` and
 * `readSlotLoading` are what each of those resolves through, and neither writes.
 * That is the same decision as the paragraph above, met at the one place it is
 * easiest to break: a link whose far end has nothing to show is a link that
 * wants to make something, and both of these answer the absence instead.
 */

declare const batchIdBrand: unique symbol;
declare const jobIdBrand: unique symbol;
declare const placementIdBrand: unique symbol;
declare const loadingChipIdBrand: unique symbol;

export type BatchId = number & { readonly [batchIdBrand]: true };
export type JobId = number & { readonly [jobIdBrand]: true };
export type PlacementId = number & { readonly [placementIdBrand]: true };
export type LoadingChipId = number & { readonly [loadingChipIdBrand]: true };

const positiveId = z.number().int().positive();
export const batchIdSchema: z.ZodType<BatchId> = positiveId.transform((v) => v as BatchId);
export const jobIdSchema: z.ZodType<JobId> = positiveId.transform((v) => v as JobId);
export const placementIdSchema: z.ZodType<PlacementId> = positiveId.transform((v) => v as PlacementId);
export const loadingChipIdSchema: z.ZodType<LoadingChipId> = positiveId.transform(
  (v) => v as LoadingChipId,
);

/**
 * The step type a Job shoots. One constant rather than the literal at four call
 * sites, and it is the registry's own key: a pattern list built from any other
 * step type would offer a person a clean or an etch to place in a window.
 *
 * Exported for the two reads that ask about this type's steps and no others --
 * the flow editor's `savedLoadingsForSteps` and the chip listing's Job info --
 * because a literal in either would be a sixth spelling of the one thing that
 * decides what the pattern list may hold.
 */
export const EXPOSURE_STEP = "ebeam_litho" as const;

/** 22 mm, the width the old chip box is born with (`기본값 문자열 "22"`). */
export const DEFAULT_CHIP_WIDTH_UM = 22_000;

/**
 * A new Job's three parameters. `5nA / 350µC/cm² / 8`, which is what the old
 * builder gives a Job it creates, and 8 is the floor for that pair under the
 * lab's current dwell settings.
 *
 * THE FLOOR IS NOT PREFILLED INTO A BOX ANYWHERE. These are the values a Job is
 * born holding, which is a different thing: the old page computes no floor into
 * the scan step box and makes the person put a number in, and a rehearsal that
 * fills in a figure the machine makes you work out has not rehearsed that step.
 * What this module does instead is publish the floor -- every Job carries its
 * own `minScanStep` and `scan_step_floor` answers it for a pair nobody has saved
 * -- so the page can show the number without typing it into the box.
 */
const NEW_JOB = { currentNa: 5, doseUcCm2: 350, scanStep: 8 } as const;

interface BatchRow {
  id: number;
  owner_user_id: number;
  slot_id: number | null;
  /** Which e-beam step this rehearsal is filed under, or null for one nobody filed. 0052's own column. */
  flow_step_id: number | null;
  name: string;
  cassette_type: string;
  pattern_list: string;
  pattern_list_curated: number;
}

interface JobRow {
  id: number;
  name: string;
  current_na: number;
  dose_uc_cm2: number;
  scan_step: number;
  window_key: string;
  marker_arm_um: number;
  marker_width_um: number;
  marker_p_x_um: number;
  marker_p_y_um: number;
  marker_q_x_um: number;
  marker_q_y_um: number;
  marker_r_x_um: number | null;
  marker_r_y_um: number | null;
  marker_s_x_um: number | null;
  marker_s_y_um: number | null;
}

interface ChipRow {
  id: number;
  chip_id: number | null;
  name: string;
  window_key: string;
  width_um: number;
  center_x_um: number;
}

interface PlacementRow {
  id: number;
  job_id: number;
  flow_step_id: number | null;
  layout_id: number | null;
  pattern_line: number | null;
  center_x_um: number;
  center_y_um: number;
  chip_mark_arm_um: number | null;
  chip_mark_width_um: number | null;
  chip_mark_p_x_um: number | null;
  chip_mark_p_y_um: number | null;
  chip_mark_q_x_um: number | null;
  chip_mark_q_y_um: number | null;
  chip_mark_r_x_um: number | null;
  chip_mark_r_y_um: number | null;
  chip_mark_s_x_um: number | null;
  chip_mark_s_y_um: number | null;
}

/**
 * WHERE A PATTERN CAME FROM, WHICH IS ALSO WHAT IDENTIFIES IT. A flow step on
 * somebody's chip, or one of this person's own uploads.
 *
 * `다른 플로우에서 가져오기보다는 내 패턴에서 가져오기가 맞을듯. 업로드 공간이
 * 따로 있잖아.` A pattern is a GDS file a person loads into the machine. On a
 * commissioned run that file reaches the builder through the flow step that
 * booked it, because the operator is shooting other people's chips and the step
 * is what says whose. On this person's own flow it reaches the builder
 * straight from their uploads, and routing it through a step there was the
 * defect: `왜 굳이 + 버튼을 눌렀을 때 gds 파일이 여러개 뜨냐는거였어 ... 내 공정
 * 플로우 편집 페이지에서 열 때엔 gds 패턴이 1개만 뜨는게 맞지않아?`
 *
 * THE STEP ARM CARRIES THE CHIP'S FACTS AND THE LAYOUT ARM CARRIES NONE, which
 * is the whole difference a reader sees. A step is told apart from its
 * neighbours by whose chip it is on and where it sits in that chip's flow; an
 * upload is told apart by its filename, which is the layout's own.
 *
 * `layoutId` IS NULLABLE ON THE STEP ARM AND NOT ON THE OTHER. A chip with no
 * drawing is an ordinary state and is still a rectangle somebody shoots at; an
 * upload is the drawing.
 */
interface StepSource {
  readonly kind: "step";
  readonly stepId: FlowStepId;
  readonly chipId: ChipId;
  readonly chipName: string;
  readonly position: number;
  readonly layoutId: LayoutId | null;
  readonly layoutName: string | null;
}

interface LayoutSource {
  readonly kind: "layout";
  readonly layoutId: LayoutId;
  readonly layoutName: string;
  /**
   * How big the file is, which is what tells two uploads of one name apart.
   *
   * D49'S RUNG, AND IT IS HERE BECAUSE A FILENAME IS NOT UNIQUE. Nothing stops
   * a designer giving two uploads one name -- `unique-names.ts` records that
   * two rows called the same thing is not an error -- and the picker's own
   * docblock says a reader handed two rows reading one string is choosing
   * blind. The shelf on /layouts settled which fact separates them, and
   * the picker reads the same one so the two screens tell the same files apart
   * by the same figure.
   */
  readonly gdsByteSize: number;
}

export type PatternSource = StepSource | LayoutSource;

/**
 * What a pattern draws, as the analyzer measured it.
 *
 * Its size and centre are not here: they are the pick's, through
 * lib/beta/pattern-frame.ts, because the region a pick loads is a choice made in
 * the list and the layers are what that choice is checked against.
 *
 * THE LAYOUT'S NAME AND ID ARE ON THE SOURCE AND NOT HERE, because on the
 * upload arm the drawing IS the pattern and both are known, where on the step
 * arm the chip may name no layout at all. Split, `pattern.kind === "layout"`
 * narrows the name to a string and the surface needs no fallback for a case
 * that cannot happen.
 */
export interface PatternDrawing {
  readonly layoutLayers: readonly LayoutLayer[];
  readonly patternSvgFileId: number | null;
}

/** One pattern, from either source, with everything a surface draws it from. */
export type PatternFacts = PatternSource & PatternDrawing;

/** One pattern in the list, with the letter a person calls it by. */
export type PatternSlot = PatternFacts & {
  /** Which of this drawing's lines this is, from the second on. `PatternRef` says why the first has none. */
  readonly line?: number;
  /** `a`, `b`, `c`, ... from this pattern's position in the list and nowhere else. */
  readonly letter: string;
  /**
   * Which of the layout's layers this pattern exposes, or null for every layer
   * it draws.
   *
   * IT IS THE REHEARSAL'S CHOICE AND NOT THE PLAN'S, which is the one thing to
   * know before reading it against anything. A flow step's own
   * `exposures[].layers` is what the booking boundary prices and what a 공정
   * 관리자 is quoted; this is what the person at the machine means to write on
   * the day, and the machine's own Job screen asks for it per pattern. The two
   * are deliberately not joined: nothing here reads the step's figure and
   * nothing here writes it, so a rehearsal cannot quietly re-price a booking.
   */
  readonly exposedLayers: readonly PickedLayer[] | null;
  /** The region of the layout this pattern loads, or null for the box its exposed layers need. `patternFrame` reads both. */
  readonly region: PatternRegion | null;
};

/**
 * One pattern a reader may put in the list, for the picker.
 *
 * THE LIST IS A SELECTION AND THIS IS WHAT IT SELECTS FROM. `노광을 안 할
 * 수도 있는거니까 시간 모자라서`: a person running out of beam time drops a
 * pattern from the Job rather than rebuilding the flow it came from, so the list
 * has to be narrower than the live set and this is the live set.
 *
 * `chosen` RATHER THAN A SECOND LIST WITH THE PICKED ONES REMOVED, because the
 * picker draws `(선택됨)` beside a pattern already in the list rather than
 * hiding it: a reader looking for a pattern they placed last week has to find
 * it, and a dialog that silently omits it reads as the pattern having been lost.
 */
export type PatternCandidate = PatternFacts & {
  readonly chosen: boolean;
};

/** One upload that is not a pattern yet, with what the import popup prints for it. */
export interface UnanalyzedUpload {
  readonly layoutId: LayoutId;
  readonly layoutName: string;
  readonly gdsByteSize: number;
  readonly analysis: Exclude<LayoutEntry["analysis"], "ready">;
}

/** One placement under one Job. */
export interface Placement {
  readonly id: PlacementId;
  /**
   * Which pattern was placed, or null where its source has since been deleted,
   * which the summary counts and the row draws as `(사라진 패턴)`.
   *
   * BOTH COLUMNS NULL IS THE ONE ABSENCE, which is what 0053's CHECK makes safe
   * to read this way: a row may name a step or a layout and never both, so the
   * two referential SET NULLs converge on one state rather than on two.
   */
  readonly pattern: PatternRef | null;
  /** The letter this pattern answers to in the list, or null for a placement whose pattern is gone. */
  readonly letter: string | null;
  readonly centerXUm: number;
  readonly centerYUm: number;
  /**
   * This placement's chip marks, measured from its own centre, or null for none.
   *
   * ON THE PLACEMENT AND NOT ON ITS PATTERN. `칩 마크는 패턴에 귀속된 게 아니라
   * 배치에 귀속된 파라미터야. 배치된 패턴 더블클릭했을 때 나오는 파라미터 목록에
   * 있어야 돼.` So two placements of one pattern can carry two different sets,
   * and `chipMarksAt` in lib/beta/alignment-markers.ts puts each about its own
   * centre. No set by default: a placement nobody has given chip marks has none,
   * the same as a new Job's own markers, which the designer types.
   */
  readonly chipMarks: AlignmentMarkers | null;
}

/** One Job: one shot at one window. */
export interface Job {
  readonly id: JobId;
  readonly name: string;
  readonly currentNa: number;
  readonly doseUcCm2: number;
  readonly scanStep: number;
  /** The smallest scan step the equipment allows at this Job's current and dose. Never written into the box by this module. */
  readonly minScanStep: number;
  readonly window: CassetteWindow;
  readonly placements: readonly Placement[];
  /**
   * The crosses this Job's window is drawn with, which the beam never writes.
   *
   * BESIDE `placements` AND NOT AMONG THEM. `마커는 노광하는 패턴이 아니고 그냥
   * 윈도우에 표시만 되면 되는거니까 조심해!` A placement names a flow step and is
   * a row; this is a fixed set of four positions and ten scalars on the Job's own
   * row. lib/beta/alignment-markers.ts holds why the two cannot be passed for
   * each other.
   */
  readonly markers: AlignmentMarkers;
}

/** One chip rectangle in one window. Its height is the window's, so it has no centre-y. */
export interface LoadingChip {
  readonly id: LoadingChipId;
  readonly chipId: number | null;
  readonly name: string;
  readonly window: CassetteWindow;
  readonly widthUm: number;
  readonly centerXUm: number;
  /** The flow's own substrate thickness, or null for a rectangle tied to no flow and a flow that says none. */
  readonly thicknessUm: number | null;
}

/**
 * One cassette loading, whole.
 *
 * Everything the builder draws comes back in one value, placements of every Job
 * included: `캔버스는 이 window의 모든 Job 배치를 함께 그립니다`, so the canvas
 * needs every Job's placements at once and reading them per Job would be the old
 * page's four parallel requests again.
 */
export interface Loading {
  readonly id: BatchId;
  readonly name: string;
  readonly cassetteType: CassetteType;
  readonly slotId: SlotId | null;
  /**
   * The e-beam step this rehearsal is filed under, or null.
   *
   * `모의 JobMaker로 Job을 만들면 그 정보가 공정 플로우에 저장되도록 하면 좋을 것
   * 같아.` It is what the flow editor's pane and the chip listing's `Job info`
   * read, and it is how a loading started from a step keeps saying which step it
   * was for once every pattern has been taken out of it again.
   */
  readonly flowStepId: FlowStepId | null;
  /** Whether this caller may change anything here. False for the 담당자 reading somebody else's rehearsal. */
  readonly mine: boolean;
  readonly windows: readonly CassetteWindow[];
  readonly defaultWindow: CassetteWindow;
  readonly chips: readonly LoadingChip[];
  readonly jobs: readonly Job[];
  readonly patterns: readonly PatternSlot[];
  /**
   * What the `+` popup offers: the steps this Batch's own origin books, plus
   * whatever the list already holds. Each says whether the list holds it.
   */
  readonly candidates: readonly PatternCandidate[];
  /**
   * What the `내 패턴 가져오기` popup behind the picker offers: this person's own
   * uploads, each saying whether the list already holds it.
   *
   * A SECOND LIST AND NOT A FLAG ON THE FIRST. `일단은 공정 의뢰/내 공정에 해당
   * 하는 패턴만 팝업에서 우선 띄워주고, 그리고 거기 안에 "패턴 가져오기" 버튼을
   * 눌러서 내가 업로드한 패턴만 따로 가져올 수 있는 별도 팝업을 띄워서 거기서
   * 골라야 하는거지.` The two lists are two popups a reader reaches one through
   * the other, so they are two fields rather than one list a surface filters:
   * either popup drawing the wrong half is then a defect this module's own cases
   * catch rather than one only a press finds.
   *
   * IT IS THE SAME TYPE AS `candidates` BECAUSE IT IS DRAWN BY THE SAME ROW, and
   * an import becomes an ordinary held pattern the moment it is picked. Nothing
   * downstream of the list can tell where a `kind: "layout"` pattern was chosen.
   */
  readonly uploads: readonly PatternCandidate[];
  /**
   * This person's uploads the analyzer has not finished with, which the import
   * popup lists under `uploads` and does not offer: a pattern is drawn from its
   * layers, and these have none yet. Listed rather than left out, so an upload
   * still in the queue reads as 분석 중 instead of as missing.
   */
  readonly unanalyzedUploads: readonly UnanalyzedUpload[];
  /** Placements whose flow step is gone, across every Job. The summary says `사라진 패턴 {n}개가 배치에 남아 있어...`. */
  readonly unresolvedPlacementCount: number;
}

/** What the Batch select shows: one line per loading this person owns. */
export interface LoadingSummary {
  readonly id: BatchId;
  readonly name: string;
  readonly cassetteType: CassetteType;
  readonly slotId: SlotId | null;
}

/**
 * One saved rehearsal as a flow's own pages list it: what it is called, what is
 * in it, and where to open it.
 *
 * THE JOB NAMES AND NOT THE JOBS. `이렇게 저장한 Job 목록은 전자빔리소그래피 편집
 * 페이지에서 볼 수 있고` asks a flow's pane to say which Jobs were saved, and the
 * names are what answers that; every figure inside a Job is one press away in the
 * builder, and printing the current, the dose and the scan step here would be the
 * builder's own list drawn twice.
 */
export interface SavedLoading {
  readonly id: BatchId;
  readonly name: string;
  readonly cassetteType: CassetteType;
  /** `Job1`, `Job2`, ... in the loading's own order. Empty for a loading whose Jobs have all been deleted. */
  readonly jobNames: readonly string[];
}

/**
 * `a`, `b`, ... `z`, `aa`, `ab`, ... from a position.
 *
 * The old builder is `String.fromCharCode(97 + index)`, which answers `{` at the
 * twenty-seventh pattern. This agrees with it for every list the machine has
 * ever been handed and never leaves the alphabet, because the candidate set here
 * is every e-beam step a person may place rather than one week's queue and can
 * pass 26.
 */
export function slotLetter(index: number): string {
  let letter = "";
  for (let n = index; n >= 0; n = Math.floor(n / 26) - 1) {
    letter = String.fromCharCode(97 + (n % 26)) + letter;
  }
  return letter;
}

/**
 * THE DEVICE-SPEC FLOOR FOR scan step. `packages/scheduling`'s pure function, fed
 * the lab's own dwell settings.
 *
 * It reads `weekly_schedule_settings`, the one table 0076 kept of the old queue's.
 * No page edits that row since v1.0. The alternative was `computeMinPixelResolution`'s
 * built-in defaults, measured equal to the live row on 2026-12-13 (min_dwell_ns
 * 8, dwell_margin_ratio 0.2). Equal today is not the same as equal: a floor that
 * ignored a changed row would refuse a number the machine accepts, or accept one it
 * refuses, with nothing on screen to explain the difference. One machine, one
 * setting.
 */
export function minScanStepFor(db: Database.Database, currentNa: number, doseUcCm2: number): number {
  const settings = db
    .prepare("SELECT min_dwell_ns, dwell_margin_ratio FROM weekly_schedule_settings WHERE id = 1")
    .get() as { min_dwell_ns: number; dwell_margin_ratio: number } | undefined;
  return computeMinPixelResolution({
    doseUcCm2,
    currentNa,
    minDwellNs: settings?.min_dwell_ns,
    dwellMarginRatio: settings?.dwell_margin_ratio,
  }).stepSize;
}

function cassetteOf(row: BatchRow): CassetteType {
  return cassetteTypeSchema.parse(row.cassette_type);
}

/** The stored letter, parsed against the seat list rather than cast, for the reason flows.ts parses a step type on read. */
function letterOf(stored: string): SeatLetter {
  return seatLetterSchema.parse(stored);
}

/**
 * The loading this person may change, which is the one they own.
 *
 * `equipment_owners`를 문지기로 쓰자는 안은 기각됐습니다: the roster names people
 * and qualifies nobody, so the predicate is the owner column and nothing else.
 */
function readOwnBatchRow(db: Database.Database, caller: ActiveCaller, id: BatchId): BatchRow {
  const row = db
    .prepare("SELECT * FROM ebeam_batches WHERE id = ? AND owner_user_id = ?")
    .get(id, caller.userId) as BatchRow | undefined;
  if (!row) throw new AccountError("not_found");
  return row;
}

/**
 * The loading this person may look at: their own, or one built for a slot they
 * have to run.
 *
 * The runner arm is a read arm only. Nothing below takes this row and writes
 * through it, and the one function that answers whether a caller may write is
 * readOwnBatchRow above.
 */
function readVisibleBatchRow(
  db: Database.Database,
  caller: ActiveCaller,
  id: BatchId,
): { row: BatchRow; mine: boolean } {
  const row = db.prepare("SELECT * FROM ebeam_batches WHERE id = ?").get(id) as BatchRow | undefined;
  if (!row) throw new AccountError("not_found");
  if (row.owner_user_id === caller.userId) return { row, mine: true };
  const runsIt =
    row.slot_id !== null &&
    asSlotRunner(readBookableSlot(db, caller, row.slot_id as SlotId), caller) !== null;
  if (!runsIt) throw new AccountError("not_found");
  return { row, mine: false };
}

/** One Job of a loading this caller owns. The loading is the gate, exactly as a chip is the gate for a step. */
function readOwnJobRow(db: Database.Database, caller: ActiveCaller, id: JobId): { row: JobRow; batch: BatchRow } {
  const row = db.prepare("SELECT * FROM ebeam_jobs WHERE id = ?").get(id) as
    | (JobRow & { batch_id: number })
    | undefined;
  if (!row) throw new AccountError("not_found");
  return { row, batch: readOwnBatchRow(db, caller, row.batch_id as BatchId) };
}

/**
 * Every e-beam step this caller may put in a window, which is what the list
 * selects from.
 *
 * THE TWO ARMS OVERLAP AND THIS USED TO CONCATENATE THEM. `왜 똑같은 패턴이
 * 4개나 불러와지는 경우가 있는 거지? 레이어가 4개라?` -- no, a step on this
 * person's own chip that a slot they also run is holding answers both arms, so a
 * chip carrying two such exposures came back as four. Running your own exposure
 * out of a window you opened yourself is the ordinary case rather than a corner,
 * which is why the overlap is the default rather than the exception.
 *
 * ONE PLACE AND NOT THE PICKER, because every answer downstream is built from
 * this one list: `patterns`, the picker's `chosen` flag and `assertNameableChip`
 * all read it, and a duplicate removed in the dialog would leave the letters and
 * the flag still counting four.
 *
 * FIRST OCCURRENCE WINS, WHICH IS WHAT KEEPS THE LETTERS STILL. A pattern's
 * letter is its position in the surviving list, so a dedupe that preferred the
 * later copy would renumber every pattern after it. The own arm's order is
 * therefore the order, and a step only the booking arm can see keeps its place
 * behind it.
 */
function placeableFor(caller: ActiveCaller): readonly PlaceableStep[] {
  const byId = new Map<number, PlaceableStep>();
  for (const step of [
    ...listOwnPlaceableSteps(caller, EXPOSURE_STEP),
    ...listStepsHeldByMyRuns(caller, EXPOSURE_STEP),
  ]) {
    if (!byId.has(Number(step.stepId))) byId.set(Number(step.stepId), step);
  }
  return [...byId.values()];
}

/** A placeable flow step as a pattern. */
function patternFromStep(step: PlaceableStep): StepSource & PatternDrawing {
  return {
    kind: "step",
    stepId: step.stepId,
    chipId: step.chipId,
    chipName: step.chipName,
    position: step.position,
    layoutId: step.layoutId,
    layoutName: step.layoutName,
    layoutLayers: step.layoutLayers,
    patternSvgFileId: step.patternSvgFileId,
  };
}

/** One of this person's own uploads as a pattern. */
function patternFromLayout(layout: Layout): PatternFacts {
  return {
    kind: "layout",
    layoutId: layout.id,
    layoutName: layout.originalFilename,
    gdsByteSize: layout.gdsByteSize,
    layoutLayers: layout.layers,
    patternSvgFileId: layout.patternSvgFileId,
  };
}

/**
 * THE ONE STEP A BATCH OPENED FROM ITS OWNER'S OWN FLOW IS A REHEARSAL OF, or
 * null for a Batch that is not one. Read off the Batch's own origin and nothing
 * else.
 *
 * `물론 공정 의뢰에서의 JobMaker에서는 여러 개 공정 flow가 의뢰되니까 그래야
 * 하지만, 내 공정 플로우 편집 페이지에서 열 때엔 gds 패턴이 1개만 뜨는게
 * 맞지않아?` A Batch filed under a run is an operator shooting other people's
 * chips, so the step is what says whose and every booked step is a candidate. A
 * Batch filed under one of this person's own steps is a rehearsal of THAT step,
 * so that step is the whole of what it offers: one chip is one GDS, and a chip
 * carrying two exposures on one layout offered the same drawing twice.
 *
 * A BATCH FILED UNDER NEITHER OFFERS NO FLOW STEP. `/loadings` can start a
 * Batch with no origin at all, and this paragraph used to call offering every
 * placeable step the conservative answer for it. The owner met that answer:
 * `JobMaker에서 패턴 추가 누르면 왜 다른 공정 플로우 패턴이 같이 뜨는거야? 그리고
 * 왜 같은 공정 플로우의 다른 스텝 패턴이 뜨는거야?` No step is such a Batch's own,
 * so none is offered, and its patterns come through the import popup.
 *
 * THE SLOT WINS WHEN BOTH ARE SET, because `createLoading` takes both and a
 * rehearsal filed under a run is the commissioned path whatever else it names.
 */
function ownFlowStepOf(row: BatchRow): FlowStepId | null {
  if (row.slot_id !== null || row.flow_step_id === null) return null;
  return row.flow_step_id as FlowStepId;
}

/**
 * THE STEPS THIS BATCH'S `+` POPUP OFFERS, WHICH IS ONE OF THREE ANSWERS AND IS
 * READ OFF THE BATCH'S ORIGIN ALONE.
 *
 * A BATCH FILED UNDER A RUN OFFERS THAT RUN'S BOOKINGS AND NOT EVERY RUN'S.
 * `그러면 타 설계자로부터 의뢰받은 공정 플로우 패턴들 다 보이게 되는거 맞지?` --
 * yes, and that is the whole commissioned path, but a Batch is one day's loading
 * of one cassette. The wide set is every chip this operator will shoot all
 * season, so a Batch on next week's run offered chips booked into next month's,
 * which are not in the cassette in front of them at all. The own arm is dropped
 * on this path for the same reason: a chip of the operator's own that is in this
 * cassette is in it through a booking and comes back through the booking arm, so
 * keeping the arm would re-admit every unbooked step they have.
 *
 * NOTHING IS DEDUPLICATED ON THAT PATH BECAUSE ONE ARM CANNOT OVERLAP ITSELF.
 * `placeableFor`'s dedupe is about a step answering both arms; the booking read
 * groups by step id, so a slot holding one step twice is already one row.
 *
 * A BATCH FILED UNDER ONE OF THIS PERSON'S OWN STEPS OFFERS THAT STEP, as one
 * row. A Batch filed under neither offers none.
 */
function offeredSteps(
  caller: ActiveCaller,
  row: BatchRow,
  placeable: readonly (StepSource & PatternDrawing)[],
): readonly (StepSource & PatternDrawing)[] {
  if (row.slot_id !== null) {
    return listStepsHeldByMyRuns(caller, EXPOSURE_STEP, row.slot_id as SlotId).map(patternFromStep);
  }
  const ownStep = ownFlowStepOf(row);
  return ownStep === null ? [] : placeable.filter((facts) => facts.stepId === ownStep);
}

/**
 * The tail an uncurated Batch's stored order hints at, which is what makes a
 * loading built yesterday open looking exactly as it did.
 *
 * IT IS WHAT THE PICKER OFFERS, WHICH IS WHY IT TAKES NO ROW. The two were one
 * rule read twice for a round, and an own-flow Batch then filled its list with a
 * step the picker beside it did not list. Measured on the live database before
 * this was written: the only Batch there is uncurated with an empty list and has
 * two placements that resolve through this tail, so what this answers has to go
 * on naming that Batch's own step.
 *
 * A pick the stored order already names is not repeated, because the stored
 * order is the front of the list and the tail is the rest of it.
 */
function uncuratedTail(stored: PatternList, offered: readonly PatternFacts[]): PatternList {
  const named = new Set(stored.map((pick) => patternKey(pick)));
  return offered
    .filter((facts) => !named.has(patternKey(facts)))
    .map((facts) => patternPick(patternRef(facts), UNSET_PICK));
}

/**
 * The pattern list and the set it was chosen out of, from one read of the live
 * patterns.
 *
 * THE LIST IS A SELECTION AND IT USED TO BE EVERY PLACEABLE STEP. `지우고 재선택
 * 할 수 있도록 해주면 좋겠어. 노광을 안 할 수도 있는거니까 시간 모자라서.` So a
 * curated loading's list is exactly the picks it holds, and nothing is appended
 * to it: a pattern added after the batch was built reaches the list through the
 * picker and not by appearing in it.
 *
 * A LEGACY ROW STILL FILLS ITSELF, which is `curated: false` and is
 * `uncuratedTail` above. `createLoading` writes the flag set, so every Batch
 * made from now on is a selection from its first read and opens with nothing in
 * the list. That arm is kept for the rows that predate it, and emptying them is
 * the one thing a change here must not do.
 *
 * THE `+` POPUP OFFERS THIS BATCH'S OWN STEPS AND THE IMPORT POPUP BEHIND IT
 * OFFERS THE UPLOADS, which is `uploads` here and is the owner's own correction
 * of the arrangement that shipped before it: `일단은 공정 의뢰/내 공정에 해당하는
 * 패턴만 팝업에서 우선 띄워주고, 그리고 거기 안에 "패턴 가져오기" 버튼을 눌러서
 * 내가 업로드한 패턴만 따로 가져올 수 있는 별도 팝업을 띄워서 거기서 골라야
 * 하는거지.` An upload is something a reader brings in, so it is never in the
 * first list and always in the second.
 *
 * THE LIST MAY HOLD A PATTERN THE FIRST POPUP DOES NOT OFFER, AND EVERY HELD
 * PATTERN IS A CANDIDATE ANYWAY. An imported upload is held and is not offered;
 * a Batch curated before its origin narrowed holds steps from other chips. Both
 * have to stay re-pickable, because pressing 확인 on a held pattern puts it on
 * another line, for another set of layers. So the candidate list is what the
 * origin offers plus what the list holds, one row per drawing however many lines
 * it is on, and `chosen` says which are held.
 *
 * THE ORDER IS THE DOCUMENT'S AND THE LETTERS ARE NOT. `순서를 바꾸면 slot_index만
 * 다시 쓰고, 배치의 표시 글자는 다음 읽기에서 저절로 따라옵니다`, so nothing stores
 * a letter: a pattern's letter is its position in this list and a placement looks
 * it up fresh. Writing one onto a placement row is what breaks reordering.
 *
 * ONE FUNCTION FOR BOTH ANSWERS, because both come off the same read and the
 * picker's `chosen` flag is a fact about the list.
 */
function patternListOf(
  caller: ActiveCaller,
  row: BatchRow,
): {
  patterns: readonly PatternSlot[];
  candidates: readonly PatternCandidate[];
  uploads: readonly PatternCandidate[];
  unanalyzedUploads: readonly UnanalyzedUpload[];
} {
  const stored = parsePatternList(row.pattern_list);
  const steps = placeableFor(caller).map(patternFromStep);
  const owned = listLayouts(caller);
  const uploads = owned.filter(isReadyLayout).map(patternFromLayout);
  const offered: readonly PatternFacts[] = offeredSteps(caller, row, steps);

  const picked =
    row.pattern_list_curated === 1 ? stored : [...stored, ...uncuratedTail(stored, offered)];

  const bySource = new Map([...steps, ...uploads].map((facts) => [sourceKey(facts), facts]));
  const held = picked.flatMap((pick) => {
    const facts = bySource.get(sourceKey(pick));
    return facts === undefined ? [] : [{ facts, pick }];
  });

  const heldSources = new Set(picked.map((pick) => sourceKey(pick)));
  const withChosen = (facts: PatternFacts): PatternCandidate => ({
    ...facts,
    chosen: heldSources.has(sourceKey(facts)),
  });

  return {
    // The letter is the position in the list that survived, not in the stored
    // picks: a pick whose pattern is gone takes no letter with it, so a list of
    // three holding one dead pick reads `a`, `b` rather than `a`, `c`.
    patterns: held.map((member, index) => ({
      ...member.facts,
      ...(member.pick.line === undefined ? {} : { line: member.pick.line }),
      exposedLayers: member.pick.layers,
      region: member.pick.region,
      letter: slotLetter(index),
    })),
    // One row per drawing, whichever of its lines the list holds. A Map keeps a
    // key where it was first seen, so the offered rows stay in front.
    candidates: [
      ...new Map(
        [...offered, ...held.map((member) => member.facts)].map((facts) => [sourceKey(facts), facts]),
      ).values(),
    ].map(withChosen),
    uploads: uploads.map(withChosen),
    unanalyzedUploads: owned.flatMap((layout) =>
      layout.analysis === "ready"
        ? []
        : [
            {
              layoutId: layout.id,
              layoutName: layout.originalFilename,
              gdsByteSize: layout.gdsByteSize,
              analysis: layout.analysis,
            },
          ],
    ),
  };
}

/** The pattern list, written. One statement, so the column is spelled in one place. */
function writePatternList(db: Database.Database, id: BatchId, list: PatternList): void {
  db.prepare("UPDATE ebeam_batches SET pattern_list = ? WHERE id = ?").run(
    serializePatternList(list),
    id,
  );
}

/**
 * The new last place in one of a loading's two ordered lists.
 *
 * 0052 gave both tables a `sort_order`, and an insert has to name one or every
 * new row would share the default and fall back on the id tiebreaker. MAX + 1
 * within the batch is where a reader expects a row they just added: at the
 * bottom, which is where both lists draw it.
 */
function nextSortOrder(db: Database.Database, table: "loading_chips" | "ebeam_jobs", id: BatchId): number {
  const row = db
    .prepare(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM ${table} WHERE batch_id = ?`)
    .get(id) as { next: number };
  return row.next;
}

/**
 * A list put in the order the reader dragged it into, as one write per row.
 *
 * IN A TRANSACTION, because a partial order is worse than the old one: the rows
 * it reached would sort against the markers the rest still hold and the list
 * would come back shuffled rather than unchanged. The caller has already refused
 * anything that is not a permutation of what is there, so nothing in here can
 * fail on its own; the transaction is for the write that dies between rows.
 */
function writeSortOrder(
  db: Database.Database,
  table: "loading_chips" | "ebeam_jobs",
  id: BatchId,
  rowIds: readonly number[],
): void {
  const update = db.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ? AND batch_id = ?`);
  db.transaction(() => {
    rowIds.forEach((rowId, index) => update.run(index + 1, rowId, id));
  })();
}

/**
 * One Job's markers, off its row.
 *
 * THE PAIRED NULLS COME BACK AS ONE ABSENCE, which is what 0052's paired CHECK
 * makes safe to assume: `(marker_r_y_um IS NULL) = (marker_r_x_um IS NULL)` is a
 * constraint the database holds, so reading the x alone is reading the pair.
 */
function markersOf(row: JobRow): AlignmentMarkers {
  return {
    armUm: row.marker_arm_um,
    widthUm: row.marker_width_um,
    p: { xUm: row.marker_p_x_um, yUm: row.marker_p_y_um },
    q: { xUm: row.marker_q_x_um, yUm: row.marker_q_y_um },
    r: positionOf(row.marker_r_x_um, row.marker_r_y_um),
    s: positionOf(row.marker_s_x_um, row.marker_s_y_um),
  };
}

function positionOf(x: number | null, y: number | null): MarkerPos | null {
  return x === null || y === null ? null : { xUm: x, yUm: y };
}

/**
 * One placement's chip marks, off its row, or null for a placement with none.
 *
 * 0057's CHECKs make the arm alone the answer to "is there a set": the six a set
 * needs are NULL together or present together, and R and S are whole or absent
 * inside one. The other five are still read as nullable rather than asserted,
 * so a row the CHECK somehow missed reads as no marks rather than half of one.
 */
function chipMarksOf(row: PlacementRow): AlignmentMarkers | null {
  const p = positionOf(row.chip_mark_p_x_um, row.chip_mark_p_y_um);
  const q = positionOf(row.chip_mark_q_x_um, row.chip_mark_q_y_um);
  const armUm = row.chip_mark_arm_um;
  const widthUm = row.chip_mark_width_um;
  if (armUm === null || widthUm === null || p === null || q === null) return null;
  return {
    armUm,
    widthUm,
    p,
    q,
    r: positionOf(row.chip_mark_r_x_um, row.chip_mark_r_y_um),
    s: positionOf(row.chip_mark_s_x_um, row.chip_mark_s_y_um),
  };
}

/** 0057's ten columns, in the order `chipMarkValues` binds them. */
const CHIP_MARK_COLUMNS = [
  "chip_mark_arm_um",
  "chip_mark_width_um",
  "chip_mark_p_x_um",
  "chip_mark_p_y_um",
  "chip_mark_q_x_um",
  "chip_mark_q_y_um",
  "chip_mark_r_x_um",
  "chip_mark_r_y_um",
  "chip_mark_s_x_um",
  "chip_mark_s_y_um",
] as const;

/** A set as the ten bindings `CHIP_MARK_COLUMNS` names, all NULL for none. */
function chipMarkValues(marks: AlignmentMarkers | null): readonly (number | null)[] {
  return [
    marks?.armUm ?? null,
    marks?.widthUm ?? null,
    marks?.p.xUm ?? null,
    marks?.p.yUm ?? null,
    marks?.q.xUm ?? null,
    marks?.q.yUm ?? null,
    marks?.r?.xUm ?? null,
    marks?.r?.yUm ?? null,
    marks?.s?.xUm ?? null,
    marks?.s?.yUm ?? null,
  ];
}

/**
 * Which pattern a placement row names, or null for one whose source is gone.
 *
 * 0053's CHECK IS WHAT MAKES THE ORDER OF THESE TWO ARMS IRRELEVANT: a row may
 * name a step or a layout and never both, so neither arm can hide the other and
 * the absence is the one state where both columns are NULL.
 */
function placedPattern(row: PlacementRow): PatternRef | null {
  const line = row.pattern_line === null ? {} : { line: row.pattern_line };
  if (row.flow_step_id !== null) return { kind: "step", stepId: row.flow_step_id as FlowStepId, ...line };
  if (row.layout_id !== null) return { kind: "layout", layoutId: row.layout_id as LayoutId, ...line };
  return null;
}

function placementsOf(db: Database.Database, jobIds: readonly number[], letters: Map<string, string>) {
  if (jobIds.length === 0) return new Map<number, Placement[]>();
  const marks = jobIds.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT * FROM loading_placements WHERE job_id IN (${marks}) ORDER BY id`)
    .all(...jobIds) as PlacementRow[];
  const byJob = new Map<number, Placement[]>();
  for (const row of rows) {
    const list = byJob.get(row.job_id) ?? [];
    const pattern = placedPattern(row);
    list.push({
      id: row.id as PlacementId,
      pattern,
      letter: pattern === null ? null : (letters.get(patternKey(pattern)) ?? null),
      centerXUm: row.center_x_um,
      centerYUm: row.center_y_um,
      chipMarks: chipMarksOf(row),
    });
    byJob.set(row.job_id, list);
  }
  return byJob;
}

function loadingFrom(db: Database.Database, caller: ActiveCaller, row: BatchRow, mine: boolean): Loading {
  const cassette = cassetteOf(row);
  const { patterns, candidates, uploads, unanalyzedUploads } = patternListOf(caller, row);
  const letters = new Map(patterns.map((pattern) => [patternKey(pattern), pattern.letter]));

  /* `ORDER BY sort_order, id`, WHICH 0052 MOVED OUT OF THE PATTERN DOCUMENT. The
     marker is the row's own, so the order is the database's and no module has to
     intersect a stored array with the live rows. The id behind it is what a batch
     nobody has reordered sorts by, since every such row holds the default. */
  const jobRows = db
    .prepare("SELECT * FROM ebeam_jobs WHERE batch_id = ? ORDER BY sort_order, id")
    .all(row.id) as JobRow[];
  const placements = placementsOf(db, jobRows.map((job) => job.id), letters);
  const jobs = jobRows.map((job) => ({
    id: job.id as JobId,
    name: job.name,
    currentNa: job.current_na,
    doseUcCm2: job.dose_uc_cm2,
    scanStep: job.scan_step,
    minScanStep: minScanStepFor(db, job.current_na, job.dose_uc_cm2),
    window: requireWindow(cassette, letterOf(job.window_key)),
    placements: placements.get(job.id) ?? [],
    markers: markersOf(job),
  }));

  const chips = (
    db
      .prepare("SELECT * FROM loading_chips WHERE batch_id = ? ORDER BY sort_order, id")
      .all(row.id) as ChipRow[]
  ).map((chip) => ({
    id: chip.id as LoadingChipId,
    chipId: chip.chip_id,
    name: chip.name,
    window: requireWindow(cassette, letterOf(chip.window_key)),
    widthUm: chip.width_um,
    centerXUm: chip.center_x_um,
    thicknessUm: chip.chip_id === null ? null : readSubstrateThicknessUm(db, chip.chip_id, null),
  }));

  return {
    id: row.id as BatchId,
    name: row.name,
    cassetteType: cassette,
    slotId: row.slot_id === null ? null : (row.slot_id as SlotId),
    flowStepId: row.flow_step_id === null ? null : (row.flow_step_id as FlowStepId),
    mine,
    windows: windowsOf(cassette),
    defaultWindow: defaultWindowOf(cassette),
    chips,
    jobs,
    patterns,
    candidates,
    uploads,
    unanalyzedUploads,
    unresolvedPlacementCount: jobs.reduce(
      (count, job) => count + job.placements.filter((p) => p.pattern === null).length,
      0,
    ),
  };
}

/** This person's loadings, oldest first, for the Batch select. */
export function listLoadings(caller: ActiveCaller): readonly LoadingSummary[] {
  const rows = getDb()
    .prepare("SELECT * FROM ebeam_batches WHERE owner_user_id = ? ORDER BY id")
    .all(caller.userId) as BatchRow[];
  return rows.map((row) => ({
    id: row.id as BatchId,
    name: row.name,
    cassetteType: cassetteOf(row),
    slotId: row.slot_id === null ? null : (row.slot_id as SlotId),
  }));
}

/** One loading, whole, for whoever may see it. */
export function readLoading(caller: ActiveCaller, id: BatchId): Loading {
  const db = getDb();
  const { row, mine } = readVisibleBatchRow(db, caller, id);
  return loadingFrom(db, caller, row, mine);
}

/**
 * THE OWN-PROCESS WAY IN, RESOLVED. Every rehearsal of this person's that belongs
 * to each of these steps, so a flow's own pages can list what was saved against
 * an exposure rather than only offer the builder's front door.
 *
 * `모의 JobMaker로 Job을 만들면 그 정보가 공정 플로우에 저장되도록 하면 좋을 것
 * 같아. 여러 개의 Job을 만들어서 저장할 수 있도록 하는게 좋을듯. 이렇게 저장한 Job
 * 목록은 전자빔리소그래피 편집 페이지에서 볼 수 있고.` Several per step, so this
 * answers a list where the function it replaced answered one id.
 *
 * TWO COLUMNS, ONE ANSWER, AND THE UNION IS THE POINT. A loading belongs to a
 * step either because somebody filed it there -- `ebeam_batches.flow_step_id`,
 * which is what 새 Batch 추가 writes when the press came from that step's pane --
 * or because one of its Jobs is shooting that step's pattern, which is
 * `loading_placements.flow_step_id`. Filing is the stronger fact and the only one
 * that survives a reader emptying the window, and the placement arm is what keeps
 * every loading built before 0052 answering: that column has been filled in since
 * 0051 and 0052 deliberately backfilled nothing, because filing those by guessing
 * would pick one step out of however many each of them shoots.
 *
 * TWO STATEMENTS FOR A WHOLE FLOW. The editor asks for every e-beam step on the
 * chip at once and the chip listing asks for every step of every chip, so a flow
 * carrying three exposures costs two queries rather than one per rail row.
 *
 * THIS PERSON'S OWN LOADINGS AND NOT EVERY VISIBLE ONE. A 담당자 may place a
 * commissioner's step in their own rehearsal, and the commissioner may see
 * nothing of it: the second read arm is the slot's runner, and the person whose
 * chip it is is not that. Listed against somebody else's Batch the link would
 * answer 404 at the far end, which is worse than no link at all.
 */
export function savedLoadingsForSteps(
  caller: ActiveCaller,
  stepIds: readonly FlowStepId[],
): ReadonlyMap<number, readonly SavedLoading[]> {
  if (stepIds.length === 0) return new Map();
  const db = getDb();
  const marks = stepIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT belongs.step_id AS step_id, b.id AS batch_id, b.name AS name,
              b.cassette_type AS cassette_type
         FROM ebeam_batches b
         JOIN (
                SELECT id AS batch_id, flow_step_id AS step_id
                  FROM ebeam_batches
                 WHERE flow_step_id IN (${marks})
                 UNION
                SELECT j.batch_id AS batch_id, p.flow_step_id AS step_id
                  FROM loading_placements p
                  JOIN ebeam_jobs j ON j.id = p.job_id
                 WHERE p.flow_step_id IN (${marks})
              ) belongs ON belongs.batch_id = b.id
        WHERE b.owner_user_id = ?
        ORDER BY belongs.step_id, b.id`,
    )
    .all(...stepIds, ...stepIds, caller.userId) as {
    step_id: number;
    batch_id: number;
    name: string;
    cassette_type: string;
  }[];
  if (rows.length === 0) return new Map();

  const batchMarks = rows.map(() => "?").join(", ");
  const jobRows = db
    .prepare(
      `SELECT batch_id, name FROM ebeam_jobs WHERE batch_id IN (${batchMarks})
        ORDER BY batch_id, sort_order, id`,
    )
    .all(...rows.map((row) => row.batch_id)) as { batch_id: number; name: string }[];
  const jobNames = new Map<number, string[]>();
  for (const job of jobRows) {
    jobNames.set(job.batch_id, [...(jobNames.get(job.batch_id) ?? []), job.name]);
  }

  const byStep = new Map<number, SavedLoading[]>();
  for (const row of rows) {
    byStep.set(row.step_id, [
      ...(byStep.get(row.step_id) ?? []),
      {
        id: row.batch_id as BatchId,
        name: row.name,
        cassetteType: cassetteTypeSchema.parse(row.cassette_type),
        jobNames: jobNames.get(row.batch_id) ?? [],
      },
    ]);
  }
  return byStep;
}

/**
 * THE COMMISSIONED WAY IN, RESOLVED. The loading built for this run, for the
 * person who has to load the cassette, or null where nobody has started one.
 *
 * `슬롯의 보유 목록(의뢰 경로)` is the second of the two ways in, and a holdings
 * list knows which run it is looking at where it knows no Batch at all. So the
 * link it draws names the run, and this is what turns that into a loading.
 *
 * NULL IS A STATE AND NOT A REFUSAL, which is why this answers it rather than
 * throwing. A window the lab opened this morning has no rehearsal in it yet, and
 * the page draws that as an empty state with `새 Batch 추가` in it. Making the
 * row here instead would be a GET that writes, reachable by drawing the page
 * twice.
 *
 * THE REFUSAL IS `asSlotRunner`'s AND NOT A SECOND RULE. A caller who does not
 * run this slot gets the same not_found a slot that does not exist gets, so the
 * link cannot be used to learn that somebody else's run has a rehearsal in it.
 *
 * THE OLDEST OF SEVERAL, because a window states how many loadings it runs and
 * two Batches for one run are an ordinary arrangement rather than a mistake.
 */
export function readSlotLoading(caller: ActiveCaller, slotId: SlotId): Loading | null {
  const db = getDb();
  if (asSlotRunner(readBookableSlot(db, caller, slotId), caller) === null) {
    throw new AccountError("not_found");
  }
  const row = db.prepare("SELECT * FROM ebeam_batches WHERE slot_id = ? ORDER BY id").get(slotId) as
    | BatchRow
    | undefined;
  if (row === undefined) return null;
  return loadingFrom(db, caller, row, row.owner_user_id === caller.userId);
}

/**
 * Every loading built for this run, oldest first, for the person who runs it.
 *
 * ALL OF THEM, WHERE `readSlotLoading` ANSWERS THE OLDEST. That one opens a
 * screen, which shows one Batch and has a select for the others; this one prints
 * what the 담당자 carries to the machine, and a Batch left out of it is a
 * cassette nobody loads. The refusal is the same.
 */
export function listSlotLoadings(caller: ActiveCaller, slotId: SlotId): readonly Loading[] {
  const db = getDb();
  if (asSlotRunner(readBookableSlot(db, caller, slotId), caller) === null) {
    throw new AccountError("not_found");
  }
  const rows = db
    .prepare("SELECT * FROM ebeam_batches WHERE slot_id = ? ORDER BY id")
    .all(slotId) as BatchRow[];
  return rows.map((row) => loadingFrom(db, caller, row, row.owner_user_id === caller.userId));
}

/** Whether this run has a loading at all, for a page that only decides what to offer. */
export function slotHasLoading(slotId: SlotId): boolean {
  return getDb().prepare("SELECT 1 FROM ebeam_batches WHERE slot_id = ? LIMIT 1").get(slotId) !== undefined;
}

/**
 * Whose chip each step pattern in these loadings is on, by step.
 *
 * READ OFF THE PATTERNS AND NOT OFF THE PLACEMENTS, because a pattern is in the
 * list only where this reader may place it: their own step, or one booked into a
 * run they operate, whose holdings already name the requester. A placement of
 * anything else keeps no name here, as it has no letter there.
 */
export function patternOwnersOf(loadings: readonly Loading[]): ReadonlyMap<number, PersonNames> {
  const stepIds = [
    ...new Set(
      loadings.flatMap((loading) =>
        loading.patterns.flatMap((pattern) => (pattern.kind === "step" ? [Number(pattern.stepId)] : [])),
      ),
    ),
  ];
  if (stepIds.length === 0) return new Map();
  const rows = getDb()
    .prepare(
      `SELECT s.id AS step_id, u.display_name, u.display_name_en
         FROM flow_steps s
         JOIN chips c ON c.id = s.chip_id
         JOIN users u ON u.id = c.owner_user_id
        WHERE s.id IN (${stepIds.map(() => "?").join(", ")})`,
    )
    .all(...stepIds) as { step_id: number; display_name: string; display_name_en: string | null }[];
  return new Map(
    rows.map((row) => [row.step_id, { displayName: row.display_name, displayNameEn: row.display_name_en }]),
  );
}

/**
 * The rehearsal filed under one of this person's own e-beam steps, or null.
 *
 * `모의 JobMaker로 Job을 만들면 그 정보가 공정 플로우에 저장되도록` -- the step pane
 * links here, and this is what turns a step into the loading saved under it.
 *
 * THE SAME SHAPE AS `readSlotLoading` AND FOR THE SAME REASON. Null is a state
 * rather than a refusal: a step nobody has rehearsed yet draws the empty tile
 * with `새 Batch 추가` on it, and making the row on the way in would be a GET
 * that writes.
 *
 * THE REFUSAL IS `assertPlaceable`'s, which is the rule the 배치 press already
 * runs on: a step is reachable here only by somebody whose own flow holds it or
 * who is the 담당자 on a run that commissioned it. So the link cannot be used to
 * learn that somebody else's step has a rehearsal under it.
 *
 * THE OLDEST OF SEVERAL, because `여러 개의 Job을 만들어서 저장할 수 있도록` means a
 * step carries as many rehearsals as a person cared to build. The others are in
 * the pane's own list, which is `savedLoadingsForSteps`.
 */
export function readStepLoading(caller: ActiveCaller, flowStepId: FlowStepId): Loading | null {
  const db = getDb();
  assertPlaceable(db, caller, { kind: "step", stepId: flowStepId });
  const row = db
    .prepare("SELECT * FROM ebeam_batches WHERE flow_step_id = ? ORDER BY id")
    .get(flowStepId) as BatchRow | undefined;
  if (row === undefined) return null;
  return loadingFrom(db, caller, row, row.owner_user_id === caller.userId);
}

function reread(db: Database.Database, caller: ActiveCaller, id: BatchId): Loading {
  return loadingFrom(db, caller, readOwnBatchRow(db, caller, id), true);
}

/**
 * Starts a loading under the name and cassette the `Batch 추가` popup confirmed.
 * Either may be absent, and then the server assigns `Batch{n}` and
 * `DEFAULT_CASSETTE`, which is what the popup prefills.
 *
 * A slot may be named, and it is a label rather than a gate: which patterns this
 * person may place is asked per pattern, because section 7's closing decision is
 * that a loading's seat count and a cassette's windows are not to be matched to
 * each other.
 */
export function createLoading(
  caller: ActiveCaller,
  slotId: SlotId | null,
  flowStepId: FlowStepId | null,
  chosen: { readonly name?: string; readonly cassetteType?: CassetteType } = {},
): Loading {
  const db = getDb();
  if (slotId !== null && asSlotRunner(readBookableSlot(db, caller, slotId), caller) === null) {
    throw new AccountError("not_found");
  }
  /* THE STEP IS CHECKED THE WAY A PLACEMENT'S IS, which is the same entitlement:
     filing a rehearsal under somebody's exposure is no less than putting that
     exposure's pattern in a window, and `assertPlaceable` is where that question
     already lives. A step on somebody else's chip answers the not_found a step
     that does not exist answers, so the parameter cannot be used to learn that a
     chip has an exposure on it. */
  if (flowStepId !== null) assertPlaceable(db, caller, { kind: "step", stepId: flowStepId });
  const existing = (
    db.prepare("SELECT name FROM ebeam_batches WHERE owner_user_id = ?").all(caller.userId) as {
      name: string;
    }[]
  ).map((row) => row.name);
  const id = Number(
    db
      .prepare(
        /* BORN CURATED, WHICH IS WHAT MAKES A NEW BATCH OPEN EMPTY. `차라리 그냥
           첫 화면에서 패턴 아무것도 없게 하고 +를 누르면 ... 패턴을 직접 추가하게
           하는게 나을것같어.` A Batch that filled itself from every exposure the
           person can place put patterns in the list that nobody chose, and the
           reader's first job was then to work out which of them to take out.

           NO MIGRATION GOES WITH THIS, AND THAT IS THE DECISION RATHER THAN AN
           OMISSION. `patternListOf`'s legacy arm is the promise that a Batch
           built yesterday opens looking exactly as it did, and rewriting the
           existing rows to curated would empty the list of every Batch the owner
           is working in. So only a Batch born from here is a selection from the
           first read; every older row keeps filling itself until somebody
           removes a pattern from it. */
        `INSERT INTO ebeam_batches (owner_user_id, slot_id, flow_step_id, name, cassette_type, pattern_list_curated)
         VALUES (?, ?, ?, ?, ?, 1)`,
      )
      .run(
        caller.userId,
        slotId,
        flowStepId,
        chosen.name ?? nextName(existing, "Batch"),
        chosen.cassetteType ?? DEFAULT_CASSETTE,
      ).lastInsertRowid,
  ) as BatchId;
  return reread(db, caller, id);
}

export function renameLoading(caller: ActiveCaller, id: BatchId, name: string): Loading {
  const db = getDb();
  readOwnBatchRow(db, caller, id);
  db.prepare("UPDATE ebeam_batches SET name = ? WHERE id = ?").run(name, id);
  return reread(db, caller, id);
}

/**
 * Changes which cassette this loading is in.
 *
 * `현재 카세트 타입에 없는 window에 이미 배치된 칩/패턴이 있어 변경할 수 없습니다.
 * 먼저 해당 배치를 옮기거나 삭제해주세요.` The refusal comes first and in those
 * words; 0051's paired CHECK would abort the same UPDATE a statement later, which
 * is the backstop rather than the message.
 */
export function setCassette(caller: ActiveCaller, id: BatchId, cassette: CassetteType): Loading {
  const db = getDb();
  readOwnBatchRow(db, caller, id);
  const keeping = new Set(windowsOf(cassette).map((w) => w.letter));
  const occupied = [
    ...(db.prepare("SELECT DISTINCT window_key FROM ebeam_jobs WHERE batch_id = ?").all(id) as {
      window_key: string;
    }[]),
    ...(db.prepare("SELECT DISTINCT window_key FROM loading_chips WHERE batch_id = ?").all(id) as {
      window_key: string;
    }[]),
  ];
  if (occupied.some((row) => !keeping.has(letterOf(row.window_key)))) {
    throw new AccountError("cassette_window_occupied", { cassette });
  }
  db.prepare("UPDATE ebeam_batches SET cassette_type = ? WHERE id = ?").run(cassette, id);
  return reread(db, caller, id);
}

/** Deletes a loading with everything in it, which 0051's cascades do in one statement. */
export function deleteLoading(caller: ActiveCaller, id: BatchId): void {
  const db = getDb();
  readOwnBatchRow(db, caller, id);
  db.prepare("DELETE FROM ebeam_batches WHERE id = ?").run(id);
}

/**
 * Which of beta's chips a rectangle may claim to be.
 *
 * THE SAME TWO ARMS AS A PLACEMENT, read off the pattern list rather than asked
 * again: a chip somebody may put in a window is a chip they have an exposure step
 * for, by owning it or by running the slot holding it. An operator loading a
 * commissioner's chip is the ordinary case and is why this is not an ownership
 * check.
 *
 * Null is always allowed, because the old surface's chip is anonymous and a bare
 * piece with no flow yet is a rectangle a person still has to draw.
 *
 * THE CANDIDATE SET AND NOT THE PATTERN LIST, which became two different
 * questions when the list became a selection. A reader who dropped a pattern
 * from the list because they are out of beam time has not stopped owning that
 * chip, so asking the list would refuse a rectangle they may name.
 */
function assertNameableChip(caller: ActiveCaller, chipId: number | null): void {
  if (chipId === null) return;
  if (!placeableFor(caller).some((step) => Number(step.chipId) === chipId)) {
    throw new AccountError("not_found");
  }
}

/**
 * Puts a chip rectangle in a window, with everything the dialog asked for.
 *
 * EVERY FIELD ARRIVES WITH THE PRESS, which is what the popup changed. `[+버튼]
 * 누르면 팝업창이 떠서 이름, 윈도우, 가로길이, 중심위치 를 입력해서 넣을 수 있도록
 * 하는거야. 그 다음 확인을 누르면 목록에 그냥 리스트로 추가되는거지.` Before this
 * the row was born at the canvas's window with a default name and a centre of
 * zero, and a reader then typed the other three into boxes on the row. Each
 * remains optional on the wire, because the server is still what names a chip
 * nobody named and still puts one at the centre.
 */
export function addChip(
  caller: ActiveCaller,
  id: BatchId,
  letter: SeatLetter,
  change: {
    readonly name?: string;
    readonly widthUm: number;
    readonly centerXUm: number;
    readonly chipId: number | null;
  },
): Loading {
  const db = getDb();
  const batch = readOwnBatchRow(db, caller, id);
  const window = requireWindow(cassetteOf(batch), letter);
  assertNameableChip(caller, change.chipId);
  const existing = (
    db.prepare("SELECT name FROM loading_chips WHERE batch_id = ?").all(id) as { name: string }[]
  ).map((row) => row.name);
  db.prepare(
    `INSERT INTO loading_chips
       (batch_id, cassette_type, chip_id, name, window_key, width_um, center_x_um, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    window.cassette,
    change.chipId,
    change.name ?? nextName(existing, "chip"),
    window.letter,
    change.widthUm,
    change.centerXUm,
    nextSortOrder(db, "loading_chips", id),
  );
  return reread(db, caller, id);
}

/**
 * The chip list in a new order, as a permutation of what is there.
 *
 * THE SAME RULE `reorderPatterns` STATES, AND THE SAME REFUSAL. A list that
 * moved under the reader -- a chip deleted in another tab -- hears `패턴 목록이
 * 최신 상태와 일치하지 않습니다` rather than having a partial order written over
 * it, because a permutation missing a member would silently drop that member to
 * the end next read.
 */
export function reorderChips(
  caller: ActiveCaller,
  id: BatchId,
  chipIds: readonly LoadingChipId[],
): Loading {
  const db = getDb();
  readOwnBatchRow(db, caller, id);
  const live = (
    db.prepare("SELECT id FROM loading_chips WHERE batch_id = ?").all(id) as { id: number }[]
  ).map((chip) => chip.id);
  assertPermutation(live, chipIds);
  writeSortOrder(db, "loading_chips", id, chipIds.map(Number));
  return reread(db, caller, id);
}

/**
 * A whole-list order, or the refusal that says the list moved. One function,
 * because three lists ask it.
 *
 * Over whatever the list's members are compared by, which is a row id for the
 * two tables and `patternKey` for the pattern list. A pattern has no id of its
 * own, so the key is what stands in.
 */
function assertPermutation<T>(live: readonly T[], asked: readonly T[]): void {
  const same =
    asked.length === live.length &&
    new Set(asked).size === asked.length &&
    asked.every((member) => live.includes(member));
  if (!same) throw new AccountError("stale_state", { held: live.length });
}

/** One field of one chip row, committed as the box loses focus, which is what the old list does. */
export function editChip(
  caller: ActiveCaller,
  id: LoadingChipId,
  change: {
    readonly name?: string;
    readonly windowKey?: SeatLetter;
    readonly widthUm?: number;
    readonly centerXUm?: number;
  },
): Loading {
  const db = getDb();
  const row = db.prepare("SELECT * FROM loading_chips WHERE id = ?").get(id) as
    | (ChipRow & { batch_id: number })
    | undefined;
  if (!row) throw new AccountError("not_found");
  const batch = readOwnBatchRow(db, caller, row.batch_id as BatchId);
  const window =
    change.windowKey === undefined ? null : requireWindow(cassetteOf(batch), change.windowKey);

  db.prepare(
    `UPDATE loading_chips
        SET name = COALESCE(?, name),
            window_key = COALESCE(?, window_key),
            width_um = COALESCE(?, width_um),
            center_x_um = COALESCE(?, center_x_um)
      WHERE id = ?`,
  ).run(
    change.name ?? null,
    window?.letter ?? null,
    change.widthUm ?? null,
    change.centerXUm ?? null,
    id,
  );
  return reread(db, caller, row.batch_id as BatchId);
}

export function deleteChip(caller: ActiveCaller, id: LoadingChipId): Loading {
  const db = getDb();
  const row = db.prepare("SELECT batch_id FROM loading_chips WHERE id = ?").get(id) as
    | { batch_id: number }
    | undefined;
  if (!row) throw new AccountError("not_found");
  readOwnBatchRow(db, caller, row.batch_id as BatchId);
  db.prepare("DELETE FROM loading_chips WHERE id = ?").run(id);
  return reread(db, caller, row.batch_id as BatchId);
}

/**
 * Adds a Job, with whatever the dialog asked for and the born values for the
 * rest.
 *
 * `Job도 비슷하게 그런 형식으로`: the press opens a popup holding the same four
 * figures the row used to carry as boxes, so all four arrive with the insert.
 * Each stays optional, because `새 Batch 추가`'s own grammar is that the server
 * fills in what nobody stated, and because every Job ever made before this was
 * made with none of them.
 *
 * THE FLOOR IS CHECKED HERE TOO AND IT WAS NOT BEFORE. A Job used to be born at
 * `5nA / 350 / 8`, which is a pair the lab's dwell settings allow, so the first
 * figure a person could state was in `set_job_params` and the insert needed no
 * check. A dialog states all three at once, so the insert is now a place a
 * below-floor scan step can arrive, and it answers the machine's own refusal.
 */
export function addJob(
  caller: ActiveCaller,
  id: BatchId,
  params: {
    readonly currentNa?: number;
    readonly doseUcCm2?: number;
    readonly scanStep?: number;
    readonly windowKey?: SeatLetter;
    readonly markers?: AlignmentMarkers;
  },
): Loading {
  const db = getDb();
  const batch = readOwnBatchRow(db, caller, id);
  const cassette = cassetteOf(batch);
  const currentNa = params.currentNa ?? NEW_JOB.currentNa;
  const doseUcCm2 = params.doseUcCm2 ?? NEW_JOB.doseUcCm2;
  const scanStep = params.scanStep ?? NEW_JOB.scanStep;
  assertAboveFloor(db, currentNa, doseUcCm2, scanStep);
  const window =
    params.windowKey === undefined
      ? defaultWindowOf(cassette)
      : requireWindow(cassette, params.windowKey);
  const existing = (
    db.prepare("SELECT name FROM ebeam_jobs WHERE batch_id = ?").all(id) as { name: string }[]
  ).map((row) => row.name);
  /* THE MARKERS ARE STILL NOT NAMED IN THE INSERT, AND THAT IS WHY THIS WRITES
     THEM AFTERWARDS RATHER THAN LISTING TEN MORE COLUMNS. An insert naming no
     marker column takes 0052's defaults, which is base.gds's P and Q and no R or
     S; naming a fallback here would be a second answer to the question the
     column defaults already answer, and the two would drift. The create popup
     always states its markers, typed by hand into boxes that open empty, so the
     defaults are what an older caller that names none still gets.

     So a caller that states markers gets `setJobMarkers` run over the row the
     insert just made, and a caller that does not never touches those columns.
     The reader sees one press either way: both statements are inside the request
     the popup's 확인 makes, and the second cannot refuse -- `setJobMarkers` has
     no refusal, by its own docblock, because no window check applies to a cross
     that is drawn and never shot. */
  const info = db
    .prepare(
      `INSERT INTO ebeam_jobs
       (batch_id, cassette_type, name, current_na, dose_uc_cm2, scan_step, window_key, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      cassette,
      nextName(existing, "Job"),
      currentNa,
      doseUcCm2,
      scanStep,
      window.letter,
      nextSortOrder(db, "ebeam_jobs", id),
    );
  if (params.markers !== undefined) {
    return setJobMarkers(caller, Number(info.lastInsertRowid) as unknown as JobId, params.markers);
  }
  return reread(db, caller, id);
}

/**
 * One Job's four figures, always together.
 *
 * `최소 scan step이 current와 dose에 함께 걸려 있기` -- one box at a time would
 * check the new scan step against the sibling values still in the database, so
 * the command takes all of them or none. The shape of the command is what
 * enforces that, not a note telling a page to send requests in order.
 *
 * THE WINDOW TRAVELS WITH THEM, AND IT USED TO BE A SECOND COMMAND. The row's
 * four boxes became one dialog whose 확인 is one press, and two commands behind
 * one press is a state where the parameters landed and the window did not: a
 * refused scan step would leave the Job in a window nobody is looking at. So
 * `set_job_params` and `set_job_window` are gone and this is what replaced them.
 * The window is the Job's, so every placement under it moves with it.
 */
export function editJob(
  caller: ActiveCaller,
  id: JobId,
  params: {
    readonly currentNa: number;
    readonly doseUcCm2: number;
    readonly scanStep: number;
    readonly windowKey: SeatLetter;
  },
): Loading {
  const db = getDb();
  const { row, batch } = readOwnJobRow(db, caller, id);
  assertAboveFloor(db, params.currentNa, params.doseUcCm2, params.scanStep);
  const window = requireWindow(cassetteOf(batch), params.windowKey);
  db.prepare(
    "UPDATE ebeam_jobs SET current_na = ?, dose_uc_cm2 = ?, scan_step = ?, window_key = ? WHERE id = ?",
  ).run(params.currentNa, params.doseUcCm2, params.scanStep, window.letter, row.id);
  return reread(db, caller, batch.id as BatchId);
}

/**
 * One Job's alignment markers, all of them at once.
 *
 * NOTHING ABOUT EXPOSURE PASSES THROUGH HERE, AND THAT IS THE COMMAND'S WHOLE
 * SHAPE. `마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면 되는거니까
 * 조심해!` It takes no step id, writes no row to `loading_placements`, touches
 * neither the pattern list nor `pattern_list_curated`, and the ten columns it
 * writes are scalars on the Job. There is no argument to this function that
 * could put a marker in front of the beam.
 *
 * ALL SIX FIGURES TOGETHER, like the Job's own four and for the same reason: the
 * dialog's 확인 is one press, and two commands behind one press is a state where
 * the arm landed and the positions did not.
 *
 * NO WINDOW CHECK. A marker outside the window is a thing the drawing shows and
 * the reader then moves, which is the honest answer for the one chip window
 * base.gds's own y of 6000 does not fit -- piece1's A is 8 mm tall. Refusing it
 * would make the default unsavable there. lib/beta/alignment-markers.ts carries
 * the bound that is refused, which is a figure no cassette could hold.
 */
export function setJobMarkers(
  caller: ActiveCaller,
  id: JobId,
  markers: AlignmentMarkers,
): Loading {
  const db = getDb();
  const { row, batch } = readOwnJobRow(db, caller, id);
  db.prepare(
    `UPDATE ebeam_jobs
        SET marker_arm_um = ?, marker_width_um = ?,
            marker_p_x_um = ?, marker_p_y_um = ?,
            marker_q_x_um = ?, marker_q_y_um = ?,
            marker_r_x_um = ?, marker_r_y_um = ?,
            marker_s_x_um = ?, marker_s_y_um = ?
      WHERE id = ?`,
  ).run(
    markers.armUm,
    markers.widthUm,
    markers.p.xUm,
    markers.p.yUm,
    markers.q.xUm,
    markers.q.yUm,
    markers.r?.xUm ?? null,
    markers.r?.yUm ?? null,
    markers.s?.xUm ?? null,
    markers.s?.yUm ?? null,
    row.id,
  );
  return reread(db, caller, batch.id as BatchId);
}

/** The machine's own refusal, in one place, because two statements now write a scan step. */
function assertAboveFloor(
  db: Database.Database,
  currentNa: number,
  doseUcCm2: number,
  scanStep: number,
): void {
  const floor = minScanStepFor(db, currentNa, doseUcCm2);
  if (scanStep < floor) throw new AccountError("scan_step_below_floor", { minScanStep: floor });
}

/** The Job list in a new order, under `reorderChips`' rule and its refusal. */
export function reorderJobs(caller: ActiveCaller, id: BatchId, jobIds: readonly JobId[]): Loading {
  const db = getDb();
  readOwnBatchRow(db, caller, id);
  const live = (
    db.prepare("SELECT id FROM ebeam_jobs WHERE batch_id = ?").all(id) as { id: number }[]
  ).map((job) => job.id);
  assertPermutation(live, jobIds);
  writeSortOrder(db, "ebeam_jobs", id, jobIds.map(Number));
  return reread(db, caller, id);
}

/** Deletes a Job and the placements under it, which 0051's cascade does. `Job을 삭제할까요? 배치된 패턴도 함께 삭제됩니다.` */
export function deleteJob(caller: ActiveCaller, id: JobId): Loading {
  const db = getDb();
  const { row, batch } = readOwnJobRow(db, caller, id);
  db.prepare("DELETE FROM ebeam_jobs WHERE id = ?").run(row.id);
  return reread(db, caller, batch.id as BatchId);
}

/**
 * Rewrites the pattern list's order, whole.
 *
 * A PERMUTATION OF WHAT IS THERE OR NOTHING, which is the old route's rule, and
 * `패턴 목록이 최신 상태와 일치하지 않습니다. 새로고침 후 다시 시도하세요.` is
 * what a list that has moved under the person hears. `stale_state` carries that
 * sentence already, in those words.
 */
export function reorderPatterns(
  caller: ActiveCaller,
  id: BatchId,
  patterns: readonly PatternRef[],
): Loading {
  const db = getDb();
  const row = readOwnBatchRow(db, caller, id);
  const live = patternListOf(caller, row).patterns.map((pattern) => patternKey(pattern));
  assertPermutation(live, patterns.map((pattern) => patternKey(pattern)));
  writePatternList(db, id, reordered(parsePatternList(row.pattern_list), patterns));
  return reread(db, caller, id);
}

/**
 * Puts a drawing on a line of its own, which is the picker's 확인.
 *
 * `패턴 목록 오른쪽에 [+버튼]을 누르면 팝업창이 뜨고 로딩된 패턴을 불러오는 형태면
 * 될듯?? 아 그리고 노광할 레이어를 선택가능하게 하고. 이미 선택된 패턴이면
 * (선택됨)으로 표시해주면 될것같고`. 확인 on a marked one used to edit it. The row's
 * pen does that now, and what was missing was a second line: a line writes one
 * set of layers, so 1/0 at 220 and 2/0 at 240 needs the drawing twice.
 */
export function addPattern(
  caller: ActiveCaller,
  id: BatchId,
  source: PatternSourceRef,
  settings: PickSettings,
): Loading {
  const row = readOwnBatchRow(getDb(), caller, id);
  return setPattern(caller, id, nextLineOf(patternListOf(caller, row).patterns, source), settings);
}

/**
 * Changes which layers one line of the list exposes and the region of its layout
 * it loads, or puts the line there when the list does not hold it.
 *
 * THE PLACEMENT GATE AND NOT THE LIST'S OWN, which is `assertPlaceable`. Putting
 * a pattern in the list is the same entitlement as placing one in a window, and
 * a step that is neither this person's nor held by a run they operate answers the
 * not_found a step that never existed answers.
 *
 * A REGION HAS TO HOLD EVERY LAYER THE PICK WRITES. `반드시 내가 지정한 레이어의
 * 패턴들을 포함할 수 있는 영역이어야 하고.` The picker refuses one that does not
 * before it sends, through the same `regionShortfalls`, so this answers a page
 * that went stale under its reader. Placements keep their centres: a new region
 * moves what sits around each centre, not where the centre is.
 */
export function setPattern(
  caller: ActiveCaller,
  id: BatchId,
  pattern: PatternRef,
  settings: PickSettings,
): Loading {
  const db = getDb();
  const row = readOwnBatchRow(db, caller, id);
  assertPlaceable(db, caller, pattern);
  if (settings.region !== null) assertRegionHolds(caller, pattern, settings.layers, settings.region);
  const live = patternListOf(caller, row).patterns.map((entry) => patternRef(entry));
  writePatternList(db, id, withPattern(parsePatternList(row.pattern_list), live, pattern, settings));
  return reread(db, caller, id);
}

/**
 * Refuses a region that cuts a layer this pick writes, naming each short edge
 * and by how much in the refusal's detail.
 *
 * The layers are the live pattern's, read the way `patternListOf` reads them. A
 * pattern with no measured layer writes nothing a region could cut.
 */
function assertRegionHolds(
  caller: ActiveCaller,
  pattern: PatternRef,
  layers: readonly PickedLayer[] | null,
  region: PatternRegion,
): void {
  const key = sourceKey(pattern);
  const live =
    pattern.kind === "layout"
      ? listLayouts(caller).filter(isReadyLayout).map(patternFromLayout)
      : placeableFor(caller).map(patternFromStep);
  const measured = live.find((facts) => sourceKey(facts) === key)?.layoutLayers ?? [];
  const short = regionShortfalls(region, exposedBox(measured, layers));
  if (short.length > 0) {
    throw new AccountError("invalid_input", {
      field: "region",
      ...Object.fromEntries(short.map((edge) => [edge.edge, edge.shortUm])),
    });
  }
}

/**
 * Takes a pattern out of the list.
 *
 * `노광을 안 할 수도 있는거니까 시간 모자라서.` It leaves every placement of that
 * pattern standing, which is 0051's own rule for a pattern that has left the
 * list: the placement rows are kept so a person is told their arrangement has a
 * hole in it rather than handed a loading that quietly rearranged itself. Those
 * rows then read as `(다른 사람의 패턴)` rather than `(사라진 패턴)`, because the
 * step is alive and the placement list is where a reader deletes them.
 *
 * IT IS THE ONLY COMMAND THAT CURATES THE LIST, which is why it has to hand the
 * whole surviving list down rather than a step id. Until somebody removes one,
 * the list is every pattern this person can place and the document holds an
 * order over it; after this it is a list.
 */
export function removePattern(caller: ActiveCaller, id: BatchId, pattern: PatternRef): Loading {
  const db = getDb();
  const row = readOwnBatchRow(db, caller, id);
  const held = patternListOf(caller, row).patterns.map((entry) => patternRef(entry));
  const left = withoutPattern(parsePatternList(row.pattern_list), held, pattern);
  /* THE LIST AND THE FLAG IN ONE STATEMENT, which is what makes 0052's split
     safe. Written apart, a write that died between them would leave a shortened
     list with the flag still clear, and the next read would refill it from the
     live set and hand the reader back the pattern they had just removed. */
  db.prepare(
    "UPDATE ebeam_batches SET pattern_list = ?, pattern_list_curated = 1 WHERE id = ?",
  ).run(serializePatternList(left), id);
  return reread(db, caller, id);
}

/**
 * Whether this caller may put this pattern in a window at all.
 *
 * THREE ARMS, ONE PER WAY A PATTERN CAN BE THIS CALLER'S. A step on their own
 * chip, through flows.ts's ownership gate; a step a slot they run is holding,
 * through asSlotRunner; or one of their own uploads, through layouts.ts's
 * `ownsLayout`. A pattern that is none of those answers the not_found a pattern
 * that does not exist answers, so neither command can be used to learn that
 * somebody else's chip has an exposure on it or that another designer has a
 * layout.
 *
 * THE LAYOUT ARM IS `ownsLayout` AND NOT A QUERY WRITTEN HERE, because
 * layouts.ts states it is the only file that issues SQL against that table and
 * because that function already answers the indistinguishable false: somebody
 * else's layout, a soft-deleted one and one that never existed are one answer
 * there.
 *
 * AN UPLOAD HAS NO SECOND ARM AND IS NOT MEANT TO. A 담당자 standing at the
 * machine may place a step a run they operate is holding, because the chip being
 * shot is the commissioner's; nobody else's upload is ever a pattern they may
 * load, because an upload is not commissioned to anyone.
 */
function assertPlaceable(db: Database.Database, caller: ActiveCaller, pattern: PatternRef): void {
  if (pattern.kind === "layout") {
    if (!ownsLayout(caller, pattern.layoutId)) throw new AccountError("not_found");
    return;
  }
  if (runsSlotHoldingStep(db, caller, pattern.stepId) !== null) return;
  // Throws not_found of its own for a step on somebody else's chip, which is the
  // answer this function wants anyway.
  readOwnStep(caller, pattern.stepId);
}

/**
 * Places a pattern in a Job, where the reader dropped it.
 *
 * THE COORDINATE ARRIVES WITH THE PLACEMENT NOW. `실제 전자빔 JobMaker는 여기서
 * 오른쪽 윈도우로 드래그앤드롭해서 패턴을 배치하고 (별도의 배치버튼 없음)` -- the
 * gesture IS a coordinate, so sending the origin and making the person type their
 * way back to where they let go would throw away the whole of what they said. It
 * stays optional and defaults to the window's centre, which is the old button's
 * `{patternKey, centerXUm: 0, centerYUm: 0}` and is still what the keyboard path
 * means by a placement: a reader with no pointer has no coordinate to offer until
 * the parameters dialog.
 *
 * Nothing refuses a second copy of a pattern already placed -- `같은 패턴을 한 Job
 * 안에서도 여러 번 놓을 수 있습니다` -- and 0051 carries no index that could.
 *
 * CHIP MARKS ARRIVE ONLY WITH A PASTE. A copy carries its source's marks, because
 * they are that placement's parameters; a drop and the keyboard path name none,
 * which is a placement with none.
 */
export function placePattern(
  caller: ActiveCaller,
  id: JobId,
  pattern: PatternRef,
  placed: {
    readonly centerXUm?: number;
    readonly centerYUm?: number;
    readonly chipMarks?: AlignmentMarkers | null;
  },
): Loading {
  const db = getDb();
  const { row, batch } = readOwnJobRow(db, caller, id);
  assertPlaceable(db, caller, pattern);
  /* ONE STATEMENT WITH BOTH COLUMNS AND A NULL IN ONE OF THEM, rather than two
     INSERTs chosen by arm. 0053's CHECK is what makes that safe to write this
     way: a pair with both set is refused by the database, so the only thing the
     two bindings can produce is the row the ref says. */
  db.prepare(
    `INSERT INTO loading_placements
       (job_id, flow_step_id, layout_id, pattern_line, center_x_um, center_y_um, ${CHIP_MARK_COLUMNS.join(", ")})
     VALUES (?, ?, ?, ?, ?, ?, ${CHIP_MARK_COLUMNS.map(() => "?").join(", ")})`,
  ).run(
    row.id,
    pattern.kind === "step" ? pattern.stepId : null,
    pattern.kind === "layout" ? pattern.layoutId : null,
    pattern.line ?? null,
    placed.centerXUm ?? 0,
    placed.centerYUm ?? 0,
    ...chipMarkValues(placed.chipMarks ?? null),
  );
  return reread(db, caller, batch.id as BatchId);
}

/**
 * One placement's parameters, all of them at once: its centre and its chip marks.
 *
 * `배치 후에 그 윈도우 창 안에서 더블클릭해갖고 배치 파라미터들을 정하거든.` The
 * popup that double click opens is one 확인, so it is one command carrying every
 * box on it, for `setJobMarkers`' reason: two commands behind one press is a
 * state where the centre landed and the marks did not. Null takes the marks off,
 * which is what the popup sends when every mark box is empty.
 *
 * NO WINDOW CHECK ON THE MARKS, for the reason `setJobMarkers` gives: a mark
 * outside the window is a thing the drawing shows and the reader then moves.
 */
export function editPlacement(
  caller: ActiveCaller,
  id: PlacementId,
  params: {
    readonly centerXUm: number;
    readonly centerYUm: number;
    readonly chipMarks: AlignmentMarkers | null;
  },
): Loading {
  const db = getDb();
  const batchId = batchOfPlacement(db, caller, id);
  db.prepare(
    `UPDATE loading_placements
        SET center_x_um = ?, center_y_um = ?, ${CHIP_MARK_COLUMNS.map((column) => `${column} = ?`).join(", ")}
      WHERE id = ?`,
  ).run(params.centerXUm, params.centerYUm, ...chipMarkValues(params.chipMarks), id);
  return reread(db, caller, batchId);
}

/**
 * SEVERAL PLACEMENTS CARRIED BY ONE DELTA, OR NONE OF THEM.
 *
 * `드래그해서 여러 패턴 한꺼번에 이동하는것도 가능하게 해줘.` The gesture moves a
 * group, so the write is one row in the log rather than N, and a group half
 * moved is the one outcome worth engineering against: nothing in this schema
 * remembers what the arrangement was, so a run that died between the third and
 * the fourth row would leave a person to put it back by hand from memory.
 *
 * A DELTA AND NOT N COORDINATE PAIRS, WHICH IS WHAT MAKES THE SHAPE SAFE RATHER
 * THAN MERELY CHECKED. `묶음 이동이 모양을 망가뜨리면 그건 이동이 아닙니다.`
 * One delta applied to N rows cannot change the gaps between them: the property
 * holds by construction and there is nothing for a test to sample. Handed N
 * absolute pairs the server would have to trust that the page did the same
 * subtraction N times, an arithmetic it cannot check, and the grid rule would
 * then have a second home on this side of the wire. The page keeps the grid,
 * because `DRAG_GRID_UM`'s own block says the grid belongs to the gesture, and
 * the server is told only how far.
 *
 * THE SAME TWO GATES `editPlacement` HAS, APPLIED TO EVERY ID BEFORE ANY WRITE.
 * Each id has to name a row, and that row's Batch has to be this caller's;
 * `batchOfPlacement` is both, and running it over the whole list first is what
 * makes a refusal total. It is NOT gated on the placements sharing a Job, which
 * the singular command cannot check either: a Job is a beam setting rather than
 * a spatial grouping, and the page only ever picks inside one anyway. They do
 * have to share a Batch, because one loading is what the answer describes.
 *
 * REPEATED IDS COLLAPSE. `[5, 5]` would otherwise move row 5 twice and break the
 * one invariant this command exists for, from a list the schema would accept.
 */
export function movePlacements(
  caller: ActiveCaller,
  ids: readonly PlacementId[],
  by: { readonly dxUm: number; readonly dyUm: number },
): Loading {
  const db = getDb();
  const unique = [...new Map(ids.map((id) => [Number(id), id])).values()];
  const batches = new Set(unique.map((id) => Number(batchOfPlacement(db, caller, id))));
  const [batchId] = [...batches];
  if (batches.size !== 1 || batchId === undefined) throw new AccountError("not_found");

  const update = db.prepare(
    `UPDATE loading_placements
        SET center_x_um = center_x_um + ?, center_y_um = center_y_um + ?
      WHERE id = ?`,
  );
  db.transaction(() => {
    for (const id of unique) update.run(by.dxUm, by.dyUm, id);
  })();
  return reread(db, caller, batchId as BatchId);
}

export function deletePlacement(caller: ActiveCaller, id: PlacementId): Loading {
  const db = getDb();
  const batchId = batchOfPlacement(db, caller, id);
  db.prepare("DELETE FROM loading_placements WHERE id = ?").run(id);
  return reread(db, caller, batchId);
}

/** The loading a placement is in, having proved this caller owns it. Two rows up: placement, Job, Batch. */
function batchOfPlacement(db: Database.Database, caller: ActiveCaller, id: PlacementId): BatchId {
  const row = db
    .prepare(
      "SELECT j.batch_id FROM loading_placements p JOIN ebeam_jobs j ON j.id = p.job_id WHERE p.id = ?",
    )
    .get(id) as { batch_id: number } | undefined;
  if (!row) throw new AccountError("not_found");
  readOwnBatchRow(db, caller, row.batch_id as BatchId);
  return row.batch_id as BatchId;
}

/**
 * EVERY WRITE THE BUILDER MAKES, IN THE ORDER A PERSON MAKES THEM, which is
 * section 3's. The arms run from opening the screen to drawing the preview, so a
 * reader can follow this union against the spec's own walkthrough.
 *
 * `scan_step_floor` is the one arm that writes nothing. It is here rather than as
 * a GET because this surface has no GET routes, and it exists because the
 * machine's refusal names a figure the wire cannot carry: the page asks for the
 * floor at a current and dose nobody has saved yet, and then prints the sentence
 * with the number in it.
 */
/** The layers one line writes. An empty tick list is `[]` on the wire; `settingsOf` says what it means. */
const pickedLayersSchema = z
  .array(z.object({ layer: z.number().int(), datatype: z.number().int() }))
  .max(200)
  .nullable()
  .default(null);

/**
 * An empty tick list and no tick list are one answer: every layer the layout
 * draws. Normalised here rather than in the schema so the wire can carry what a
 * cleared dialog actually sends.
 */
function settingsOf(command: {
  readonly layers: readonly PickedLayer[] | null;
  readonly region: PatternRegion | null;
}): PickSettings {
  return {
    layers: command.layers === null || command.layers.length === 0 ? null : command.layers,
    region: command.region,
  };
}

/** One rule for a Batch's name, so the popup that makes one and the popup that renames one agree. */
const batchNameSchema = z.string().trim().min(1).max(120);

export const ebeamJobCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create_loading"),
    slotId: slotIdSchema.nullable(),
    /* Which exposure this rehearsal is for, where the press came from that
       exposure's own pane. Defaulted rather than required, because 새 Batch 추가
       on the builder's front door names no step and every loading made before
       0052 was made that way. */
    flowStepId: flowStepIdSchema.nullable().default(null),
    // The popup's two boxes. Optional so a caller that names neither still gets
    // the server's `Batch{n}` in the default cassette.
    name: batchNameSchema.optional(),
    cassetteType: cassetteTypeSchema.optional(),
  }),
  z.object({
    type: z.literal("rename_loading"),
    batchId: batchIdSchema,
    name: batchNameSchema,
  }),
  z.object({ type: z.literal("set_cassette"), batchId: batchIdSchema, cassetteType: cassetteTypeSchema }),
  z.object({ type: z.literal("delete_loading"), batchId: batchIdSchema }),
  z.object({
    type: z.literal("add_chip"),
    batchId: batchIdSchema,
    windowKey: seatLetterSchema,
    // The old box is born holding "22" and a person may change it before
    // pressing, so the default belongs on the wire rather than only in the page.
    widthUm: z.number().positive().max(200_000).default(DEFAULT_CHIP_WIDTH_UM),
    // Which of beta's chips this rectangle is, where the person says. Null is the
    // old surface's anonymous chip and stays reachable.
    chipId: z.number().int().positive().nullable().default(null),
    // The dialog's other two. Both still optional, because the server is what
    // names a chip nobody named and what puts one at the window's centre.
    name: z.string().trim().min(1).max(120).optional(),
    centerXUm: z.number().finite().default(0),
  }),
  z.object({
    type: z.literal("reorder_chips"),
    batchId: batchIdSchema,
    chipIds: z.array(loadingChipIdSchema).max(500),
  }),
  z.object({
    type: z.literal("edit_chip"),
    chipId: loadingChipIdSchema,
    name: z.string().trim().min(1).max(120).optional(),
    windowKey: seatLetterSchema.optional(),
    widthUm: z.number().positive().max(200_000).optional(),
    centerXUm: z.number().finite().optional(),
  }),
  z.object({ type: z.literal("delete_chip"), chipId: loadingChipIdSchema }),
  /* The three refusals the old builder spells out are these three schemas:
     `current는 0보다 커야 합니다`, `dose는 0보다 커야 합니다` and `scan step은
     자연수여야 합니다`. A value that fails one of them cannot reach the floor
     check or the database. Optional on the insert and required on the edit,
     which is the difference between a popup whose boxes the server may fill in
     and one that is showing the reader what the row holds. */
  z.object({
    type: z.literal("add_job"),
    batchId: batchIdSchema,
    currentNa: z.number().positive().max(1_000).optional(),
    doseUcCm2: z.number().positive().max(100_000).optional(),
    scanStep: z.number().int().positive().optional(),
    windowKey: seatLetterSchema.optional(),
    /* The markers ride with the insert because the popup that states them is the
       one press that makes the Job. `마커 설정을 Job 생성할 때 입력 팝업창에서도
       값을 설정할 수 있게 해줘.` Optional like the four above it and for the same
       grammar: the server fills in what nobody stated, which here means 0052's
       column defaults rather than a constant in this file. */
    markers: alignmentMarkersSchema.optional(),
  }),
  z.object({
    type: z.literal("edit_job"),
    jobId: jobIdSchema,
    currentNa: z.number().positive().max(1_000),
    doseUcCm2: z.number().positive().max(100_000),
    scanStep: z.number().int().positive(),
    windowKey: seatLetterSchema,
  }),
  /* The marker dialog's 확인. It sits beside the Job's own figures because that
     is where it belongs in the order a person works -- the Job exists, then its
     markers -- and apart from `edit_job` because the machine asks the two on two
     screens and because a marker is not a beam parameter. */
  z.object({
    type: z.literal("set_job_markers"),
    jobId: jobIdSchema,
    markers: alignmentMarkersSchema,
  }),
  z.object({ type: z.literal("delete_job"), jobId: jobIdSchema }),
  z.object({
    type: z.literal("reorder_jobs"),
    batchId: batchIdSchema,
    jobIds: z.array(jobIdSchema).max(500),
  }),
  z.object({
    type: z.literal("reorder_patterns"),
    batchId: batchIdSchema,
    patterns: z.array(patternRefSchema).max(500),
  }),
  /* The picker's 확인, which puts the drawing on a line of its own whether or not
     the list already holds it: one drawing on two lines is how its layers run at
     two doses. The server names the line, because it is what holds the list.
     `layers` is null for every layer the layout draws, which is the absence of a
     narrowing rather than a list naming them all: a stored list goes stale the
     moment the layout is re-uploaded with one more. An empty array means the
     same thing and is normalised to null in the handler, because a tick list
     whose boxes are all clear sends `[]`. `region` is null for the box those
     layers need, for the same reason. */
  z.object({
    type: z.literal("add_pattern"),
    batchId: batchIdSchema,
    pattern: patternSourceSchema,
    layers: pickedLayersSchema,
    region: patternRegionSchema.nullable().default(null),
  }),
  /* A row's pen: the same settings for a line the list already holds. */
  z.object({
    type: z.literal("set_pattern"),
    batchId: batchIdSchema,
    pattern: patternRefSchema,
    layers: pickedLayersSchema,
    region: patternRegionSchema.nullable().default(null),
  }),
  z.object({
    type: z.literal("remove_pattern"),
    batchId: batchIdSchema,
    pattern: patternRefSchema,
  }),
  z.object({
    type: z.literal("place_pattern"),
    jobId: jobIdSchema,
    pattern: patternRefSchema,
    // Where the pointer let go, or absent for the keyboard path, which has no
    // coordinate to offer until the parameters dialog.
    centerXUm: z.number().finite().optional(),
    centerYUm: z.number().finite().optional(),
    // A paste's copy of its source's chip marks. A drop names none.
    chipMarks: alignmentMarkersSchema.nullable().optional(),
  }),
  /* The placement popup's 확인: every box on it, so a refused set refuses the
     centre with it rather than landing half the press. */
  z.object({
    type: z.literal("edit_placement"),
    placementId: placementIdSchema,
    centerXUm: z.number().finite(),
    centerYUm: z.number().finite(),
    chipMarks: alignmentMarkersSchema.nullable(),
  }),
  /* The drawing's group drag. A delta rather than coordinates, for the reason
     `movePlacements` gives: it is what keeps the arrangement from being
     something the server has to take the page's word for. The cap is `layers`'
     own 200, which is far more placements than a window holds. */
  z.object({
    type: z.literal("move_placements"),
    placementIds: z.array(placementIdSchema).min(1).max(200),
    dxUm: z.number().finite(),
    dyUm: z.number().finite(),
  }),
  z.object({ type: z.literal("delete_placement"), placementId: placementIdSchema }),
  z.object({
    type: z.literal("scan_step_floor"),
    currentNa: z.number().positive().max(1_000),
    doseUcCm2: z.number().positive().max(100_000),
  }),
]);

export type EbeamJobCommand = z.infer<typeof ebeamJobCommandSchema>;

/**
 * What a command answers with.
 *
 * The whole loading, every time, so a page never reads after a write and the old
 * tool's four parallel GETs after every press are one answer here. A delete of
 * the loading itself has nothing left to describe and answers null.
 */
export interface EbeamJobResult {
  readonly loading: Loading | null;
  /** Only `scan_step_floor` fills this, and it is the figure the machine's refusal names. */
  readonly minScanStep?: number;
}

export function runEbeamJobCommand(caller: ActiveCaller, command: EbeamJobCommand): EbeamJobResult {
  switch (command.type) {
    case "create_loading":
      return { loading: createLoading(caller, command.slotId, command.flowStepId, command) };
    case "rename_loading":
      return { loading: renameLoading(caller, command.batchId, command.name) };
    case "set_cassette":
      return { loading: setCassette(caller, command.batchId, command.cassetteType) };
    case "delete_loading":
      deleteLoading(caller, command.batchId);
      return { loading: null };
    case "add_chip":
      return { loading: addChip(caller, command.batchId, command.windowKey, command) };
    case "edit_chip":
      return { loading: editChip(caller, command.chipId, command) };
    case "delete_chip":
      return { loading: deleteChip(caller, command.chipId) };
    case "reorder_chips":
      return { loading: reorderChips(caller, command.batchId, command.chipIds) };
    case "add_job":
      return { loading: addJob(caller, command.batchId, command) };
    case "edit_job":
      return { loading: editJob(caller, command.jobId, command) };
    case "set_job_markers":
      return { loading: setJobMarkers(caller, command.jobId, command.markers) };
    case "delete_job":
      return { loading: deleteJob(caller, command.jobId) };
    case "reorder_jobs":
      return { loading: reorderJobs(caller, command.batchId, command.jobIds) };
    case "reorder_patterns":
      return { loading: reorderPatterns(caller, command.batchId, command.patterns) };
    case "add_pattern":
      return {
        loading: addPattern(caller, command.batchId, command.pattern, settingsOf(command)),
      };
    case "set_pattern":
      return {
        loading: setPattern(caller, command.batchId, command.pattern, settingsOf(command)),
      };
    case "remove_pattern":
      return { loading: removePattern(caller, command.batchId, command.pattern) };
    case "place_pattern":
      return { loading: placePattern(caller, command.jobId, command.pattern, command) };
    case "edit_placement":
      return { loading: editPlacement(caller, command.placementId, command) };
    case "move_placements":
      return { loading: movePlacements(caller, command.placementIds, command) };
    case "delete_placement":
      return { loading: deletePlacement(caller, command.placementId) };
    case "scan_step_floor":
      return {
        loading: null,
        minScanStep: minScanStepFor(getDb(), command.currentNa, command.doseUcCm2),
      };
  }
}
