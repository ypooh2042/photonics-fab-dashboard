import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  assertChipLayoutUnpriced,
  assertChipUnseated,
  assertCommissionUnbooked,
  assertStepUnbooked,
} from "./booking-guards";
import { MAX_FLOW_STEPS } from "./booking-fix";
import { prepThicknessUm } from "./substrate-thickness";
import { readSubstrateThicknessUm } from "./substrate-thickness-read";
import {
  COMMISSION_BODY,
  COMMISSION_EXPOSURE,
  ebeamModeSchema,
  isCommissionable,
  type EbeamMode,
} from "./commissions";
import {
  assertMachineFits,
  assertMeasuringMachine,
  equipmentIdSchema,
  soleMachineFor,
  type EquipmentId,
} from "./equipment";
import { exposureKindOf } from "./exposure-alignment";
import { planFingerprint } from "./flow-file-fingerprint";
import { flowFileListsFor } from "./flow-file-lists";
import { checkFlowFile, type FlowFilePlan } from "./flow-file-read";
import { blocksOf, flatten, movedBlockTo, type FlowBlock } from "./flow-blocks";
import { matchesDeleteConfirmName } from "./confirm-phrase";
import { compareTags, settleTags } from "./chip-tags";
import { AccountError } from "./errors";
import type { UserId } from "./ids";
import type { LayoutLayer } from "./layout-analysis";
import { ownsLayout, layoutIdSchema, type LayoutId } from "./layouts";
import {
  recipeAnswersSchema,
  recommendedFlow,
  recommendedWrites,
  type RecipeAnswers,
} from "./recommended-flow";
import { SLOT_STEP_TYPES, type SlotStepType } from "./slot-step-types";
import { timetableShapeFor } from "./slot-timetables";
import {
  NO_SLOT,
  UNBOOKED,
  slotLabelKeyOf,
  type StepRunBy,
  type StepStanding,
} from "./step-commission";
import { booksAsStandaloneStep } from "./slot-coverage";
import type { FlowReader } from "./flow-shares";
import { REQUIREMENT_SET_NAMES, type RequirementSetName } from "./slot-requirements";
import type { SlotRunner } from "./slots";
import type { ActiveCaller } from "./session";
import { choiceSchema, listedIdOf, readStoredChoice, type Choice } from "./choice";
import { readStackedChoices, readStepMaterials, resolveOptions } from "./step-catalog";
import {
  removeStepFileBytes,
  stepFileOf,
  stepFilesOfChip,
  stepFilesOfCommission,
  type StepFile,
} from "./step-files";
import {
  MEASURED_STEP_PARAMS,
  STORED_MEASURED_PARAMS,
  keepsMeasurement,
  measuresResistThicknesses,
  offeredMeasurement,
  resistThicknessesIn,
  type MeasuredParams,
} from "./measured-fields";
import {
  PLANNED_STEP_PARAMS,
  STORED_STEP_PARAMS,
  catalogsOf,
  isProtectant,
  paramChoiceCatalogsOf,
  paramChoicesOf,
  stageChoicesOf,
  stepTypeSchema,
  storedStepMaterialsSchema,
  type CatalogOption,
  type CatalogOptionId,
  type MaterialChoice,
  type MaterialsOf,
  type PlannedParams,
  type StepMaterials,
  type StepType,
} from "./step-registry";

/**
 * The only module that issues SQL against chips and flow_steps.
 *
 * A chip is a piece of substrate a designer named. Its flow is the ordered list
 * of what has to happen to it, each step carrying the parameters that designer
 * intends. Which step types exist and what each one records is
 * step-registry.ts; this module owns the order and the storage.
 *
 * Nothing here reads or writes layout requirements, and nothing here requires a
 * layout. A chip somebody runs themselves may have no GDS at all, and what a
 * layout must satisfy is a property of the slot it is booked into.
 *
 * It also owns the commission, which is three of those steps as one body. The
 * ordered unit of a flow is therefore a block rather than a step, and
 * lib/beta/flow-blocks.ts is where that decomposition lives; every reorder
 * below goes through it, so no operation here has ordering arithmetic of its
 * own to get wrong and nothing can be interleaved between a body's members.
 */

declare const chipIdBrand: unique symbol;
export type ChipId = number & { readonly [chipIdBrand]: true };

declare const flowStepIdBrand: unique symbol;
export type FlowStepId = number & { readonly [flowStepIdBrand]: true };

declare const commissionIdBrand: unique symbol;
export type CommissionId = number & { readonly [commissionIdBrand]: true };

export interface Chip {
  readonly id: ChipId;
  readonly ownerUserId: UserId;
  readonly name: string;
  /** null for a chip its designer runs themselves, which is a normal chip and not a half-filled one. */
  readonly layoutId: LayoutId | null;
  /**
   * Whether this chip's electron-beam work is being asked of the facility,
   * which the designer answered when they created it.
   *
   * Stored and never derived. The surface used to read a chip as commissioned
   * work because it had a GDS attached, and that is a different question: a
   * pattern is a thing you own, not a thing you sent away. 0010 and
   * lib/beta/commissions.ts both say so at length, because this is the one
   * field on this table whose whole reason for existing is that its answer
   * cannot be inferred.
   */
  readonly ebeamMode: EbeamMode;
  /**
   * When the designer declared this flow finished, or null while they have not.
   *
   * NOT A SECOND READING OF THE SPINE, which is the one way this field could be
   * wrong. Every step carrying a stamp says the marks are all in; this says the
   * designer looked at that and closed the flow. 0039 holds why they are two
   * values, and setChipCompletion refuses to write this one over a flow whose
   * spine is short, so the two can only disagree in the direction where the
   * marks are in and the flow is still open.
   *
   * It locks nothing. A closed flow is edited exactly like an open one: 되돌리는
   * 기능도 만들어야 함 is what the owner asked for and a lock is not, and a
   * record somebody can take back is not a record worth freezing a page over.
   */
  readonly completedAt: string | null;
  /** The flow's tags, which are what research projects become, in the order the designer entered them. 0068. */
  readonly tags: readonly string[];
  readonly createdAt: string;
}

/**
 * The half of a step that depends on which kind of step it is, as a union
 * discriminated by stepType. A reader that narrows on stepType gets that type's
 * own parameters, so the spin-stage editor is unreachable from an etch and tsc
 * is what says so.
 *
 * actualParams is what the step measured once it ran, in measured-fields.ts's
 * own shape per step type rather than the plan's: an etch measures step heights
 * its plan has no box for. It is null until somebody records a measurement, and
 * setStep is the one statement that writes it.
 *
 * plannedMaterials is narrowed the same way, to the catalogs this step type
 * draws on, so a step naming a catalog it does not draw on is a compile error. There is no
 * actualMaterials for the same reason there is no actual side anywhere in this
 * unit: nothing makes an actual real yet, and 0008's comment says what the unit
 * that does will have to decide.
 */
export type FlowStepPlan = {
  readonly [T in StepType]: {
    readonly stepType: T;
    readonly plannedParams: PlannedParams<T>;
    readonly actualParams: MeasuredParams<T> | null;
    readonly plannedMaterials: MaterialsOf<T>;
  };
}[StepType];

export type FlowStep = FlowStepPlan & {
  readonly id: FlowStepId;
  readonly chipId: ChipId;
  /**
   * The commission this step is a member of, or null for a step that stands
   * alone.
   *
   * Null is the ordinary case. A chip prep and a clean are never members of
   * anything, and a resist coating or an etch a designer runs in their own lab
   * is a standalone step that no slot kind covers. Only the three types of
   * COMMISSION_BODY ever carry a value here.
   */
  readonly commissionId: CommissionId | null;
  /**
   * The machine the designer picked for this step, or null for none picked.
   * Only a step type with a group in EQUIPMENT_GROUPS ever holds one, and a
   * step is born holding its group's only machine where the registry says so.
   */
  readonly equipmentId: EquipmentId | null;
  /**
   * The measurement machine this step's 실측값 were read off, or null for none
   * named. One per step rather than one per value, and never copied by a
   * duplicate, for the reason actualParams is not.
   */
  readonly measuredEquipmentId: EquipmentId | null;
  /** 1-based and contiguous across the flow. Never an array index. */
  readonly position: number;
  /** The designer's own words about this step, which is what separates two etches in a flow that has three. */
  readonly note: string | null;
  /**
   * Whether the designer has marked this step done, which is 0016's stamp read
   * as the boolean every consumer of it wants.
   *
   * SERVED WITH THE FLOW AND NOT ONLY WITH THE LISTING. ChipProgressStep has
   * carried this since 0016 because the spine is drawn from the listing's own
   * query, and readChipFlow left it out, so the editor's copy of the flow could
   * not say where that flow had got to. With it here, a FlowStep satisfies
   * lib/beta/flow-progress.ts's ProgressStep, which is the one module that says
   * what a column of these means, and nothing has to read the table twice to
   * ask.
   *
   * The boolean and not the moment, for the reason ChipProgressStep gives: the
   * stamp's time is storage's business and no reader on this surface prints it.
   */
  readonly done: boolean;
  readonly createdAt: string;
};

/**
 * One commission, as the row rather than as the set of steps that point at it.
 *
 * No kind of exposure since 0060 took the exposure kind off it: whether an
 * exposure is aligned is the e-beam member's own answer, which
 * lib/beta/exposure-alignment.ts reads.
 */
export interface Commission {
  readonly id: CommissionId;
  /** When the row was made, which is what a delete is checked against; StepSeen says why. */
  readonly createdAt: string;
}

export interface ChipFlow {
  readonly chip: Chip;
  readonly steps: readonly FlowStep[];
  /** The bodies this flow holds, in id order. A step names one through its commissionId. */
  readonly commissions: readonly Commission[];
}

/**
 * One step as the listing's spine draws it.
 *
 * Five fields and not the whole stored step, because the spine says where a
 * flow stands and who is waiting on each step rather than what any step of it
 * holds: the position orders it, the type names it, done fills it, the
 * commission says whose work it is, and the id is what the mark is sent
 * against. The parameters are the editor's business.
 */
export interface ChipProgressStep {
  readonly id: FlowStepId;
  /** 1-based and contiguous across the flow, which is what lets the spine be drawn in order with no gaps. */
  readonly position: number;
  readonly stepType: StepType;
  /**
   * Whether the designer has marked this step done.
   *
   * Their own word, never inferred. Nothing on this surface knows what a lab
   * did, and a flow whose progress was derived from bookings or from stored
   * parameters would claim to: 각 사용자가 알아서 진행도 업데이트하면 됨.
   */
  readonly done: boolean;
  /**
   * Whose work this step is, and where its slot stands.
   *
   * NOT A SECOND READING OF done, which is the one way this field could be
   * wrong. A booked step is not a done step, which is the rule ChipSpine.tsx
   * was built on and is unchanged: this says the lab owes the designer a day
   * and the mark still says only what the designer typed.
   */
  readonly standing: StepStanding;
}

/**
 * A chip as the listing shows it.
 *
 * The steps are the spine, which is also where the listing's step count comes
 * from. It used to be a COUNT(*) subquery beside the row, and a count is what
 * the spine already is the long form of; two reads of one fact is one of them
 * able to disagree with the other.
 */
export interface ChipSummary extends Chip {
  /** The uploaded layout this chip was drawn from, or null for a chip its designer runs with no GDS. */
  readonly layout: { readonly name: string; readonly deleted: boolean } | null;
  readonly steps: readonly ChipProgressStep[];
  /**
   * When the flow was last modified: 0070's `chips.updated_at`, which
   * runFlowCommand stamps on every command but a delete, so a parameter edited
   * in place moves it as much as a new step or a tick does. 수정 날짜순 on the
   * list sorts by it, and lib/beta/recent-flow.ts picks the workbench's
   * 가장 최근에 작업한 공정 by it.
   */
  readonly updatedAt: string;
  /** Whether a read-only link to this flow opens now. flow-shares.ts owns the link. */
  readonly shared: boolean;
}

export { MAX_FLOW_STEPS };

export const chipIdSchema: z.ZodType<ChipId> = z
  .number()
  .int()
  .positive()
  .transform((value) => value as ChipId);

export const flowStepIdSchema: z.ZodType<FlowStepId> = z
  .number()
  .int()
  .positive()
  .transform((value) => value as FlowStepId);

/**
 * The `[id]` route segment for a step, exported so no route file casts a URL
 * segment to a branded id by hand. catalogOptionIdParamSchema is the same thing
 * for a catalog entry and says the same.
 *
 * The coercion is the whole of what separates it from flowStepIdSchema, and it
 * is why this exists. Every other write on this surface sends a step id inside
 * a JSON body, where it arrives as a number; a path segment is always a string,
 * so the schema above refused it and the upload route answered 400 with nothing
 * wrong at the call site. Measured by driving the page, not by a test: tsc sees
 * a ZodType either way.
 */
export const flowStepIdParamSchema: z.ZodType<{ id: FlowStepId }> = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .transform((value) => value as FlowStepId),
});

export const commissionIdSchema: z.ZodType<CommissionId> = z
  .number()
  .int()
  .positive()
  .transform((value) => value as CommissionId);

interface ChipRow {
  id: number;
  owner_user_id: number;
  name: string;
  layout_id: number | null;
  ebeam_mode: string;
  /** 0046's column: the JSON of one Choice, or NULL for a chip created before anybody was asked. */
  substrate: string | null;
  completed_at: string | null;
  /** 0068's rows for this chip as a JSON array, in entry order. */
  tags: string;
  created_at: string;
}

interface CommissionRow {
  id: number;
  chip_id: number;
  created_at: string;
}

interface StepRow {
  id: number;
  chip_id: number;
  commission_id: number | null;
  position: number;
  step_type: string;
  planned_params: string;
  actual_params: string | null;
  planned_materials: string;
  equipment_id: number | null;
  measured_equipment_id: number | null;
  note: string | null;
  completed_at: string | null;
  created_at: string;
}

/** One chip's tags as a JSON array in entry order, for a SELECT whose chip is `c`. */
const TAGS_OF_C = `
  (SELECT json_group_array(tag) FROM (SELECT tag FROM chip_tags WHERE chip_id = c.id ORDER BY id))`;

const SELECT_CHIPS = `
  SELECT id, owner_user_id, name, layout_id, ebeam_mode, substrate, completed_at, ${TAGS_OF_C} AS tags, created_at
    FROM chips c`;

/**
 * The layout is joined here rather than read per row, so naming it on the
 * listing costs no extra query at all.
 *
 * NOT FILTERED ON deleted_at, deliberately. deleteLayout soft-deletes and never
 * clears chips.layout_id, so a chip can name a tombstoned layout; filtering
 * would make that row read exactly like a chip that never had one, which is a
 * lie about a different thing. The owner clause is there so a layout_id that
 * ever pointed somewhere else cannot put another account's filename on this
 * row, and it buys that at the cost of the paragraph above: such a row would
 * read as a chip that never had a layout. Unreachable, because createChip
 * refuses a layout this caller does not own and flows.test.ts holds it, so the
 * clause is a second lock on a door rather than a case this listing draws.
 */
const SELECT_CHIP_SUMMARIES = `
  SELECT c.id, c.owner_user_id, c.name, c.layout_id, c.ebeam_mode, c.completed_at, ${TAGS_OF_C} AS tags, c.created_at,
         l.original_filename AS layout_name, l.deleted_at AS layout_deleted_at, c.updated_at,
         EXISTS (SELECT 1 FROM flow_shares s WHERE s.chip_id = c.id AND s.expires_at > datetime('now')) AS shared
    FROM chips c
    LEFT JOIN layouts l ON l.id = c.layout_id AND l.owner_user_id = c.owner_user_id`;

const SELECT_COMMISSIONS = `
  SELECT id, chip_id, created_at
    FROM commissions`;

const SELECT_STEPS = `
  SELECT id, chip_id, commission_id, position, step_type, planned_params, actual_params,
         planned_materials, equipment_id, measured_equipment_id, note, completed_at, created_at
    FROM flow_steps`;

type SummaryRow = ChipRow & {
  layout_name: string | null;
  layout_deleted_at: string | null;
  updated_at: string;
  shared: number;
};

function summaryFrom(row: SummaryRow, steps: readonly ChipProgressStep[]): ChipSummary {
  return {
    ...chipFrom(row),
    layout:
      row.layout_name === null
        ? null
        : { name: row.layout_name, deleted: row.layout_deleted_at !== null },
    steps,
    updatedAt: row.updated_at,
    shared: row.shared === 1,
  };
}

function commissionFrom(row: CommissionRow): Commission {
  return { id: row.id as CommissionId, createdAt: row.created_at };
}

/**
 * The mode is parsed rather than cast, for the reason stepFrom gives about the
 * step type: 0010 deliberately put no CHECK on the column, so the union in
 * commissions.ts is the only authority and a value no registry knows has to
 * fail at this boundary rather than reach a page as a typed value.
 */
function chipFrom(row: ChipRow): Chip {
  return {
    id: row.id as ChipId,
    ownerUserId: row.owner_user_id as UserId,
    name: row.name,
    layoutId: row.layout_id === null ? null : (row.layout_id as LayoutId),
    ebeamMode: ebeamModeSchema.parse(row.ebeam_mode),
    completedAt: row.completed_at,
    tags: JSON.parse(row.tags) as string[],
    createdAt: row.created_at,
  };
}

/**
 * A stored row read back as a typed step.
 *
 * The plan goes through STORED_STEP_PARAMS and the measurement through
 * STORED_MEASURED_PARAMS, both of which enforce shape and no bounds, for the
 * reason the first record names: a row on disk is history,
 * and narrowing a bound later must not turn it into a page that throws for
 * every reader. The materials column goes through its own stored schema for the
 * same reason. The step type is parsed rather than cast, because the column
 * carries no CHECK and 0007 says why.
 *
 * The cast is the one place that has just established the pairing. Indexing the
 * record by a step-type value answers the union of every type's parameters, and
 * the mapped union above is narrower: it says these parameters belong to this
 * step type. Nothing in the type system can carry that across a dynamic index,
 * so it is asserted here, once, immediately after the parse that makes it true.
 */
function stepFrom(row: StepRow): FlowStep {
  const stepType = stepTypeSchema.parse(row.step_type);
  const schema = STORED_STEP_PARAMS[stepType];
  const plan = {
    stepType,
    plannedParams: schema.parse(JSON.parse(row.planned_params)),
    actualParams:
      row.actual_params === null
        ? null
        : STORED_MEASURED_PARAMS[stepType].parse(JSON.parse(row.actual_params)),
    plannedMaterials: storedStepMaterialsSchema.parse(JSON.parse(row.planned_materials)),
  } as FlowStepPlan;

  return {
    ...plan,
    id: row.id as FlowStepId,
    chipId: row.chip_id as ChipId,
    commissionId: row.commission_id === null ? null : (row.commission_id as CommissionId),
    equipmentId: row.equipment_id === null ? null : (row.equipment_id as EquipmentId),
    measuredEquipmentId:
      row.measured_equipment_id === null ? null : (row.measured_equipment_id as EquipmentId),
    position: row.position,
    note: row.note,
    done: row.completed_at !== null,
    createdAt: row.created_at,
  };
}

/**
 * The slot half of a progress row, which exists only where a booking joined.
 *
 * THE DAY IS A COLUMN AND THE SPINE READS IT, which is three fields fewer than
 * this interface carried. A slot's day used to live in `starts_at` for an e-beam
 * row and in `on_date` for the others, so this file had to fetch both plus the
 * length, rebuild a `SlotSchedule` out of them and hand that to
 * `labDateOfSchedule` to get the one value the spine actually wanted. Unit 148
 * made `on_date` the day of every slot, so the column the spine wants is the
 * column it selects.
 */
interface SpineSlotRow {
  slot_id: number | null;
  slot_step_type: string | null;
  placed_by_timetable: string | null;
  /** NOT NULL on the slots table since 0043, and null here only where no slot joined. */
  slot_on_date: string | null;
  /**
   * When the operator withdrew the window, or null while it stands. D247.
   *
   * NULLABLE FOR TWO DIFFERENT REASONS AND THE SPINE ONLY CARES ABOUT ONE. No
   * slot joined, and a slot that is open, both arrive as null here, and the
   * three fields above already separate those two cases: `slot_id` is null in
   * the first and not in the second. So `standingOf` asks this column only
   * once it has a slot, and a null then means open.
   */
  slot_closed_at: string | null;
}

/** For the slot the booking names, which is the small union and not the flow's own. */
const slotStepTypeSchema = z.enum(SLOT_STEP_TYPES);

/**
 * Who runs this step and where its slot stands, read off the member's own
 * commission and whichever booking reached it.
 *
 * THE TWO AXES COME FROM TWO DIFFERENT COLUMNS, which is why they are two
 * fields. `commission_id` says whose work it is. The booking that reached this
 * row, by either of 0010's two subjects, says whether the lab has given it a
 * day. A CVD step on a self-run chip answers `designer` to the first and may
 * answer anything to the second.
 *
 * WHICH STEPS MAY SAY `슬롯 미지정` IS THE TWO INTAKES AND NOT ONE REGISTRY
 * LOOKUP, because the warning has to be a thing the designer can act on. An
 * `intake: "commission"` window covers a body, so all three members of a
 * commission are waiting on one window and a resist coating inside one is owed
 * a day even though no window names resist coating. An `intake: "step"` window
 * covers a standalone step whose own flow type it runs, which is what
 * `booksAsStandaloneStep` answers. A self-run chip's loose exposure is neither:
 * the e-beam window will not take it by itself and there is no body to
 * commission it into, so the row says nothing about slots rather than warning
 * about a booking that cannot be made. slot-coverage.ts is where the flow
 * registry and the slot registry are reconciled, and it is read here rather
 * than the two unions being assumed to coincide because their names do.
 *
 * THE DATE IS THE SLOT'S OWN COLUMN, which it could not be until unit 148. An
 * e-beam slot stored a UTC instant, so a late session was stored on the previous
 * day in the lab's own terms and this function had to convert rather than read.
 * `그냥 날짜만 하자` left one column holding the day of every slot.
 */
function standingOf(
  row: SpineSlotRow & { commission_id: number | null },
  stepType: StepType,
): StepStanding {
  const runBy: StepRunBy = row.commission_id === null ? "designer" : "lab";
  const covered = row.commission_id !== null || booksAsStandaloneStep(stepType);
  if (row.slot_id === null || row.slot_step_type === null || row.slot_on_date === null) {
    return { runBy, slot: covered ? UNBOOKED : NO_SLOT };
  }
  // Parsed rather than cast, for the reason slotFrom gives: a value no registry
  // knows fails here instead of indexing a record to undefined at render time.
  const slotStepType: SlotStepType = slotStepTypeSchema.parse(row.slot_step_type);
  const placedBy =
    row.placed_by_timetable === null ? null : timetableShapeFor(row.placed_by_timetable);
  if (row.placed_by_timetable !== null && placedBy === null) {
    throw new AccountError("internal", { slotId: row.slot_id, placedBy: row.placed_by_timetable });
  }
  const held = {
    labDate: row.slot_on_date,
    slotLabelKey: slotLabelKeyOf(slotStepType, placedBy === null ? null : placedBy.key),
  };
  // D247. The booking stands either way, because 0006 made closing a tombstone
  // and 0009 keeps the row; what moves is whether the lab is still behind the
  // day. The two readings carry the same window for that reason: the designer
  // asks about the date they were given, so the date is in both sentences.
  return {
    runBy,
    slot: row.slot_closed_at === null ? { at: "booked", ...held } : { at: "withdrawn", ...held },
  };
}

/**
 * Every step of every chip this person owns, grouped by chip and in order.
 *
 * One query for the whole page rather than one per chip. The spine is on every
 * row of the listing rather than behind a click, so a designer with a year of
 * chips would otherwise pay a query per row to see where any of them stands.
 *
 * THE THREE LEFT JOINS CANNOT FAN A ROW OUT, and the argument is per join
 * rather than per path. 0010 gave `bookings` two nullable subject columns under
 * `CHECK ((flow_step_id IS NULL) <> (commission_id IS NULL))`, so one row names
 * a standalone step or a commission and never both. Each column is UNIQUE, so
 * each of the two joins below matches **at most one** booking: `cb` at most the
 * one naming this step's commission, `sb` at most the one naming this step
 * itself. At most one times at most one is at most one, and `slots.id` is the
 * primary key, so the third join adds nothing either. The bound holds even for
 * a step both bookings reached, which is why it does not rest on the write path
 * forbidding that.
 *
 * THE WRITE PATH DOES FORBID IT TODAY, and this is a record of that rather than
 * a reliance on it. A step-subject booking is refused into an `intake:
 * "commission"` window, and into the other two it is refused unless the step's
 * own flow type is the one the window runs, so only a `cvd` or a `dicing` step
 * can carry a `flow_step_id` booking. `COMMISSION_BODY` is a resist coating, an
 * exposure and an etch, so no commission member is one of those. The schema
 * permits the overlap and nothing writes it.
 *
 * COALESCE PICKS THE COMMISSION'S BOOKING FIRST, for the day the overlap exists.
 * 0010's own sentence is that the booking is about the body, so a member step's
 * day is the body's day and its own would be the lesser fact.
 *
 * A standalone step's NULL `commission_id` matches nothing at all because SQL
 * never equates two NULLs. That is the whole of why `cb` is silent on a self-run
 * step with no clause saying so.
 *
 * `closed_at` IS SELECTED AND IS NOT IN THE JOIN, WHICH IS D247 AND IS THE ONE
 * SENTENCE TO READ BEFORE TOUCHING THE THIRD JOIN. The obvious fix for a spine
 * that promised a withdrawn day was `AND sl.closed_at IS NULL` on the join, and
 * it is wrong twice. It would drop the window, so the step would read `슬롯
 * 미지정`, which is the other gap's phrase and is a second false sentence: the
 * booking is there, the minutes are still reserved, and the designer has nothing
 * to go and book. And it would throw away the date, which is how they say which
 * window they are asking about. So the column comes down beside the day and
 * `standingOf` names the third state off it.
 */
function progressByChip(db: Database.Database, caller: ActiveCaller): Map<number, ChipProgressStep[]> {
  const rows = db
    .prepare(
      `SELECT s.chip_id, s.id, s.position, s.step_type, s.completed_at, s.commission_id,
              sl.id AS slot_id, sl.step_type AS slot_step_type, sl.placed_by_timetable,
              sl.on_date AS slot_on_date, sl.closed_at AS slot_closed_at
         FROM flow_steps s JOIN chips c ON c.id = s.chip_id
         LEFT JOIN bookings cb ON cb.commission_id = s.commission_id
         LEFT JOIN bookings sb ON sb.flow_step_id = s.id
         LEFT JOIN slots sl ON sl.id = COALESCE(cb.slot_id, sb.slot_id)
        WHERE c.owner_user_id = ?
        ORDER BY s.chip_id, s.position`,
    )
    .all(caller.userId) as (SpineSlotRow & {
    chip_id: number;
    id: number;
    position: number;
    step_type: string;
    completed_at: string | null;
    commission_id: number | null;
  })[];

  const byChip = new Map<number, ChipProgressStep[]>();
  for (const row of rows) {
    const spine = byChip.get(row.chip_id) ?? [];
    // Parsed rather than cast, for the reason stepFrom gives: the column
    // carries no CHECK and the registry is the only authority.
    const stepType = stepTypeSchema.parse(row.step_type);
    spine.push({
      id: row.id as FlowStepId,
      position: row.position,
      stepType,
      done: row.completed_at !== null,
      standing: standingOf(row, stepType),
    });
    byChip.set(row.chip_id, spine);
  }
  return byChip;
}

/** The designer's own chips, newest first, each with the spine the listing draws. */
export function listChips(caller: ActiveCaller): ChipSummary[] {
  const db = getDb();
  const rows = db
    .prepare(`${SELECT_CHIP_SUMMARIES} WHERE c.owner_user_id = ? ORDER BY c.created_at DESC, c.id DESC`)
    .all(caller.userId) as SummaryRow[];
  const spines = progressByChip(db, caller);
  return rows.map((row) => summaryFrom(row, spines.get(row.id) ?? []));
}

/**
 * A chip as a layout's card names it, which is the name a designer reads and the
 * id that reaches the flow.
 *
 * Deliberately not a ChipSummary. The card answers one question, 이 레이아웃을
 * 쓰는 공정이 뭐뭐지, and a summary would bring the spine, the commission counts
 * and the joined layout name down beside every one of them for a line of text.
 */
export interface LayoutUser {
  readonly id: ChipId;
  readonly name: string;
}

/**
 * The caller's chips grouped by the layout each was drawn from.
 *
 * 레이아웃 클릭하면 내 공정 중에 해당 레이아웃을 사용하고 있는 공정 리스트를
 * 밑으로 펼쳐서 이름을 보여주고, 이름을 클릭하면 그 공정으로 넘어갈 수 있도록.
 *
 * IT COMES DOWN WITH THE PAGE, which is the decision this function is the shape
 * of. The alternative is a fetch on the press, and on this surface that would
 * have to be a route, because every read here is a server component's own call
 * and there is no GET behind any of them. Two things rule it out before the
 * route does. The card shows the count while it is shut, so a designer can see
 * that nothing uses a layout without opening anything, and the count is the
 * length of this list: fetching names on a press would read one fact twice and
 * let the two disagree, which is the argument ChipSummary already makes about
 * its own step count. And the cost it would buy back is small. A designer with
 * a year of chips carries a few hundred rows of an integer and a name, which is
 * less payload than one of the preview images this page already renders three
 * of.
 *
 * Chips with no layout are dropped in the WHERE rather than mapped and
 * discarded, so a designer who runs most of their work without a GDS pays
 * nothing for this.
 *
 * NOT FILTERED ON the layout's deleted_at, for the reason SELECT_CHIP_SUMMARIES
 * gives at length: a chip may name a tombstoned layout. Nothing is needed here,
 * because the caller keys this map by the layouts it is already showing and a
 * tombstoned one is not among them.
 */
export function chipsByLayout(caller: ActiveCaller): ReadonlyMap<LayoutId, readonly LayoutUser[]> {
  const rows = getDb()
    .prepare(
      `SELECT id, name, layout_id FROM chips
        WHERE owner_user_id = ? AND layout_id IS NOT NULL
        ORDER BY created_at DESC, id DESC`,
    )
    .all(caller.userId) as { id: number; name: string; layout_id: number }[];

  const byLayout = new Map<LayoutId, LayoutUser[]>();
  for (const row of rows) {
    const key = row.layout_id as LayoutId;
    const users = byLayout.get(key);
    const user: LayoutUser = { id: row.id as ChipId, name: row.name };
    if (users) users.push(user);
    else byLayout.set(key, [user]);
  }
  return byLayout;
}

/**
 * Not found and not yours answer identically, so this cannot be used to learn
 * that somebody else's chip exists. A flow is one person's statement of what
 * they intend to do to their own piece of substrate. A link the owner made is
 * `readChipFlowAsReader`'s to open and never this one's.
 */
function readOwnChipRow(db: Database.Database, caller: ActiveCaller, id: ChipId): ChipRow {
  const row = db.prepare(`${SELECT_CHIPS} WHERE id = ? AND owner_user_id = ?`).get(id, caller.userId) as
    | ChipRow
    | undefined;
  if (!row) throw new AccountError("not_found");
  return row;
}

/**
 * The same guard where the caller wants nothing off the row, which is every
 * operation that reached its chip through a step id.
 *
 * It exists so that the check reads as a check. The bare call it replaces had
 * a return value that went nowhere, which is a read to anybody skimming and an
 * assertion only to somebody who follows it.
 */
function assertOwnChip(db: Database.Database, caller: ActiveCaller, id: ChipId): void {
  readOwnChipRow(db, caller, id);
}

/** Which flow a page is showing, for a command to be held to: StepSeen's case, one table up. */
export interface ChipSeen {
  readonly chipId: ChipId;
  readonly createdAt: string;
}

/**
 * assertOwnChip for a page that may have been open since before its flow was
 * deleted and its number given to another. That flow is gone, so the answer is
 * the one a missing flow gets and not StepSeen's stale_state: there is nothing
 * for the page to refresh to. Inside the caller's transaction, or the number
 * could change hands after it was asked about.
 */
export function assertChipSeen(db: Database.Database, caller: ActiveCaller, seen: ChipSeen): void {
  if (readOwnChipRow(db, caller, seen.chipId).created_at !== seen.createdAt) throw new AccountError("not_found");
}

/**
 * The flow under a chip row somebody has already been allowed to read.
 */
function flowUnder(db: Database.Database, row: ChipRow): ChipFlow {
  const chip = chipFrom(row);
  const rows = db
    .prepare(`${SELECT_STEPS} WHERE chip_id = ? ORDER BY position`)
    .all(chip.id) as StepRow[];
  const bodies = db
    .prepare(`${SELECT_COMMISSIONS} WHERE chip_id = ? ORDER BY id`)
    .all(chip.id) as CommissionRow[];
  return { chip, steps: rows.map(stepFrom), commissions: bodies.map(commissionFrom) };
}

/** Every step of every chip this person owns, by chip and in order, for the listing's eye. A chip with no steps has no entry. */
export function ownFlowSteps(caller: ActiveCaller): ReadonlyMap<ChipId, readonly FlowStep[]> {
  const rows = getDb()
    .prepare(
      `${SELECT_STEPS} WHERE chip_id IN (SELECT id FROM chips WHERE owner_user_id = ?) ORDER BY chip_id, position`,
    )
    .all(caller.userId) as StepRow[];
  const byChip = new Map<ChipId, FlowStep[]>();
  for (const step of rows.map(stepFrom)) {
    byChip.set(step.chipId, [...(byChip.get(step.chipId) ?? []), step]);
  }
  return byChip;
}

/** What a chip's bookings decide about its steps, for `stepAsShown`. */
export interface ChipSlots {
  readonly ebeamMode: EbeamMode;
  /** The slot each booked body is in, oldest booking first. */
  readonly commissions: ReadonlyMap<CommissionId, { readonly slot: { readonly requirementSet: RequirementSetName | null } }>;
  /** The current of the slot each booked step is in. A step in a window that runs no beam has no entry. */
  readonly beamCurrents: ReadonlyMap<FlowStepId, number>;
}

/**
 * The slots these chips are booked into, by chip. A chip with no steps has no
 * entry, and has nothing a slot could decide.
 *
 * A member of a commission is reached through its body's booking, by
 * `progressByChip`'s own joins and for its reasons, so every member of a booked
 * body has a current; `paramsAsRun` is what knows only the exposure uses it. One
 * statement for the whole list, because the listing asks about every chip the
 * designer has. It asks no permission: every caller has already been allowed to
 * read the flows, or the steps of them, that it names.
 *
 * A closed slot still answers, because the booking in it stands.
 */
export function chipSlotsOf(chipIds: readonly ChipId[]): ReadonlyMap<ChipId, ChipSlots> {
  const rows = getDb()
    .prepare(
      `SELECT s.id, s.chip_id, s.commission_id, c.ebeam_mode,
              cb.id AS body_booking_id, sl.beam_current_na, sl.requirement_set
         FROM flow_steps s
         JOIN chips c ON c.id = s.chip_id
         LEFT JOIN bookings cb ON cb.commission_id = s.commission_id
         LEFT JOIN bookings sb ON sb.flow_step_id = s.id
         LEFT JOIN slots sl ON sl.id = COALESCE(cb.slot_id, sb.slot_id)
        WHERE s.chip_id IN (SELECT value FROM json_each(?))
        ORDER BY s.chip_id, cb.id, s.position`,
    )
    .all(JSON.stringify(chipIds)) as ChipSlotRow[];
  const byChip = new Map<ChipId, ChipSlotRow[]>();
  for (const row of rows) {
    byChip.set(row.chip_id as ChipId, [...(byChip.get(row.chip_id as ChipId) ?? []), row]);
  }
  return new Map(
    [...byChip].map(([chipId, steps]) => [
      chipId,
      {
        ebeamMode: ebeamModeSchema.parse(steps[0].ebeam_mode),
        commissions: new Map(
          steps.flatMap((row) =>
            row.body_booking_id === null
              ? []
              : [[row.commission_id as CommissionId, { slot: { requirementSet: requirementSetSchema.parse(row.requirement_set) } }] as const],
          ),
        ),
        beamCurrents: new Map(
          steps.flatMap((row) =>
            row.beam_current_na === null ? [] : [[row.id as FlowStepId, row.beam_current_na] as const],
          ),
        ),
      },
    ]),
  );
}

const requirementSetSchema = z.enum(REQUIREMENT_SET_NAMES).nullable();

interface ChipSlotRow {
  readonly id: number;
  readonly chip_id: number;
  readonly commission_id: number | null;
  readonly ebeam_mode: string;
  readonly body_booking_id: number | null;
  readonly beam_current_na: number | null;
  readonly requirement_set: string | null;
}

/** One chip with its flow in order, which is the editor's whole read. */
export function readChipFlow(caller: ActiveCaller, id: ChipId): ChipFlow {
  const db = getDb();
  return flowUnder(db, readOwnChipRow(db, caller, id));
}

/**
 * `공정 관리자들은 ... 클릭하면 의뢰된 공정 플로우 전체를 보고 레이아웃도 다운로드
 * 받을 수 있음(플로우 수정은 불가).` 전체, so the whole flow and not the three
 * members of the commission: an exposure is run on whatever the steps before it
 * left on the chip, and a manager who cannot see those is preparing a run
 * blind.
 */
export function readChipFlowAsRunner(runner: SlotRunner, id: ChipId): ChipFlow {
  const db = getDb();
  const row = db.prepare(`${SELECT_CHIPS} WHERE id = ?`).get(id) as ChipRow | undefined;
  if (!row) throw new AccountError("not_found", { chipId: id, slotId: runner.slotId });
  return flowUnder(db, row);
}

/**
 * One chip with its flow, for somebody the owner sent a link to, and what the
 * chip was started on. The proof names the chip, so a page cannot ask for
 * another. flow-shares.ts makes it.
 */
export function readChipFlowAsReader(reader: FlowReader): {
  readonly flow: ChipFlow;
  readonly substrate: MaterialChoice | null;
} {
  const db = getDb();
  const row = db.prepare(`${SELECT_CHIPS} WHERE id = ?`).get(reader.chipId) as ChipRow | undefined;
  if (!row) throw new AccountError("not_found", { chipId: reader.chipId });
  return { flow: flowUnder(db, row), substrate: storedSubstrate(row.substrate) };
}

/**
 * Every option named anywhere in this flow, resolved to the row it names.
 *
 * resolveOptions filters on nothing, deliberately, and this is the caller it was
 * built for. A step that named a chemistry the lab stopped offering last year
 * must still say what it was run with, which is 0005's retire-never-delete rule
 * seen from the reader's end and the same rule that keeps a retired account's
 * name on the work it did.
 *
 * An id that resolves to no row is simply absent from the map rather than an
 * error. A JSON value carries no foreign key, so that state is representable,
 * and a whole chip page that throws is a worse answer than one slot that says
 * the name could not be found.
 *
 * A set, because one resist is named by its coating step and again by every
 * exposure and etch after it, so the statement stays small on a long flow.
 */
export function namedMaterials(steps: readonly FlowStep[]): ReadonlyMap<CatalogOptionId, CatalogOption> {
  const ids = new Set<CatalogOptionId>();
  for (const step of steps) {
    for (const id of materialIdsOf(step.plannedMaterials)) ids.add(id);
    // A stage's materials, and an etch's target film, which are the parameters
    // that hold an option id. Read through the registry rather than by naming a
    // key, so a later process type with stages needs nothing added here. A
    // deposition's layers had a walk of their own until their metals became
    // stages, and this one covers them.
    for (const answer of paramChoicesOf(step.stepType, step.plannedParams)) {
      const id = listedIdOf(answer.value as MaterialChoice | undefined);
      if (id !== undefined) ids.add(id);
    }
  }
  return resolveOptions([...ids]);
}

/** Only the boxes answered with something the lab published. A typed name resolves to no row, and asking for one would be asking the wrong question. */
function materialIdsOf(materials: StepMaterials): readonly CatalogOptionId[] {
  return Object.values(materials).flatMap((choice) => {
    const id = listedIdOf(choice);
    return id === undefined ? [] : [id];
  });
}

/** The least of a stored row the block machinery needs, which is its identity, its type and its body. */
interface StepMember {
  readonly id: FlowStepId;
  readonly stepType: StepType;
  readonly commissionId: number | null;
}

function currentMembers(db: Database.Database, chipId: ChipId): StepMember[] {
  return (
    db
      .prepare("SELECT id, step_type, commission_id FROM flow_steps WHERE chip_id = ? ORDER BY position")
      .all(chipId) as { id: number; step_type: string; commission_id: number | null }[]
  ).map((row) => ({
    id: row.id as FlowStepId,
    stepType: stepTypeSchema.parse(row.step_type),
    commissionId: row.commission_id,
  }));
}

function currentBlocks(db: Database.Database, chipId: ChipId): readonly FlowBlock<StepMember>[] {
  return blocksOf(currentMembers(db, chipId));
}

/**
 * The one mechanism that writes positions, and the reason every ordering below
 * goes through it: it reads the chip's rows itself and always writes 1..N, so
 * contiguity is a property of the mechanism rather than of each caller
 * remembering.
 *
 * IT REORDERS BLOCKS AND NOT STEPS, which is what makes a commission atomic
 * against this machinery. The reorder function cannot name a single member of a
 * body, so no reorder can interleave another step between the three, and
 * blocksOf normalises each body back into COMMISSION_BODY order on the way
 * through. Both properties therefore hold for every operation below, including
 * the ones that hand in the identity function, rather than for the ones that
 * remembered.
 *
 * Two phases, because SQLite's UNIQUE (chip_id, position) is immediate and not
 * deferrable. A single sweep collides with a row it has not reached yet, so the
 * whole chip is first parked above its own occupied range and then placed. The
 * parking offset is the chip's current highest position, which is at least the
 * row count because positions are distinct and start at 1, so every parked
 * value sits above every final value and above every value still unparked. No
 * ordering of the rows inside either statement can produce a collision.
 *
 * Both phases and the caller's own insert or delete run in one transaction, so
 * nothing outside it ever sees a parked position.
 */
function placeInOrder(
  db: Database.Database,
  chipId: ChipId,
  reorder: (blocks: readonly FlowBlock<StepMember>[]) => readonly FlowBlock<StepMember>[],
): void {
  const order = flatten(reorder(currentBlocks(db, chipId)));
  if (order.length === 0) return;

  const parkBy = (
    db.prepare("SELECT MAX(position) AS top FROM flow_steps WHERE chip_id = ?").get(chipId) as {
      top: number | null;
    }
  ).top;
  if (parkBy === null) return;

  db.prepare("UPDATE flow_steps SET position = position + ? WHERE chip_id = ?").run(parkBy, chipId);
  const place = db.prepare("UPDATE flow_steps SET position = ? WHERE id = ? AND chip_id = ?");
  order.forEach((member, index) => place.run(index + 1, member.id, chipId));
}

/**
 * The reorder that puts the block holding one step at a 1-based block position.
 *
 * A BLOCK POSITION AND NOT A STEP POSITION. The two are the same number on
 * every flow with no commission, which is every flow that existed before this
 * unit, and they diverge the moment a body of three takes one place in the
 * list. The refusals are AccountErrors rather than the RangeError
 * flow-blocks.ts raises, because a position out of range is a thing a client
 * can ask for and a designer has to read.
 */
function placeBlockOf(
  stepId: FlowStepId,
  toPosition: number,
): (blocks: readonly FlowBlock<StepMember>[]) => readonly FlowBlock<StepMember>[] {
  return (blocks) => {
    const from = blocks.findIndex((block) => block.members.some((member) => member.id === stepId));
    if (from === -1) throw new AccountError("not_found");
    if (!Number.isInteger(toPosition) || toPosition < 1 || toPosition > blocks.length) {
      throw new AccountError("invalid_input", { toPosition, blocks: blocks.length });
    }
    return movedBlockTo(blocks, from, toPosition);
  };
}

/**
 * One step by id, with no ownership filter of its own, deliberately.
 *
 * Ownership is a property of the chip and a step inherits it, so
 * readOwnChipRow is the single gate and every operation below passes the chip
 * this returns through it before using anything else from the row. Asking here
 * as well would be two statements of one rule, and the cost is not only the
 * duplication: with both in place, dropping either one leaves the other
 * answering not_found, so no test can tell that a check went missing.
 */
function readStepRow(db: Database.Database, id: FlowStepId): StepRow {
  const row = db.prepare(`${SELECT_STEPS} WHERE id = ?`).get(id) as StepRow | undefined;
  if (!row) throw new AccountError("not_found");
  return row;
}

/** One step and the chip it belongs to, which is what a caller outside this module needs before it can reason about the step at all. */
export interface OwnedStep {
  readonly chip: Chip;
  readonly step: FlowStep;
}

/**
 * One step this person owns, with its chip.
 *
 * Here rather than in the module that asks, because this file is the only one
 * that issues SQL against chips and flow_steps. lib/beta/bookings.ts is the
 * caller: a booking is about one step, and whether somebody may book it is a
 * property of the chip, so both have to come back from one read.
 *
 * Goes through readOwnChipRow like every operation below it, so a step on
 * somebody else's chip and a step that never existed answer not_found
 * identically.
 */
export function readOwnStep(caller: ActiveCaller, stepId: FlowStepId): OwnedStep {
  const db = getDb();
  const row = readStepRow(db, stepId);
  return { chip: chipFrom(readOwnChipRow(db, caller, row.chip_id as ChipId)), step: stepFrom(row) };
}

/**
 * One step as something that can be put somewhere, with the two facts about it a
 * person picks it by: whose chip it is on and which drawing it writes.
 *
 * Here because both arms of that question join chips and flow_steps and this is
 * the file that issues that SQL. lib/beta/ebeam-jobs.ts reads the own arm below;
 * lib/beta/bookings.ts answers the commissioned one with the same shape, so the
 * builder's pattern list is one list and not two.
 */
export interface PlaceableStep {
  readonly stepId: FlowStepId;
  readonly chipId: ChipId;
  readonly chipName: string;
  /**
   * Where the step sits in its chip's own flow.
   *
   * THE ONE FACT THAT TELLS TWO EXPOSURES OF ONE CHIP APART. Chip name and
   * layout are properties of the chip, so a chip exposed twice offers two
   * candidates reading the same words, and a reader picking one of them is
   * choosing blind. It is the same number the flow editor's own rail prints
   * beside every step, so it is a figure the reader has already seen rather than
   * an id this surface invented.
   */
  readonly position: number;
  readonly layoutId: LayoutId | null;
  readonly layoutName: string | null;
  /**
   * Every layer the chip's layout draws, which is what the Job builder's pattern
   * picker offers a reader to choose an exposure layer out of. Named for the
   * layout and not bare, because the builder's own pattern row carries the
   * narrowing beside it and two fields called `layers` on one object is one
   * reader's mistake away from a pattern claiming to draw what it exposes. Empty for a chip
   * naming no layout, and empty is the honest answer there rather than a reason
   * to refuse the pattern: a chip with no drawing is still a rectangle somebody
   * shoots at.
   *
   * OFF THE JOIN THAT IS ALREADY HERE. `SELECT_PLACEABLE` has joined layouts
   * since it was written, so this is one more column on one query rather than a
   * second read. lib/beta/layouts.ts states it is the only file that issues SQL
   * against that table; this is a column of a join it does not own, which is the
   * same arrangement `layout_name` beside it has always had.
   *
   * IT IS ALSO WHERE A PATTERN'S SIZE COMES FROM. lib/beta/pattern-frame.ts reads
   * the box a Job builder pick needs off these layers' own bboxes rather than off
   * the layout's whole bbox, which spans the template's field blocks and markers.
   */
  readonly layoutLayers: readonly LayoutLayer[];
  /**
   * The layout's per-layer polygon document, as the id of the file holding it,
   * which is what lets a surface draw the real patterns rather than their boxes.
   *
   * THE SECOND COLUMN OFF THE SAME JOIN, and the one that turns the layers above
   * it from a figure into a drawing. `layoutLayers` is which layers there are and
   * where; this is the shapes. The Job builder's pattern preview draws every
   * placed pattern from it at its own coordinate, and the pattern picker's figure
   * reveals one layout's groups out of it as a reader ticks them.
   *
   * NULL IS AN ORDINARY STATE AND NOT A DEFECT, which is why every reader of this
   * falls back rather than refusing. 0041 added the document beside the flat
   * preview, so a layout stored before it has none; so does one whose analysis
   * crossed the analyzer's vertex ceiling, and one with no drawn geometry.
   * `layerExtentSvg` draws the boxes for all three. A fourth case, a document
   * over a byte limit on this side, stopped existing on 2026-12-16 when that
   * limit was removed; lib/beta/layouts.ts's `PatternDocument` says why.
   */
  readonly patternSvgFileId: number | null;
}

type PlaceableRow = {
  id: number;
  chip_id: number;
  chip_name: string;
  position: number;
  layout_id: number | null;
  layout_name: string | null;
  layout_layers_json: string | null;
  layout_pattern_svg_file_id: number | null;
};

function placeableFrom(row: PlaceableRow): PlaceableStep {
  return {
    stepId: row.id as FlowStepId,
    chipId: row.chip_id as ChipId,
    chipName: row.chip_name,
    position: row.position,
    layoutId: row.layout_id === null ? null : (row.layout_id as LayoutId),
    layoutName: row.layout_name,
    layoutLayers: placeableLayers(row.layout_layers_json),
    patternSvgFileId: row.layout_pattern_svg_file_id,
  };
}

/**
 * The layout's measured layers, parsed rather than cast, which is the rule
 * layouts.ts states for this exact column: a stored row is external data like
 * any other, and one a reader's analyzer never wrote should fail here rather
 * than reach a dialog as a typed value.
 *
 * An unreadable document answers the empty list, not a throw. This runs on every
 * pattern of every loading read, and one layout whose JSON somebody hand-edited
 * would otherwise take the whole screen down; the picker then offers no layer
 * for that pattern, which is what a chip with no layout already shows.
 */
function placeableLayers(stored: string | null): readonly LayoutLayer[] {
  if (stored === null) return [];
  try {
    const parsed = placeableLayersSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

const placeableLayersSchema = z.array(
  z.object({
    layer: z.number().int(),
    datatype: z.number().int(),
    area_um2: z.number(),
    bbox: z.object({ xmin: z.number(), ymin: z.number(), xmax: z.number(), ymax: z.number() }),
  }),
);

/** The select both arms share, so the two lists cannot disagree about what a step's facts are. */
export const SELECT_PLACEABLE = `
  SELECT s.id, s.chip_id, s.position, c.name AS chip_name,
         l.id AS layout_id, l.original_filename AS layout_name,
         l.layers_json AS layout_layers_json,
         l.pattern_svg_file_id AS layout_pattern_svg_file_id
    FROM flow_steps s
    JOIN chips c ON c.id = s.chip_id
    LEFT JOIN layouts l ON l.id = c.layout_id AND l.deleted_at IS NULL`;

/** The one row builder, exported beside the select for the same reason. */
export function placeableStepFrom(row: unknown): PlaceableStep {
  return placeableFrom(row as PlaceableRow);
}

/**
 * Every step of one type on this person's own chips, oldest chip first.
 *
 * THE OWN-PROCESS ARM OF THE JOB BUILDER'S PATTERN LIST. `이게 본인이 직접
 * 공정하는 경우엔 의뢰 슬롯에 따로 넣지 않잖아?` -- somebody running their own
 * exposure has no booking anywhere, so a list built from bookings would show
 * them nothing and the builder would be useless for the person who uses it most.
 *
 * `owner_user_id = ?` is readOwnChipRow's predicate and not a second rule: every
 * row this answers would pass that gate, and the gate is still what each
 * individual placement goes through, so a list that drifted could only ever
 * offer less than it should rather than more.
 */
export function listOwnPlaceableSteps(
  caller: ActiveCaller,
  stepType: StepType,
): readonly PlaceableStep[] {
  const rows = getDb()
    .prepare(`${SELECT_PLACEABLE} WHERE s.step_type = ? AND c.owner_user_id = ? ORDER BY s.chip_id, s.position`)
    .all(stepType, caller.userId) as PlaceableRow[];
  return rows.map(placeableFrom);
}

/** What one step's exposure is planned to be, and the size its chip was cut to where the flow says. */
export interface ExposurePlan {
  readonly step: PlaceableStep;
  readonly plannedParams: FlowStep["plannedParams"];
  readonly chipSizeMm: { readonly widthMm: number; readonly heightMm: number } | null;
  readonly substrateThicknessUm: number | null;
}

/**
 * The exposure plan behind each step of a pattern list.
 *
 * NO GATE OF ITS OWN, and that is what its argument is for: a `PlaceableStep`
 * only comes out of the two lists above, so whoever holds one was already
 * allowed to place that step.
 *
 * The size is the nearest chip prep before the step, read the way the etch
 * measurement reads it, and null unless both sides are numbers.
 */
export function exposurePlansOf(steps: readonly PlaceableStep[]): readonly ExposurePlan[] {
  const db = getDb();
  const prepBefore = db.prepare(
    `${SELECT_STEPS} WHERE chip_id = ? AND step_type = 'chip_prep' AND position < ?
      ORDER BY position DESC LIMIT 1`,
  );
  return steps.map((step) => {
    const prep = prepBefore.get(step.chipId, step.position) as StepRow | undefined;
    const cut: Readonly<Record<string, unknown>> = prep === undefined ? {} : stepFrom(prep).plannedParams;
    const { chipWidthMm, chipHeightMm } = cut;
    return {
      step,
      plannedParams: stepFrom(readStepRow(db, step.stepId)).plannedParams,
      chipSizeMm:
        typeof chipWidthMm === "number" && typeof chipHeightMm === "number"
          ? { widthMm: chipWidthMm, heightMm: chipHeightMm }
          : null,
      substrateThicknessUm: readSubstrateThicknessUm(db, step.chipId, step.position),
    };
  });
}

/** One commission this person owns, with its chip and its members in body order. */
export interface OwnedCommission {
  readonly chip: Chip;
  readonly commissionId: CommissionId;
  readonly members: readonly FlowStep[];
}

/**
 * One commission this person owns, read the way readOwnStep reads a step: the
 * ownership gate is the chip, so a commission on somebody else's chip and a
 * commission that never existed both answer not_found.
 *
 * Here rather than in the module that asks, because this file is the only one
 * that issues SQL against chips, commissions and flow_steps. The booking
 * boundary is the caller: a commission's booking is about the body, so the body
 * and the chip have to come back from one read.
 *
 * The members come back through blocksOf rather than by position, so the body
 * is in COMMISSION_BODY order whatever the rows say. The exposure member is
 * what prices the booking, and finding it by type in a list whose order is a
 * property of the read is better than trusting a position.
 */
export function readOwnCommission(caller: ActiveCaller, commissionId: CommissionId): OwnedCommission {
  const db = getDb();
  const row = db.prepare("SELECT chip_id FROM commissions WHERE id = ?").get(commissionId) as
    | { chip_id: number }
    | undefined;
  if (!row) throw new AccountError("not_found");

  const chip = chipFrom(readOwnChipRow(db, caller, row.chip_id as ChipId));
  const members = (
    db.prepare(`${SELECT_STEPS} WHERE commission_id = ? ORDER BY position`).all(commissionId) as StepRow[]
  ).map(stepFrom);

  return {
    chip,
    commissionId,
    members: flatten(blocksOf(members)),
  };
}

export interface NewChip {
  readonly name: string;
  readonly layoutId: LayoutId | null;
  /** Asked explicitly, with no default anywhere. 0010 says why this cannot be inferred from the layout or from anything else. */
  readonly ebeamMode: EbeamMode;
  /**
   * What the chip is made of. 0046 says why it is a fact about the chip rather
   * than a parameter of its prep step.
   *
   * NULLABLE HERE AND REQUIRED ON THE COMMAND, which is the same split 0046's
   * own comment draws and is not a softening of the rule. `flowCommandSchema`'s
   * `create_chip` arm takes `substrate: choiceSchema`, so the one route a
   * designer creates a chip through cannot carry an absence. What reaches this
   * interface with null is `duplicateChip`, copying a chip created before the
   * question existed, and the alternative there is inventing a substrate for
   * somebody's old chip to satisfy a type.
   */
  readonly substrate: MaterialChoice | null;
  /** Empty on a new chip; a duplicate carries its source's, as stored. */
  readonly tags: readonly string[];
}

/**
 * Starts a chip with an empty flow. Empty rather than seeded: what a sensible
 * flow looks like for a given platform is a recommendation, and a
 * recommendation nobody asked for is not a starting point.
 *
 * THE SUBSTRATE IS WRITTEN HERE AND NO STEP IS, WHICH IS NOT A CONTRADICTION OF
 * THE PARAGRAPH ABOVE. The flow is still empty. A substrate is not a
 * recommendation about how to process this chip: it is what the piece of
 * material already is, which 0046 holds at length and which is why the question
 * can be asked before a flow exists to answer it in. `chipSubstrate` then seeds
 * the copy into whichever `chip_prep` step is eventually born, by `addStep` or
 * by `generateFlow`.
 *
 * A named layout has to be one this person owns. Somebody else's layout and a
 * layout that does not exist are refused the same way, which is the answer
 * layouts.ts already gives for a layout nobody may read.
 */
export function createChip(caller: ActiveCaller, chip: NewChip): Chip {
  if (chip.layoutId !== null && !ownsLayout(caller, chip.layoutId)) throw new AccountError("not_found");

  const db = getDb();
  const id = Number(
    db
      .prepare(
        `INSERT INTO chips (owner_user_id, name, layout_id, ebeam_mode, substrate)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        caller.userId,
        chip.name,
        chip.layoutId,
        chip.ebeamMode,
        chip.substrate === null ? null : JSON.stringify(chip.substrate),
      ).lastInsertRowid,
  );
  insertTags(db, id as ChipId, chip.tags);
  return chipFrom(readOwnChipRow(db, caller, id as ChipId));
}

/**
 * Changes the chip's answer about its electron-beam work.
 *
 * REACHABLE, AND ONLY WHILE THE CHIP HOLDS NO COMMISSION. The permission comes
 * from what the answer actually governs, which is less than it first appears:
 * it decides whether a commission may exist here, and nothing else. A
 * standalone resist coating, exposure or etch is legal on either kind of chip,
 * so flipping the answer makes no existing step illegal and needs no conversion
 * of anything. The one state it could create is a commission on a chip that
 * says it runs its own e-beam, and that is what this refuses.
 *
 * So both directions get the same one-line predicate, and the path that matters
 * works: a designer does the chip prep and the clean they always do in their
 * own lab, realises the exposure is going to the facility, and says so. Under a
 * stricter rule that asked for an empty flow, that designer would have had to
 * start the chip again.
 *
 * Going the other way costs them one deliberate act. Deleting the commission is
 * one control, and it is the thing they are actually asking for when they say
 * the facility is no longer doing this.
 */
export function setEbeamMode(caller: ActiveCaller, chipId: ChipId, mode: EbeamMode): Chip {
  const db = getDb();
  const row = readOwnChipRow(db, caller, chipId);

  if (row.ebeam_mode !== mode) {
    const held = commissionCount(db, chipId);
    if (held > 0) throw new AccountError("chip_mode_locked", { commissions: held });
  }
  db.prepare("UPDATE chips SET ebeam_mode = ? WHERE id = ?").run(mode, chipId);
  return chipFrom(readOwnChipRow(db, caller, chipId));
}

function commissionCount(db: Database.Database, chipId: ChipId): number {
  return (
    db.prepare("SELECT COUNT(*) AS held FROM commissions WHERE chip_id = ?").get(chipId) as { held: number }
  ).held;
}

/**
 * Changes which uploaded layout a chip is drawn from, or unlinks it.
 *
 * `플로우 편집기 안에서 연결된 레이아웃을 바꿀 수 있어야 하고.` Until this the
 * link could only be made at creation, so a designer who uploaded the real GDS
 * after starting the chip had no way to attach it.
 *
 * THIS IS THE ONE CHIP-LEVEL FIELD A BOOKING CAN REFUSE, which is why it looks
 * nothing like renameChip beside it. A layout is not a label on the chip: it is
 * the geometry a slot's requirement set is checked against and the pattern area
 * an exposure's minutes were priced from. assertChipLayoutUnpriced carries that
 * rule and says which bookings consumed it, and the refusal names the slot so
 * the designer knows which commitment to cancel.
 *
 * A NO-OP IS NOT REFUSED, deliberately. Re-sending the layout the chip already
 * names changes nothing, so a booked chip answers it rather than 409ing on a
 * command that would have written the value already there. That makes the
 * command idempotent in the ordinary sense: sending it twice is sending it
 * once, which is what lets the browser retry one without reasoning about what
 * the first attempt did.
 *
 * The same ownership read createChip makes, for the same reason: a layout id
 * this caller does not own answers not_found rather than putting somebody
 * else's GDS on their chip.
 */
export function setChipLayout(
  caller: ActiveCaller,
  chipId: ChipId,
  layoutId: LayoutId | null,
): Chip {
  const db = getDb();
  const row = readOwnChipRow(db, caller, chipId);
  if (row.layout_id === layoutId) return chipFrom(row);
  if (layoutId !== null && !ownsLayout(caller, layoutId)) throw new AccountError("not_found");
  assertChipLayoutUnpriced(db, chipId);
  db.prepare("UPDATE chips SET layout_id = ? WHERE id = ?").run(layoutId, chipId);
  return chipFrom(readOwnChipRow(db, caller, chipId));
}

/**
 * Changes what the designer calls their own chip.
 *
 * No commission check, unlike setEbeamMode. The name governs nothing: it is the
 * handle the designer finds the chip by, and renaming one makes no existing
 * step illegal and commits the designer to nobody.
 */
export function renameChip(caller: ActiveCaller, chipId: ChipId, name: string): Chip {
  const db = getDb();
  assertOwnChip(db, caller, chipId);
  db.prepare("UPDATE chips SET name = ? WHERE id = ?").run(name, chipId);
  return chipFrom(readOwnChipRow(db, caller, chipId));
}

function insertTags(db: Database.Database, chipId: ChipId, tags: readonly string[]): void {
  const insert = db.prepare("INSERT INTO chip_tags (chip_id, tag) VALUES (?, ?)");
  for (const tag of tags) insert.run(chipId, tag);
}

/**
 * Replaces the flow's whole tag list, like renameChip: a tag governs nothing.
 * The same list sent twice stores the same rows.
 *
 * The other flows' tags are this owner's alone, so one designer's spelling is
 * never pressed onto another's. This flow's own tags are left out of them, so the
 * only flow carrying a tag can still correct its case.
 */
export function setChipTags(caller: ActiveCaller, chipId: ChipId, typed: readonly string[]): Chip {
  const db = getDb();
  assertOwnChip(db, caller, chipId);
  const others = (
    db
      .prepare(
        `SELECT DISTINCT t.tag FROM chip_tags t JOIN chips c ON c.id = t.chip_id
          WHERE c.owner_user_id = ? AND c.id <> ?`,
      )
      .all(caller.userId, chipId) as { tag: string }[]
  ).map((row) => row.tag);
  const verdict = settleTags(typed, others);
  if (!verdict.ok) throw new AccountError("invalid_input");
  db.transaction(() => {
    db.prepare("DELETE FROM chip_tags WHERE chip_id = ?").run(chipId);
    insertTags(db, chipId, verdict.tags);
  })();
  return chipFrom(readOwnChipRow(db, caller, chipId));
}

/** The tags this designer's flows carry, each once, in Korean collation order. */
export function listChipTags(caller: ActiveCaller): readonly string[] {
  return (
    getDb()
      .prepare(
        "SELECT DISTINCT t.tag FROM chip_tags t JOIN chips c ON c.id = t.chip_id WHERE c.owner_user_id = ?",
      )
      .all(caller.userId) as { tag: string }[]
  )
    .map((row) => row.tag)
    .sort(compareTags);
}

/**
 * Deletes a chip and everything stored under it, which is the operation that
 * replaced 0007's archive.
 *
 * 칩 보관 기능 말고 삭제 기능을 추가해줘. 삭제시 모든 기록 다 삭제. One
 * statement does all of it: 0007 gave flow_steps ON DELETE CASCADE for exactly
 * this path and said so, 0010 gave commissions the same, and both booking
 * references cascade off those. So the steps, the commission bodies and any
 * reservation they hold go with the row, and foreign_keys is ON in lib/db.ts,
 * which is what makes that a fact rather than an intention.
 *
 * TWO SIDE EFFECTS WORTH NAMING, and the first is the chip's answer to the
 * storage allowance a layout's delete gives back. A chip's own row holds no
 * bytes and its layout_id is a reference to a file the layouts unit owns, which
 * 0007 made ON DELETE SET NULL in the other direction, so no layout is touched.
 * What a chip can hold is a dicing request sheet per dicing step, and those go:
 * 0020 cascades the rows off the steps and this function unlinks the bytes,
 * which is what keeps the 3 GiB figure on /account a bound rather than
 * something upload-then-delete empties. The second is an operator's minutes. A
 * booked step or body cascades away, and
 * lib/beta/bookings.ts rations a slot by summing the bookings that name it, so
 * the window reopens the moment this returns. deleteStep refuses a booked step
 * for precisely that reason, and the difference is deliberate: deleting one
 * step of a flow you are keeping is not a thing to do silently, and deleting
 * the whole flow behind the two presses the page asks for is already the
 * designer saying the work is off.
 *
 * Throws confirmation_name_mismatch unless confirmName is this chip's stored
 * name.
 * A designer who renamed the chip in another tab therefore gets the refusal
 * rather than a delete aimed at a row they last saw under a different name.
 * lib/beta/confirm-phrase.ts says why the check cannot live in the browser.
 *
 * It answers with the row as it last stood. The result is what a command
 * touched, and for this one command that is a chip which no longer exists:
 * nothing may read it back, and the alternative of a nullable chip on every
 * other command's result is a null the other twelve commands can never be.
 */
export function deleteChip(caller: ActiveCaller, id: ChipId, confirmName: string): Chip {
  const db = getDb();
  const row = readOwnChipRow(db, caller, id);
  if (!matchesDeleteConfirmName([row.name], confirmName)) {
    throw new AccountError("confirmation_name_mismatch");
  }
  const doomed = stepFilesOfChip(db, id);
  db.prepare("DELETE FROM chips WHERE id = ? AND owner_user_id = ?").run(id, caller.userId);
  unlinkRequestDocuments(doomed.values());
  return chipFrom(row);
}

/**
 * Unlinks the request sheets a delete has just dropped.
 *
 * THE DOOMED SET IS READ BEFORE THE DELETE AND UNLINKED AFTER IT, which is the
 * one thing all three callers have to get right and is why it is named here
 * rather than written out three times. Before, because the stored name is
 * `s<stepId>-<digest>.pdf` in one flat root and 0020's CASCADE takes the only
 * record of it with the step. After, because usage on /account is derived
 * from the rows, so they have to be the truth: a failure here leaves files
 * nobody owns, which a sweep can clear, where the opposite order would leave a
 * row pointing at a file that is already gone and a broken download on every
 * reader's page. lib/beta/account-removal.ts argues the same order from the
 * retirement end and this is the same shape.
 *
 * WHY A CASCADE CANNOT DO IT. SQLite's foreign keys reach rows and not the
 * filesystem, so deleteChip, deleteStep and deleteCommission are the whole of
 * the mechanism and no trigger would catch a fourth. flows.test.ts drives all
 * three and asserts the root is empty, which is the part that does catch one.
 */
function unlinkRequestDocuments(doomed: Iterable<StepFile>): void {
  for (const file of doomed) removeStepFileBytes(file);
}

/**
 * Moves a flow's frontier, which is to say marks it done through one position
 * and not done after it.
 *
 * The only writer of 0016's column, and the designer is the only caller: 각
 * 사용자가 알아서 진행도 업데이트하면 됨.
 *
 * A PREFIX AND NOT ONE STEP, because a flow is linear: 척추형 그래프는 liear한
 * 진행을 전제로 하기 때문에, 뒤에 단계를 클릭하면 아래 단계들은 자동으로
 * 채워져야 함. A chip cannot have its metal lifted off before the resist went
 * on, so one position says everything a column of marks could, and the one
 * statement below is what makes the stored column agree with that. The marks a
 * step-at-a-time writer could leave in a gap are normalised by the first press
 * that covers them; lib/beta/flow-progress.ts is what reads such a row until
 * then.
 *
 * CONVERGES RATHER THAN REFUSING A SECOND PRESS, unlike closeSlot, whose stamp
 * is the moment an operator withdrew a window and a fact somebody has to
 * account for. This stamp is the designer's own bookkeeping on their own flow,
 * the control is one segment of a spine on a listing, and a double press is a
 * double press. The command states the end state rather than a change, and
 * COALESCE is what makes a step that was already done keep its moment, so the
 * operation ends in the same state whatever it started in.
 *
 * NOT REFUSED WHILE A STEP IS BOOKED, unlike every write in this module that
 * touches a step's parameters. A booking froze an operator's minutes off those
 * numbers and this writes none of them: a booked step is a step that will be
 * run, so it is exactly a step whose designer will want to tick it off.
 */
export function setFlowProgress(caller: ActiveCaller, chipId: ChipId, doneThrough: number): ChipFlow {
  const db = getDb();
  const apply = db.transaction(() => {
    assertOwnChip(db, caller, chipId);
    const total = stepCount(db, chipId);
    if (doneThrough > total) throw new AccountError("invalid_input", { doneThrough, steps: total });
    db.prepare(
      `UPDATE flow_steps
          SET completed_at = CASE WHEN position <= ? THEN COALESCE(completed_at, datetime('now')) ELSE NULL END
        WHERE chip_id = ?`,
    ).run(doneThrough, chipId);
    // Unit 137. A frontier short of the end takes the chip's own closing stamp
    // with it, in the same transaction, so `the chip is closed` can never be
    // read beside `7/11 완료`. setChipCompletion refuses to write that stamp
    // over a short spine, and this is the other half of the same statement:
    // without it the refusal would hold only going forwards and a designer who
    // closed a flow and then rewound one step would have left the pair
    // disagreeing. It is a consequence of what they pressed rather than a
    // surprise, because the press says those steps are not done after all, and
    // 0039 is why the two values exist separately at all.
    if (doneThrough < total) {
      db.prepare("UPDATE chips SET completed_at = NULL WHERE id = ?").run(chipId);
    }
  });
  apply.immediate();

  return readChipFlow(caller, chipId);
}

/**
 * Closes a flow, or takes the closing back.
 *
 * `척추를 끝까지 채우면 공정 최종 완료 처리를 할 것인지를 묻는 팝업 띄우기.
 * 여기서 완료를 누르면 최종 완료 처리됨. 다만 다시 되돌리는 기능도 만들어야 함.`
 *
 * THE END STATE AND NOT A TOGGLE, which is setFlowProgress's own rule and holds
 * here for the same reason: a second press of 완료 on a closed flow is the same
 * operation, where a flip would depend on what the last press did. COALESCE is
 * what makes a flow that was already closed keep the moment it was closed at,
 * so a double press ends in the state one press ends in.
 *
 * ONE COMMAND FOR BOTH DIRECTIONS, because 되돌리기 is this value's other
 * answer and not a second verb. A `reopen_chip` beside a `complete_chip` would
 * be two places that write one column and two schemas to keep agreeing about
 * which chip may be named.
 *
 * THE STAMP NEVER OUTLIVES THE SPINE THAT EARNED IT, and three statements hold
 * that between them rather than one. This one refuses to write it over a short
 * spine, setFlowProgress clears it when the frontier retreats, and appendStep
 * clears it when an unmarked step joins the flow. Those are the only three ways
 * a flow can stop having a mark on every step, so `closed` and `7/11 완료` are
 * unreadable together and the pair needs no sweep to stay true.
 *
 * CLOSING IS REFUSED ON A FLOW WHOSE SPINE IS SHORT, and reopening never is.
 * 척추를 끝까지 채우면 is the condition the owner put on the question, so a
 * stamp written over an unfinished flow would be this column claiming something
 * the marks under it contradict. The browser only offers the press on a full
 * spine, and that is exactly why the check is here as well: a client-side rule
 * is the one kind that an out-of-date page can be made to break. An empty flow
 * is refused by the same clause and deliberately, because a chip with no steps
 * has nothing to have finished.
 *
 * NOTHING IS LOCKED AND NOTHING IS HIDDEN. The chip stays in the listing in the
 * same place with the same controls, and every step of it stays editable. The
 * owner asked for a completion and for a way back from it, and asked for
 * neither of those two things.
 *
 * THE CLOSING ALSO FILLS STEPS IN, and never needs to. A finished flow is what
 * each machine's 사용 이력 is read from (equipment-usage.ts), so the popup asks
 * one last time for the 실측값 nobody typed and the 장비 nobody picked, and
 * leaving any empty still closes. The fills land in this transaction, so a
 * refused one takes the stamp with it and the press is one command either way.
 */
export function setChipCompletion(
  caller: ActiveCaller,
  chipId: ChipId,
  completed: boolean,
  fills: readonly StepFill[] = [],
): Chip {
  const db = getDb();
  const apply = db.transaction(() => {
    assertOwnChip(db, caller, chipId);
    if (completed && !spineIsFull(db, chipId)) throw new AccountError("flow_not_finished");
    if (!completed && fills.length > 0) {
      throw new AccountError("invalid_input", { field: "fills" });
    }
    for (const fill of fills) fillStep(db, chipId, fill);
    db.prepare(
      completed
        ? "UPDATE chips SET completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?"
        : "UPDATE chips SET completed_at = NULL WHERE id = ?",
    ).run(chipId);
    return chipFrom(readOwnChipRow(db, caller, chipId));
  });

  return apply.immediate();
}

/** What the closing popup filled in on one step, each part absent where nothing was. */
export interface StepFill {
  readonly stepId: FlowStepId;
  readonly equipmentId?: EquipmentId;
  /** The step's whole measurement, what it already held included. */
  readonly actualParams?: Readonly<Record<string, unknown>>;
  readonly measuredEquipmentId?: EquipmentId;
}

/**
 * FILLS AN EMPTY PLACE AND NEVER OVERWRITES ONE. The popup shows only what was
 * empty when its page was drawn, so a machine or a figure recorded since is a
 * thing its reader never saw, and the whole press is refused rather than that
 * being written over.
 */
function fillStep(db: Database.Database, chipId: ChipId, fill: StepFill): void {
  const row = db.prepare(`${SELECT_STEPS} WHERE id = ? AND chip_id = ?`).get(fill.stepId, chipId) as
    | StepRow
    | undefined;
  if (row === undefined) throw new AccountError("invalid_input", { field: "fills", stepId: fill.stepId });
  const step = stepFrom(row);
  if (fill.equipmentId !== undefined) assertMachineFits(db, step.stepType, fill.equipmentId);
  if (fill.measuredEquipmentId !== undefined) assertMeasuringMachine(db, fill.measuredEquipmentId);
  const actual =
    fill.actualParams === undefined
      ? undefined
      : settledMeasurement(step.stepType, step.plannedParams, fill.actualParams);
  const overwrites =
    (fill.equipmentId !== undefined && step.equipmentId !== null) ||
    (fill.measuredEquipmentId !== undefined && step.measuredEquipmentId !== null) ||
    (actual !== undefined && !keepsMeasurement(step.stepType, step.plannedParams, step.actualParams, actual));
  if (overwrites) throw new AccountError("invalid_input", { field: "fills", stepId: fill.stepId });
  db.prepare(
    `UPDATE flow_steps
        SET equipment_id = COALESCE(equipment_id, ?),
            measured_equipment_id = COALESCE(measured_equipment_id, ?),
            actual_params = CASE WHEN ? THEN ? ELSE actual_params END
      WHERE id = ?`,
  ).run(
    fill.equipmentId ?? null,
    fill.measuredEquipmentId ?? null,
    actual === undefined ? 0 : 1,
    actual === undefined || Object.keys(actual).length === 0 ? null : JSON.stringify(actual),
    fill.stepId,
  );
}

/**
 * A measurement held to MEASURED_STEP_PARAMS and to the plan it was read off: a
 * coat's point no stage of `planned` matches is one the pane would drop on its
 * next save, so it is refused rather than stored.
 */
function settledMeasurement(
  stepType: StepType,
  planned: Readonly<Record<string, unknown>>,
  raw: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const actual = MEASURED_STEP_PARAMS[stepType].safeParse(raw);
  if (!actual.success) {
    throw new AccountError("invalid_input", { stepType, issues: actual.error.issues.length });
  }
  if (measuresResistThicknesses(stepType)) {
    const sent = resistThicknessesIn(actual.data);
    const kept = resistThicknessesIn(offeredMeasurement(stepType, planned, actual.data));
    if (kept.length !== sent.length) {
      throw new AccountError("invalid_input", { stepType, issues: sent.length - kept.length });
    }
  }
  return actual.data;
}

/**
 * Whether every step of this flow carries a mark, which is 척추를 끝까지 채웠다.
 *
 * ASKED AS "NO STEP IS UNMARKED" rather than as a frontier, which is what makes
 * it immune to the gap flow-progress.ts warns about. A row the step-at-a-time
 * writer left with step 5 stamped and step 3 not has a prefix of 2 and a stamp
 * count of 3, and those two readings disagree; neither can disagree with this
 * one, because a flow with no NULL in the column has no gap to have.
 *
 * A flow with no steps is not full. There is nothing in it to have finished.
 */
function spineIsFull(db: Database.Database, chipId: ChipId): boolean {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS steps, COUNT(*) - COUNT(completed_at) AS unmarked
         FROM flow_steps WHERE chip_id = ?`,
    )
    .get(chipId) as { steps: number; unmarked: number };
  return row.steps > 0 && row.unmarked === 0;
}

/** Typed, so a rename of the step type is a compile error rather than a SELECT that quietly matches nothing. */
const COATING_STEP: StepType = "resist_coating";

/** The one step type that draws the substrate catalog, which `chipSubstrate` seeds and nothing else does. */
const PREP_STEP: StepType = "chip_prep";

/**
 * The resist a newly added step that names one starts with: whatever the
 * nearest preceding coating step spins, or nothing.
 *
 * A DEFAULT AND NOT A RULE, which is the part worth explaining because the next
 * reader will look for the check that refuses a mismatch and not find one. The
 * registry names `resist` twice, at the coating step and again at every step
 * that exposes one, because the dose that works is a property of the resist
 * being exposed. So a flow can coat one resist and expose another, and that
 * disagreement is a fact about the flow rather than an error: refusing it means
 * validating one step against another, which is a rules engine, and the slot
 * unit declined one for its requirement set for the same reason. The designer
 * may change this to anything the catalog offers, and nothing re-applies it
 * afterwards.
 *
 * Keyed on the registry rather than on a list of step type names, so this
 * covers the etch as well as the two lithographies without naming any of them.
 * Each of the three names the resist it works on or through, which is the whole
 * reason the catalog is named more than once. The etch joined them when the
 * owner asked it to record its mask's thickness, and it is the one of the three
 * that does not expose.
 *
 * The nearest preceding coating step and no further back. A coating whose
 * stages name no resist yet leaves nothing to inherit, rather than reaching past
 * it to an earlier coat whose resist is not the one this exposure is exposing.
 *
 * READ OUT OF THAT COAT'S STAGES AND NOT ITS MATERIALS MAP, which is what the
 * coating step becoming a sequence of coats did to this. 1개 도포 단계에는 1개
 * 레지스트 or 기타 보호제만이 대응됨, so a coat names one per stage and the
 * materials map names none.
 *
 * THE TOPMOST RESIST FILM IS THE ONE INHERITED, AND A PROTECTANT IS STEPPED
 * OVER. The last stage is the film the exposure is written into, and an
 * conductive top coat spun over the resist is the ordinary reason the last stage
 * is not it: 실제 패턴이 현상되지 않으므로, nothing is exposed or developed in one,
 * so inheriting it would start the exposure step naming a material it is not
 * exposing. An entry nobody has classified is inherited, which resistClassOf
 * says why, and so is a name the designer typed, because nothing published it
 * for anyone to have classified.
 */
function inheritedResist(
  db: Database.Database,
  caller: ActiveCaller,
  chipId: ChipId,
  stepType: StepType,
  stepId: FlowStepId,
): MaterialChoice | null {
  if (stepType === COATING_STEP || !catalogsOf(stepType).includes("resist")) return null;

  // The whole column rather than json_extract on the one path, because what has
  // to be read is a list of objects: extracting one hands back its JSON text,
  // which no schema downstream would read as a choice. stageChoicesOf is the one
  // walk that knows where a stage keeps its material, and the stored reader the
  // one thing that knows every shape an answer has carried.
  const row = db
    .prepare(
      `SELECT planned_params
         FROM flow_steps
        WHERE chip_id = ?
          AND step_type = ?
          AND position < (SELECT position FROM flow_steps WHERE id = ?)
        ORDER BY position DESC
        LIMIT 1`,
    )
    .get(chipId, COATING_STEP, stepId) as { planned_params: string } | undefined;
  if (row === undefined) return null;
  const coated = stageChoicesOf(
    COATING_STEP,
    JSON.parse(row.planned_params) as Readonly<Record<string, unknown>>,
  ).flatMap((answer) => {
    const choice = readStoredChoice(answer.value);
    return choice === null ? [] : [choice as MaterialChoice];
  });
  const classes = resolveOptions(
    coated.flatMap((choice) => (choice.kind === "listed" ? [choice.optionId] : [])),
  );
  const resist = coated
    .filter(
      (choice) =>
        choice.kind !== "listed" || !isProtectant(classes.get(choice.optionId)?.details ?? {}),
    )
    .at(-1);
  if (resist === undefined) return null;

  // Through the one rule a designer's own choice goes through, because the
  // coating's resist may have been retired since it was chosen, and a default
  // that cannot be saved is worse than no default. A resist the coating's
  // designer typed is inherited as typed: nothing published it, so there is no
  // list for it to have fallen off.
  // No kept materials, deliberately: the step does not exist yet, so a resist
  // the lab stopped offering is one nothing may start naming.
  const reading = readStepMaterials(caller, stepType, { resist }, {});
  return reading.kind === "materials" ? (reading.materials.resist ?? null) : null;
}

/**
 * A stored substrate read back as a choice, or null.
 *
 * The column's shape is 0046's CHECK, which is `json_valid` and `json_type` of
 * `object`, so this parses without a guard for the reason `inheritedResist`
 * parses `planned_params` without one. What an object means is choice.ts's
 * question, and `readStoredChoice` answers null rather than throwing for
 * anything unusable, which is the rule every reader here keeps about a row on
 * disk.
 *
 * The cast is the pairing 0046 established and the type system cannot carry: the
 * ids in this column come out of `step_catalog_options` like every other
 * material id on this surface, and `readStoredChoice` knows nothing about
 * catalogs.
 */
function storedSubstrate(stored: string | null): MaterialChoice | null {
  if (stored === null) return null;
  return readStoredChoice(JSON.parse(stored) as unknown) as MaterialChoice | null;
}

/**
 * What one of the caller's chips is made of, which the flow editor's etch
 * reading falls back to when the flow has no 칩 준비 step to say it.
 */
export function ownChipSubstrate(caller: ActiveCaller, chipId: ChipId): MaterialChoice | null {
  return storedSubstrate(readOwnChipRow(getDb(), caller, chipId).substrate);
}

/**
 * The substrate a designer may start a chip on, refused rather than stored
 * unchecked.
 *
 * `choiceSchema` on the command proves the shape and says nothing about the
 * row, which choice.ts states as its own limit: `readStepMaterials` is where a
 * listed id is asked whether it names something this lab offers. Without this
 * call a crafted command could store an id that never existed, and the chip
 * would then read as having no substrate at all through `chipSubstrate` -- which
 * is a quiet way back into the one state this unit exists to make unreachable.
 *
 * NO KEPT MATERIALS, which is the difference from `duplicateChip` and is the
 * same line `inheritedResist` draws. This is a designer naming a substrate for a
 * chip that does not exist yet, so a bottle the lab has withdrawn is not
 * something they may start on. A copy is not a designer naming anything, so
 * `duplicateChip` goes nowhere near this and carries the source's answer as
 * stored.
 *
 * `invalid_input` and not `not_found`, because the id is well formed and names
 * nothing on offer. That is the verdict `readStepMaterials` already returns for
 * the same mistake on a step's own materials box.
 */
function createdSubstrate(caller: ActiveCaller, chosen: Choice): MaterialChoice {
  const reading = readStepMaterials(caller, PREP_STEP, { substrate: chosen }, {});
  const substrate = reading.kind === "materials" ? reading.materials.substrate : undefined;
  if (substrate === undefined) {
    throw new AccountError("invalid_input", {
      // `"none"` for an answer with no id in it, which is the form setStep's two
      // refusals below already report and is what keeps this field one type.
      substrate: reading.kind === "refused" ? (reading.optionId ?? "none") : "none",
    });
  }
  return substrate;
}

/**
 * The substrate a step of this type is born naming, which is the chip's own
 * answer.
 *
 * THE SIBLING OF `inheritedResist`, and the same shape on purpose: a guard on
 * the step type first, then one read, then the one rule that reads a materials
 * box. The difference is where the answer comes from. A resist is inherited
 * from an earlier step, so a flow with no coating in it has nothing to offer; a
 * substrate is a column on the chip, so every chip created since 0046 has one
 * and the step born from it is filled whether or not the flow holds anything
 * else at all. That is the owner's 해당 기판이 디폴트 값으로 선택된 채로 공정이
 * 생성되어야 함.
 *
 * THROUGH `readStepMaterials` WITH THE CHIP'S OWN ANSWER AS THE KEPT MATERIALS,
 * WHICH IS WHERE THIS PARTS COMPANY WITH `inheritedResist`. That one passes no
 * kept materials because the resist the next coat will spin is a decision being
 * made now, and a decision may not start on a bottle the lab has withdrawn. A
 * chip's substrate is not a decision. It is what the piece of material already
 * is. The lab can stop stocking BF33 and that chip is still BF33, so seeding the
 * step from the column is carrying a settled fact rather than reviving a
 * withdrawn choice.
 *
 * Measured on the harness for F15, on a chip created on a substrate the admin
 * then withdrew. With `{}` the prep step was born `planned_materials: {}`,
 * and its 기판 box offered 선택 안 함 and 기타(직접입력) and nothing else, so the
 * one thing a designer could not record on that step was the substrate the chip
 * is made of. With the chip's answer passed it is born
 * `{"substrate":{"kind":"listed","optionId":N}}`, the box offers that entry with
 * `· 지금은 제공 안 함` beside it, and the rail row's own summary reads the
 * entry's name where it read 값 없음. That is the reading a `chip_prep` written
 * before the withdrawal already got.
 *
 * WHAT THE CALL STILL REFUSES IS THE HALF THAT MATTERS. Passing a kept value
 * retires only the offered-list check for that one id. `choiceSchema` still has
 * to parse the column, and `substrate` still has to be a catalog this step type
 * draws on, so a column holding something unusable seeds nothing rather than
 * seeding garbage. `createdSubstrate` above passes no kept materials and is
 * unchanged, which is the line that has to hold: a withdrawn substrate is still
 * refused to a chip being created, with `invalid_input`.
 *
 * A COPY AND NOT A REFERENCE, which is the half a reader should not have to
 * infer. The step's own `planned_materials.substrate` is editable afterwards
 * like any other material box, so a designer who re-dices onto a different
 * piece says so on the step. The chip's column is what the question was asked
 * into and what every later step is seeded from; nothing writes one from the
 * other after this.
 */
function chipSubstrate(
  db: Database.Database,
  caller: ActiveCaller,
  chipId: ChipId,
  stepType: StepType,
): MaterialChoice | null {
  if (stepType !== PREP_STEP) return null;

  const row = db.prepare("SELECT substrate FROM chips WHERE id = ?").get(chipId) as
    | { substrate: string | null }
    | undefined;
  const substrate = storedSubstrate(row?.substrate ?? null);
  if (substrate === null) return null;

  const reading = readStepMaterials(caller, stepType, { substrate }, { substrate });
  return reading.kind === "materials" ? (reading.materials.substrate ?? null) : null;
}

/**
 * Appends one row above every occupied position, which is where every insert
 * below starts.
 *
 * IT ALSO REOPENS THE FLOW, AND THAT IS HERE BECAUSE THIS IS THE CHOKEPOINT.
 * Unit 137's stamp on the chip may only stand over a spine with no unmarked
 * step in it, and the INSERT below names no completed_at, so every row this
 * function writes is an unmarked step. Add a step to a closed flow and the flow
 * is not finished any more, which is what the designer just said by adding it.
 *
 * One statement in the one function every insert goes through rather than a
 * line in addStep, addCommission, generateFlow, duplicateStep and duplicateChip
 * each, because five copies of an invariant is four of them able to be
 * forgotten. A reorder and a delete need nothing: neither can take a flow with
 * every step marked and leave one with an unmarked step in it.
 *
 * THE MACHINE FOLLOWS THE SAME ARGUMENT. A copy names the machine it carries,
 * null included; a birth names none and gets `soleMachineFor`'s answer, so
 * every route that brings a step into existence prefills it the same way.
 */
function appendStep(
  db: Database.Database,
  chipId: ChipId,
  row: {
    readonly stepType: string;
    readonly commissionId: number | null;
    readonly plannedParams?: string;
    readonly plannedMaterials?: string;
    readonly note?: string | null;
    readonly equipmentId?: number | null;
  },
): FlowStepId {
  db.prepare("UPDATE chips SET completed_at = NULL WHERE id = ?").run(chipId);
  return Number(
    db
      .prepare(
        `INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params,
                                 planned_materials, note, equipment_id)
         VALUES (?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM flow_steps WHERE chip_id = ?), ?, ?, ?, ?, ?)`,
      )
      .run(
        chipId,
        row.commissionId,
        chipId,
        row.stepType,
        row.plannedParams ?? "{}",
        row.plannedMaterials ?? "{}",
        row.note ?? null,
        row.equipmentId === undefined ? soleMachineFor(db, row.stepType) : row.equipmentId,
      ).lastInsertRowid,
  ) as FlowStepId;
}

function stepCount(db: Database.Database, chipId: ChipId): number {
  return (
    db.prepare("SELECT COUNT(*) AS held FROM flow_steps WHERE chip_id = ?").get(chipId) as { held: number }
  ).held;
}

function assertRoomFor(db: Database.Database, chipId: ChipId, adding: number): void {
  const held = stepCount(db, chipId);
  if (held + adding > MAX_FLOW_STEPS) {
    throw new AccountError("invalid_input", { steps: held, adding, max: MAX_FLOW_STEPS });
  }
}

/** Where a new block goes, as a 1-based block position, refused rather than clamped. */
function assertBlockPosition(blocks: readonly unknown[], atPosition: number): void {
  if (!Number.isInteger(atPosition) || atPosition < 1 || atPosition > blocks.length + 1) {
    throw new AccountError("invalid_input", { atPosition, blocks: blocks.length });
  }
}

/**
 * Adds a step of one type at a 1-based block position, empty but for the two
 * defaults `inheritedResist` and `chipSubstrate` describe. A step draws at most
 * one of them, and most step types draw neither.
 *
 * A BLOCK POSITION, so a designer asking to insert in the middle of a
 * commission cannot land between its members. On a flow with no commission the
 * number is the step position it always was.
 *
 * Appended and then moved, rather than inserted into the middle. The append
 * lands above every occupied position so it cannot collide, and the move is the
 * same renumbering every other ordering uses, so insert has no position
 * arithmetic of its own to get wrong.
 *
 * No step type is refused here, which is worth saying because a reader will
 * look for it. A standalone resist coating, exposure or etch is a legal step on
 * either kind of chip: the owner's own description of his lab has him coating
 * and etching with his own hands. What such a step does not have is anywhere to
 * be booked, and that is decided at the booking boundary rather than by
 * refusing to let anybody write a plan down. 0007's premise, unchanged.
 */
export function addStep(caller: ActiveCaller, chipId: ChipId, stepType: StepType, atPosition: number): FlowStep {
  const db = getDb();
  assertOwnChip(db, caller, chipId);

  const apply = db.transaction(() => {
    assertRoomFor(db, chipId, 1);
    assertBlockPosition(currentBlocks(db, chipId), atPosition);

    const id = appendStep(db, chipId, { stepType, commissionId: null });
    placeInOrder(db, chipId, placeBlockOf(id, atPosition));

    // After placement, because "preceding" is about the position the step
    // landed on and not the one it was appended to. The substrate does not need
    // that and is read here anyway, so one statement writes whatever the step
    // was born with.
    //
    // One of the two at most, and never both: chip_prep draws the substrate
    // catalog alone, and inheritedResist answers null for any step type that
    // does not draw a resist. Spread rather than branched, so neither default
    // has to know the other exists.
    const substrate = chipSubstrate(db, caller, chipId, stepType);
    const resist = inheritedResist(db, caller, chipId, stepType, id);
    const born: StepMaterials = {
      ...(substrate === null ? {} : { substrate }),
      ...(resist === null ? {} : { resist }),
    };
    if (Object.keys(born).length > 0) {
      db.prepare("UPDATE flow_steps SET planned_materials = ? WHERE id = ?").run(
        JSON.stringify(born),
        id,
      );
    }
    return id;
  });

  return stepFrom(readStepRow(db, apply.immediate()));
}

/**
 * Adds a commission at a 1-based block position: three steps, created in one
 * action, in body order, as one block.
 *
 * `레지스트도포&전자빔노광&식각 이게 한몸으로 같이 생성되고 움직여야 하거든?`
 * One action and not three, because the three are one thing the facility does
 * and a designer who added them one at a time would have three loose steps that
 * merely looked like a commission. That is the shape this unit exists to stop
 * being guessable.
 *
 * Refused on a self-run chip. That refusal is the headline of this unit: a chip
 * whose designer said they run their own electron beam is offered no commission
 * anywhere, however many GDS files they have uploaded.
 *
 * NO SLOT IS NAMED HERE AND NONE IS REQUIRED. `정확히는 슬롯 지정이 안되어있으면
 * 경고 문구를 명시적으로 보이게 표시해줘야겠지.` A commission with no window is
 * a storable, visible, loudly-warned plan rather than a refusal, which is what
 * keeps 0007's promise that a flow can be laid out before the numbers and the
 * windows are known. Naming the slot is the booking, and the warning is the
 * absence of that bookings row, so nothing here writes a flag and nothing has
 * to clear one.
 */
export function addCommission(
  caller: ActiveCaller,
  chipId: ChipId,
  atPosition: number,
): CommissionId {
  const db = getDb();
  const row = readOwnChipRow(db, caller, chipId);
  if (!isCommissionable(ebeamModeSchema.parse(row.ebeam_mode))) {
    throw new AccountError("chip_not_commissioned", { ebeamMode: row.ebeam_mode });
  }

  const apply = db.transaction(() => {
    assertRoomFor(db, chipId, COMMISSION_BODY.length);
    assertBlockPosition(currentBlocks(db, chipId), atPosition);

    const body = appendCommission(db, chipId);
    placeInOrder(db, chipId, placeBlockOf(body.first, atPosition));
    return body.commissionId;
  });

  return apply.immediate();
}

/**
 * One commissions row and its three members, appended above every occupied
 * position, which is what both the add tray and the recommended flow need.
 *
 * Here rather than in each of them, because "a body is three rows under one
 * commissions row, in body order" is one statement and a second copy of it is a
 * second place for a generated flow to write a body the editor cannot group.
 *
 * In body order, which placeInOrder would restore anyway. Written in order as
 * well so that a reader of the table without the application sees the body the
 * way it happens. The caller places it; this only writes it.
 */
function appendCommission(
  db: Database.Database,
  chipId: ChipId,
): { readonly commissionId: CommissionId; readonly first: FlowStepId } {
  const commissionId = insertCommission(db, chipId);
  const first = COMMISSION_BODY.map((stepType) =>
    appendStep(db, chipId, { stepType, commissionId }),
  )[0] as FlowStepId;
  return { commissionId, first };
}

/** The one statement that writes a commissions row, for appendCommission, duplicateStep and duplicateChip. */
function insertCommission(db: Database.Database, chipId: ChipId): CommissionId {
  return Number(
    db.prepare("INSERT INTO commissions (chip_id) VALUES (?)").run(chipId).lastInsertRowid,
  ) as CommissionId;
}

/**
 * Writes the recommended flow onto a chip whose flow is empty.
 *
 * `기본 flow는 ... 이 규칙은 분기 조건이 아니라 데이터로 두는 편이 낫다.` The
 * recipe is lib/beta/recommended-flow.ts and none of it is here. This function
 * knows two things. A write is either a step or a body, and a flow with steps
 * in it is not a flow to write a recipe over.
 *
 * REFUSED ON A FLOW THAT ALREADY HAS STEPS, rather than appended to or written
 * over. Appending would leave a designer with their own eight steps followed by
 * a chip prep and a dicing in the middle of the chip's life, and writing over
 * would delete work nobody asked to lose. Neither is recoverable by pressing
 * anything, and a designer who really wants the standard flow on a chip they
 * have started can delete the steps they have, which is one control per step and
 * entirely their own decision. The rail offers the generator only on an empty
 * flow, so the refusal is the server's half of one rule rather than a sentence
 * the page can produce on its own.
 *
 * BOTH READS THAT DECIDE WHAT GETS WRITTEN ARE INSIDE THE TRANSACTION, which
 * costs nothing and makes the guards hold however many writers the deployment
 * ends up having. The count, because two writers that both saw zero would both
 * write a recipe and the chip would end with twenty-two steps and nobody at
 * fault. The chip's answer, because this writes up to eight commissions from it
 * and a set_ebeam_mode landing in between would put every one of them on a chip
 * that now says it runs its own electron beam, which is the single state
 * setEbeamMode and addCommission exist to keep out.
 *
 * A commission per patterning cycle on a commissioned chip, which
 * recommendedWrites decides from the chip's own answer. Each body is three rows
 * and one commissions row, and the whole recipe is one transaction, so a refusal
 * anywhere in it leaves the flow exactly as empty as it was.
 *
 * No step carries an inherited resist, unlike addStep's. Nothing in a generated
 * flow names a resist yet, so there is nothing to inherit, and the first coat a
 * designer fills in is where that starts.
 *
 * THE CHIP PREP DOES CARRY THE SUBSTRATE, and that asymmetry is the point.
 * `chipSubstrate` reads a column on the chip rather than an earlier step, so it
 * has an answer on a flow that holds nothing, which is exactly the flow this
 * function is handed. The owner's 해당 기판이 디폴트 값으로 선택된 채로 공정이
 * 생성되어야 함 is this line and `addStep`'s together: every route that can
 * bring a `chip_prep` into existence seeds it, so there is no route left that
 * makes a blank one.
 */
export function generateFlow(caller: ActiveCaller, chipId: ChipId, answers: RecipeAnswers): ChipFlow {
  const db = getDb();

  const apply = db.transaction(() => {
    const row = readOwnChipRow(db, caller, chipId);
    const held = stepCount(db, chipId);
    if (held !== 0) throw new AccountError("flow_not_empty", { steps: held });
    assertRoomFor(db, chipId, recommendedFlow(answers).length);

    const writes = recommendedWrites(answers, isCommissionable(ebeamModeSchema.parse(row.ebeam_mode)));

    for (const write of writes) {
      if (write.kind === "commission") {
        appendCommission(db, chipId);
        continue;
      }
      // The one default a generated flow carries, written at the append rather
      // than updated after it: nothing here reorders, so the row can be born
      // holding it.
      const substrate = chipSubstrate(db, caller, chipId, write.stepType);
      appendStep(db, chipId, {
        stepType: write.stepType,
        commissionId: null,
        plannedMaterials: substrate === null ? undefined : JSON.stringify({ substrate }),
      });
    }

    // The appends already land 1..N on a flow that started empty. Through the
    // one mechanism that writes positions anyway, so this function states no
    // position of its own and a body that somehow got written out of order comes
    // out in body order like every other write in this file.
    placeInOrder(db, chipId, (blocks) => blocks);
  });
  apply.immediate();

  return readChipFlow(caller, chipId);
}

/**
 * Copies a step directly after the original, parameters, materials, note and
 * machine included.
 *
 * A MEMBER OF A COMMISSION DUPLICATES THE WHOLE BODY, as a second commission
 * right after the first. Copying one member alone would make a standalone
 * resist coating on a commissioned chip, which is the very state this unit's
 * grouping exists to keep out of a commissioned flow, and the designer asking
 * for it wants a second exposure rather than a stray coat. Two commissions on
 * one chip are ordinary: a flow with two lithography levels is two bodies into
 * two windows.
 *
 * The copy carries no booking. Minutes are committed on purpose, one window at
 * a time, so the second body starts unslotted and says so.
 *
 * The materials are copied as stored rather than re-validated, because this is
 * not a designer naming something: a copy of a step that names a chemistry the
 * lab has since retired is still a copy of that step.
 */
export function duplicateStep(caller: ActiveCaller, stepId: FlowStepId): FlowStep {
  const db = getDb();
  const source = readStepRow(db, stepId);
  const chipId = source.chip_id as ChipId;
  assertOwnChip(db, caller, chipId);

  const apply = db.transaction(() => {
    const body =
      source.commission_id === null
        ? [source]
        : (db
            .prepare(`${SELECT_STEPS} WHERE commission_id = ? ORDER BY position`)
            .all(source.commission_id) as StepRow[]);
    assertRoomFor(db, chipId, body.length);

    // The copy carries the exposure member's parameters, so it asks for the
    // same kind of exposure and the same marks as the body it came from.
    const commissionId = source.commission_id === null ? null : insertCommission(db, chipId);

    const copies = body.map((member) =>
      appendStep(db, chipId, {
        stepType: member.step_type,
        commissionId,
        plannedParams: member.planned_params,
        plannedMaterials: member.planned_materials,
        note: member.note,
        equipmentId: member.equipment_id,
      }),
    );

    // The block after the one the source sits in, found by position rather than
    // computed from the source's own position, which is a step position and
    // would land inside a body.
    placeInOrder(db, chipId, (blocks) => {
      const from = blocks.findIndex((block) => block.members.some((member) => copies.includes(member.id)));
      const after = blocks.findIndex((block) => block.members.some((member) => member.id === stepId));
      return movedBlockTo(blocks, from, after + 2);
    });
    return copies[0] as FlowStepId;
  });

  return stepFrom(readStepRow(db, apply.immediate()));
}

/** The least of a stored step the copy carries, which is every column appendStep writes. */
type CopiedStepRow = Pick<
  StepRow,
  "commission_id" | "step_type" | "planned_params" | "planned_materials" | "note" | "equipment_id"
>;

/**
 * Starts a new chip from an existing flow: the same steps in the same order,
 * with their conditions, under a name the designer gave.
 *
 * `공정 복제 기능 추가. 기존 공정 스텝을 복제하여 생성. 진행도는 초기화되고 사용자는
 * 레이아웃 파일만 다시 고르면 됨.` This lab runs the same twelve steps on chip
 * after chip, and re-typing them was the only way to start the next one.
 * The layout the designer picks again arrives on the command, because the
 * listing's popup asks for it: `아예 여기 팝업에서 레이아웃 고르게 하는걸로
 * 하자.`
 *
 * ONE ID REMAP IS THE WHOLE STRUCTURE. The copy decomposes exactly as the three
 * tables do, and the map from each source commission id to its copy is what
 * keeps a body a body: every copied step's commission_id is one lookup in it, so
 * there is no per-step branching and no pass that re-groups the members
 * afterwards.
 *
 * THE OMISSIONS ARE STRUCTURAL AND NOT CLEARING STEPS, which is the half of this
 * function worth reading.
 *
 * Progress and actual_params: appendStep's INSERT names neither column, so every
 * copied row takes the schema default NULL. Both are facts about the source
 * chip's own run, a frontier it reached and figures somebody read off its tool,
 * and the copy has run nothing.
 *
 * Reservations: this function inserts into `bookings` not at all. 0010 gave that
 * table a nullable flow_step_id and a nullable commission_id, each UNIQUE, under
 * a CHECK that exactly one is set, so a reservation names either a standalone
 * step or a body and neither kind can reach a row this writes. That is the most
 * important of the five: a copied reservation would be a window the facility
 * holds against a promise nobody made.
 *
 * The layout: whatever the command names, and never the source's. It goes
 * through createChip inside this transaction, so a layout the caller does not
 * own answers not_found exactly as a new chip's does, and the refusal rolls the
 * whole copy back: there is no state where a copy exists and its layout write
 * failed. `null` stays an answer, the popup's 레이아웃 없음.
 *
 * step_files: keyed on flow_step_id, so a dicing sheet belongs to the step it
 * was uploaded against. duplicateStep copies no file either, and a sheet saying
 * where the blade goes is a document about one chip's cuts.
 *
 * ebeam_mode IS CARRIED, unlike the layout, and that is the one answer this
 * function does not leave for the designer. addCommission refuses a body on a
 * self-run chip and setEbeamMode refuses a flip while a commission exists, so
 * dropping the mode while copying the commissions would build exactly the state
 * those two guards exist to keep out. The chip it lands on is an ordinary one:
 * addCommission writes a body with no window on purpose and says so, and every
 * member of such a body reads `unbooked` on the listing's spine, so the copy
 * arrives in a state the surface already draws and already warns about.
 *
 * The name arrives on the command with no default anywhere, for the reason 0010
 * gives about ebeamMode. A `원본 복제` invented here
 * would also bake one language into stored data on a surface whose language is a
 * cookie, so the browser builds the name instead.
 *
 * No audit row, because nothing in this file writes one. lib/beta/audit.ts is
 * reached from the admin and account paths only, so a designer's writes to their
 * own flow leave no trail and this one matches its neighbours.
 */
export function duplicateChip(
  caller: ActiveCaller,
  chipId: ChipId,
  name: string,
  layoutId: LayoutId | null,
): Chip {
  const db = getDb();

  const apply = db.transaction(() => {
    const source = readOwnChipRow(db, caller, chipId);

    // Through createChip rather than a second INSERT into chips. It is the one
    // statement that writes that row, and the mode has to be parsed on the way
    // out of the source row anyway.
    const copy = createChip(caller, {
      name,
      layoutId,
      ebeamMode: ebeamModeSchema.parse(source.ebeam_mode),
      // Carried, for the reason ebeam_mode below is and one more. A duplicate is
      // the same process laid out again, and 공정 복제 is what the control is
      // called: the designer is going to run it on another piece of the same
      // material. Dropping it would also be the one field this function could
      // not leave for them to fill in, because the copy's own prep step is
      // seeded at the moment it is written and there is no second pass.
      //
      // As stored rather than re-read through the offer list, which is
      // duplicateStep's rule for materials: a copy of a chip made of something
      // the lab has since stopped stocking is still a copy of that chip. null
      // where the source predates 0046, and the copy then says so too.
      substrate: storedSubstrate(source.substrate),
      // Carried, every one: a copy is the same process laid out again, so it belongs to the same projects.
      tags: chipFrom(source).tags,
    });
    assertRoomFor(db, copy.id, stepCount(db, chipId));

    const remap = new Map<number, CommissionId>(
      (
        db.prepare("SELECT id FROM commissions WHERE chip_id = ? ORDER BY id").all(chipId) as {
          id: number;
        }[]
      ).map((body) => [body.id, insertCommission(db, copy.id)]),
    );

    const steps = db
      .prepare(
        `SELECT commission_id, step_type, planned_params, planned_materials, note, equipment_id
           FROM flow_steps WHERE chip_id = ? ORDER BY position`,
      )
      .all(chipId) as CopiedStepRow[];

    for (const step of steps) {
      appendStep(db, copy.id, {
        stepType: step.step_type,
        commissionId: step.commission_id === null ? null : commissionCopyOf(remap, step.commission_id),
        plannedParams: step.planned_params,
        plannedMaterials: step.planned_materials,
        note: step.note,
        equipmentId: step.equipment_id,
      });
    }

    // The appends already land 1..N on a chip that started empty. Through the
    // one mechanism that writes positions anyway, for the reason generateFlow
    // gives: this function states no position of its own, and a body comes out
    // in body order like every other write in this file.
    placeInOrder(db, copy.id, (blocks) => blocks);
    return copy;
  });

  return apply.immediate();
}

/**
 * A flow made from a file (flow-file-read.ts), which is a text somebody else may
 * have written.
 *
 * READ AGAIN HERE, and nothing of what the dialog was shown is taken: the lists
 * can have moved since, and a caller can send a text it never had checked. In
 * one transaction with the write, so what was read is what is made or nothing
 * is.
 *
 * AND ONLY WHAT WAS SEEN IS MADE. `fingerprint` is the plan and all the preview
 * showed of it (flow-file-fingerprint.ts). A recipe corrected or a solvent
 * renamed between the two makes the same text something else, and then nothing is
 * made and the dialog shows the new one.
 *
 * READ ONCE BEFORE THE LOCK AS WELL. `immediate` takes the write lock for the
 * whole read, and a text of two hundred wrong steps held every other write in
 * the lab for half a second before it was turned away.
 *
 * EVERY STEP GOES IN THROUGH `setStep`, the editor's own save. The file's reader
 * holds the same rules in order to say them in words, and this is what keeps a
 * rule added to the save from being one a file can walk past. No machine is
 * filled in where the file names none, because a flow downloaded without one has
 * to come back without one.
 */
export function createChipFromFile(
  caller: ActiveCaller,
  file: {
    readonly text: string;
    readonly name: string;
    readonly layoutId: LayoutId | null;
    readonly fingerprint: string;
  },
): Chip {
  const db = getDb();

  function seenPlan(): FlowFilePlan {
    const lists = flowFileListsFor(caller, listChipTags(caller));
    const read = checkFlowFile(file.text, lists, "ko");
    if (!read.ok) throw new AccountError("flow_file_invalid", { problems: read.problems.length + read.more });
    if (planFingerprint(read, lists) !== file.fingerprint) throw new AccountError("flow_file_changed");
    return read.plan;
  }

  const apply = db.transaction(() => {
    const plan = seenPlan();
    const chip = createChip(caller, {
      name: file.name,
      layoutId: file.layoutId,
      ebeamMode: plan.ebeamMode,
      substrate: createdSubstrate(caller, plan.substrate),
      tags: plan.tags,
    });
    for (const block of plan.blocks) {
      const commissionId = block.commission ? insertCommission(db, chip.id) : null;
      for (const step of block.steps) {
        const id = appendStep(db, chip.id, { stepType: step.stepType, commissionId, equipmentId: null });
        setStep(caller, id, {
          plannedParams: step.params,
          plannedMaterials: step.materials,
          note: step.note,
          equipmentId: step.equipmentId as EquipmentId | null,
        });
      }
    }
    placeInOrder(db, chip.id, (blocks) => blocks);
    return chip;
  });

  seenPlan();
  return apply.immediate();
}

/**
 * A member's body in the copy, refused rather than quietly standalone.
 *
 * A miss is unreachable: the commissions were read in the same transaction as
 * the steps that name them, and 0010's foreign key is what makes every
 * commission_id on a member row a commissions row of this chip. Falling back to
 * null would turn that into a resist coating standing alone on a commissioned
 * flow, which is the one state the grouping exists to keep out.
 */
function commissionCopyOf(remap: ReadonlyMap<number, CommissionId>, sourceId: number): CommissionId {
  const copied = remap.get(sourceId);
  if (copied === undefined) throw new AccountError("internal", { commissionId: sourceId });
  return copied;
}

/**
 * Moves the block one step belongs to, to a 1-based block position.
 *
 * A commission therefore moves as one body, with its three members adjacent and
 * in order on the other side, and no reorder can put another step between them.
 * That is not a check here: placeInOrder cannot express the interleaved state at
 * all, because the thing it reorders is a block.
 */
export function moveBlock(caller: ActiveCaller, stepId: FlowStepId, toPosition: number): ChipFlow {
  const db = getDb();
  const source = readStepRow(db, stepId);
  const chipId = source.chip_id as ChipId;
  assertOwnChip(db, caller, chipId);

  const apply = db.transaction(() => {
    placeInOrder(db, chipId, placeBlockOf(stepId, toPosition));
  });
  apply.immediate();

  return readChipFlow(caller, chipId);
}

/**
 * What a page showing a step says about it when it deletes the step or saves it.
 *
 * AN ID IS NOT A ROW FOR GOOD. Both tables are `INTEGER PRIMARY KEY`, which
 * hands a deleted last row's id to the next row made, on any chip of anybody's.
 * A page left open on a deleted step and pressed later named whatever had taken
 * its id: reproduced, one designer's delete on chip A took the step they had
 * just written on chip B. The chip and the kind catch most of those and the
 * moment the row was made catches the rest, a step of the same kind on the same
 * chip included. A save goes the same way: one that had failed and was sent
 * again later put chip A's memo on chip B's new step. Nothing copies that
 * moment: every insert leaves it to the column's default.
 */
export interface StepSeen {
  readonly chipId: number;
  readonly stepType: string;
  readonly createdAt: string;
}

/** The same for a commission, which has no kind of its own. */
export type CommissionSeen = Omit<StepSeen, "stepType">;

/**
 * Refuses a delete whose page was looking at another row than the one that now
 * has the id. `seen` is absent from a page loaded before the field was, and what
 * such a page is looking at cannot be told, so it is refused the same way.
 *
 * After the ownership read, so an id that has gone to somebody else's row still
 * answers not_found and says nothing about it.
 */
function assertRowSeen(
  row: { readonly chip_id: number; readonly step_type?: string; readonly created_at: string },
  seen: StepSeen | CommissionSeen | undefined,
): void {
  const same =
    seen !== undefined &&
    seen.chipId === row.chip_id &&
    seen.createdAt === row.created_at &&
    (row.step_type === undefined || ("stepType" in seen && seen.stepType === row.step_type));
  if (!same) throw new AccountError("stale_state");
}

/**
 * Removes a standalone step and closes the gap it left, so the flow stays 1..N
 * with one fewer step.
 *
 * REFUSED ON A COMMISSION MEMBER, which is how "a commission cannot be broken
 * apart" is enforced rather than merely intended. Deleting one of the three
 * would leave the facility a body it never agreed to run, and the designer who
 * wants the commission gone wants all three gone, which deleteCommission does.
 * A named refusal rather than a silent widening to the body: a delete that took
 * two more rows than the designer pointed at would be a worse surprise than
 * being told to use the other control.
 *
 * Refused while the step is booked. 0009's column cascades a booking away with
 * its chip, but that is a backstop for a deleted chip and not the way a
 * designer gives a slot's minutes back: cancelling the booking is, and it is
 * one control away. Deleting the step instead would hand the minutes back
 * silently, and the operator would watch a window they had promised reopen with
 * nobody having said anything. A prep step is refused while the chip's exposure
 * is, because it says the substrate thickness the loading was counted for.
 *
 * ITS REQUEST SHEET GOES WITH IT, bytes and all. 0020 cascades the row and
 * unlinkRequestDocuments says why the disk cannot be left to a cascade. This is
 * the path the allowance was actually walkable through: a dicing sheet is the
 * one document a step can hold, deleting the step is one press, and the usage
 * SUM dropped while the file stayed. removeStepRequestDocument is still the way
 * to take the sheet off a step the designer is keeping.
 */
export function deleteStep(
  caller: ActiveCaller,
  stepId: FlowStepId,
  seen: StepSeen | undefined,
): ChipFlow {
  const db = getDb();
  const source = readStepRow(db, stepId);
  const chipId = source.chip_id as ChipId;
  assertOwnChip(db, caller, chipId);
  assertRowSeen(source, seen);
  if (source.commission_id !== null) {
    throw new AccountError("commission_indivisible", { commissionId: source.commission_id });
  }
  assertStepUnbooked(db, stepId, source.commission_id);
  if (source.step_type === PREP_STEP) assertChipUnseated(db, chipId);

  const doomed = stepFileOf(db, stepId);

  const apply = db.transaction(() => {
    db.prepare("DELETE FROM flow_steps WHERE id = ? AND chip_id = ?").run(stepId, chipId);
    placeInOrder(db, chipId, (blocks) => blocks);
  });
  apply.immediate();
  unlinkRequestDocuments(doomed === null ? [] : [doomed]);

  return readChipFlow(caller, chipId);
}

/**
 * Removes a commission and its three members, and closes the gap they left.
 *
 * All three or none. Deleting the body is the only way a commission leaves a
 * flow, which is the other half of deleteStep's refusal.
 *
 * The member rows are deleted explicitly rather than left to 0010's CASCADE.
 * The cascade is declared and is the right backstop, but it only fires while
 * PRAGMA foreign_keys is on, and a statement whose correctness depends on a
 * connection setting is a statement that is wrong on the connection that
 * forgets. Both deletes and the renumbering are one transaction.
 *
 * Refused while a booking names it, for exactly the reason deleteStep is.
 * Cancelling the booking is how a designer gives an operator's minutes back,
 * and it is a thing they do on purpose.
 *
 * IT UNLINKS ITS MEMBERS' SHEETS ALTHOUGH NO MEMBER CAN CARRY ONE TODAY.
 * stepFilesOfCommission has the measurement and the argument: the two lists
 * that make the intersection empty sit in two modules that do not reference
 * each other, so the alternative is a leak that arrives with a one-line edit to
 * a list whose author has no reason to read this file.
 */
export function deleteCommission(
  caller: ActiveCaller,
  commissionId: CommissionId,
  seen: CommissionSeen | undefined,
): ChipFlow {
  const db = getDb();
  const row = db.prepare(`${SELECT_COMMISSIONS} WHERE id = ?`).get(commissionId) as
    | CommissionRow
    | undefined;
  if (!row) throw new AccountError("not_found");

  const chipId = row.chip_id as ChipId;
  assertOwnChip(db, caller, chipId);
  assertRowSeen(row, seen);
  assertCommissionUnbooked(db, commissionId);

  const doomed = stepFilesOfCommission(db, commissionId);

  const apply = db.transaction(() => {
    db.prepare("DELETE FROM flow_steps WHERE commission_id = ?").run(commissionId);
    db.prepare("DELETE FROM commissions WHERE id = ?").run(commissionId);
    placeInOrder(db, chipId, (blocks) => blocks);
  });
  apply.immediate();
  unlinkRequestDocuments(doomed);

  return readChipFlow(caller, chipId);
}

/** The substrate thickness a prep step says once this save lands, by readSubstrateThicknessUm's rule. */
function writtenThicknessUm(
  db: Database.Database,
  params: Readonly<Record<string, unknown>>,
  substrate: MaterialChoice | undefined,
): number | null {
  const listed =
    substrate?.kind === "listed"
      ? (db
          .prepare("SELECT details_json FROM step_catalog_options WHERE id = ?")
          .get(substrate.optionId) as { details_json: string } | undefined)
      : undefined;
  return prepThicknessUm(params, listed === undefined ? null : JSON.parse(listed.details_json));
}

/** Everything a designer states about one step in one save, which is what the detail pane is a form for. */
export interface StepDraft {
  readonly plannedParams: Readonly<Record<string, unknown>>;
  readonly plannedMaterials: Readonly<Record<string, unknown>>;
  readonly note: string | null;
  /**
   * What was actually used or measured, or absent to leave the stored values
   * as they are.
   *
   * ABSENT IS NOT EMPTY, and that is the one place this command merges. A plan
   * edit from a page or a script that knows nothing of measurements must not
   * wipe them, where a missing plannedMaterials can only mean the designer
   * cleared the boxes they are looking at. An empty object is "nothing
   * measured" and stores NULL, so the column keeps one spelling of it.
   */
  readonly actualParams?: Readonly<Record<string, unknown>>;
  /**
   * The machine picked for this step, null for none, or absent to leave the
   * stored one, for the reason actualParams is: a save from a script that knows
   * nothing of machines must not clear the one the pane picked.
   */
  readonly equipmentId?: EquipmentId | null;
  /** The 측정 장비, null for none, or absent to leave the stored one, for equipmentId's reason. */
  readonly measuredEquipmentId?: EquipmentId | null;
}

/**
 * Records what the designer intends for one step, their words about it and,
 * once the step has run, what was actually used or measured.
 *
 * THE MEASUREMENT IS HELD TO MEASURED_STEP_PARAMS, which names what each
 * process measures and refuses any other key; where a measured figure is also a
 * planned one it carries the plan's bound. A coat's thicknesses must each match
 * a stage of the plan being written, resist and speed, because a point no stage
 * matches is a point the pane would drop on its next save. That holds at the
 * write: a later plan-only edit can still leave a point no stage matches, which
 * every reader skips by reading points through the plan's stages. It is written by the
 * flow's owner alone, which is who may mark the step done, and it is refused on
 * no booking, because the operator's minutes were priced off the plan and this
 * changes none of it.
 *
 * Both halves are parsed here rather than in the command schema, because which
 * schema applies is a property of the stored row and not of the request.
 * PLANNED_STEP_PARAMS holds every bound the registry states and relaxes only
 * presence, so a half-filled step stores and a mistyped order of magnitude does
 * not. readStepMaterials asks the one question about materials: is every key a
 * catalog this step type draws on, and is every value an option a designer may
 * pick right now. Both parses happen before any statement runs, so a refusal
 * leaves the row exactly as it was.
 *
 * Replaces the whole object rather than merging, materials included. The form
 * states every field, so a merge would make clearing one field impossible and
 * would mean reasoning about the stored row rather than about what the designer
 * is looking at, which is the choice editSlot made for the same reason.
 *
 * NOT REFUSED WHILE THE STEP IS BOOKED, AND THAT IS THIS FUNCTION'S ONE
 * DELIBERATE HOLE. `의뢰 슬롯을 예약하면 왜 파라미터 수정을 못하게 하는지 모르겠음.
 * 파라미터 수정은 가능하게 해야함.`
 *
 * It did refuse, through `assertStepUnbooked`, and the reason was true: a
 * booking froze how many of an operator's minutes the work takes, that figure
 * came from these exact parameters, and raising a dose afterwards leaves the
 * reservation describing a recipe that no longer exists. What was wrong was the
 * remedy. The only two things anybody can do about an outgrown reservation are
 * move it, which belongs to the facility, and give it up, which belongs to the
 * designer, and a 409 here does neither: it takes the designer's flow away from
 * them to protect a figure they are not allowed to touch.
 *
 * So the write lands and both parties are told. `holdWarnings` in
 * lib/beta/bookings.ts re-prices the work off the row as it now stands and
 * reports the pair of figures, the designer reads it on the booking panel and
 * the operator reads it on the holding they opened, and nothing re-prices the
 * row: the reservation stands until the facility moves it. This is the shape
 * 0029's unmet layout rule already took, for the same reason.
 *
 * THE OTHER THREE GUARDS STAY. `deleteStep` and `deleteCommission` still refuse,
 * because handing minutes back with nobody told is not a thing a warning can
 * cover; a booked e-beam step may not change between 정렬 노광 and 일반 노광,
 * because the seat a loading gave its body is the one fact a re-price cannot
 * restate, and a prep step may not change the thickness that seat was counted
 * for; and `assertChipLayoutUnpriced` still refuses, because the geometry
 * the estimate is measured over has to be the geometry the operator will find
 * on the chip.
 */
export function setStep(
  caller: ActiveCaller,
  stepId: FlowStepId,
  draft: StepDraft,
  seen?: StepSeen,
): FlowStep {
  const db = getDb();
  const source = readStepRow(db, stepId);
  assertOwnChip(db, caller, source.chip_id as ChipId);
  // Its absence is let through, where a delete refuses it: what a page from
  // before the field is typing would otherwise have nowhere to be saved.
  if (seen !== undefined) assertRowSeen(source, seen);

  const stepType = stepTypeSchema.parse(source.step_type);
  const parsed = PLANNED_STEP_PARAMS[stepType].safeParse(draft.plannedParams);
  if (!parsed.success) {
    throw new AccountError("invalid_input", { stepType, issues: parsed.error.issues.length });
  }
  if (draft.equipmentId !== undefined && draft.equipmentId !== null) {
    assertMachineFits(db, stepType, draft.equipmentId);
  }
  if (draft.measuredEquipmentId !== undefined && draft.measuredEquipmentId !== null) {
    assertMeasuringMachine(db, draft.measuredEquipmentId);
  }
  const actual =
    draft.actualParams === undefined
      ? undefined
      : settledMeasurement(stepType, parsed.data, draft.actualParams);
  // A booked body keeps the kind of exposure it booked as, for the reason the
  // docblock above gives. Compared rather than refused outright, so its marks
  // and every other box stay editable.
  if (
    source.commission_id !== null &&
    exposureKindOf(stepType, parsed.data) !== exposureKindOf(stepType, stepFrom(source).plannedParams)
  ) {
    assertCommissionUnbooked(db, source.commission_id);
  }
  const materials = readStepMaterials(
    caller,
    stepType,
    draft.plannedMaterials,
    storedStepMaterialsSchema.parse(JSON.parse(source.planned_materials)),
  );
  // A seated chip keeps its substrate thickness for the same reason, because the
  // windows of its loading were counted for it. To the micrometre and not within
  // the tolerance, which several small saves would walk past.
  if (stepType === PREP_STEP && materials.kind === "materials") {
    const before = readSubstrateThicknessUm(db, source.chip_id, source.position + 1);
    const after = writtenThicknessUm(db, parsed.data, materials.materials.substrate);
    if (before !== null && before !== after) assertChipUnseated(db, source.chip_id);
  }
  if (materials.kind === "refused") {
    throw new AccountError("invalid_input", {
      stepType,
      catalogKey: materials.catalogKey,
      optionId: materials.optionId ?? "none",
    });
  }

  /**
   * A STAGE'S MATERIALS GO THROUGH THE SAME RULE, per catalog, and they have to
   * be asked separately because they are not in the materials map. A stage
   * lives inside the step's own parameters, so readStepMaterials never sees
   * one, and the parameter schema proves a stage's material is a positive
   * integer and nothing about whether it names a row this designer may pick.
   * Without this a caller could store a resist's id as a cleaning solution and
   * so make that resist undeletable.
   *
   * An etch's target film is a choice in the parameters outside any stage and
   * goes through the same loop, because `paramChoicesOf` walks both.
   *
   * A DEPOSITION'S LAYERS HAD A GUARD OF THEIR OWN HERE AND IT IS GONE, because
   * this one is it. The hole was found on those layers and closed there first;
   * the metals are stages now, named under the catalog key the registry already
   * lists in `stageMaterials`, so the loop below walks them and the second
   * guard was the same rule written twice over one `layers` key.
   *
   * The kept list is this step's stored stages, which is retire-never-delete
   * read from the same end: a designer changing one stage's time on last
   * year's clean must not be refused because the lab withdrew the bottle since.
   */
  const storedStageChoices = paramChoicesOf(
    stepType,
    JSON.parse(source.planned_params) as Readonly<Record<string, unknown>>,
  );
  for (const catalogKey of paramChoiceCatalogsOf(stepType)) {
    const reading = readStackedChoices(
      caller,
      catalogKey,
      paramChoicesOf(stepType, parsed.data as Readonly<Record<string, unknown>>)
        .filter((answer) => answer.catalogKey === catalogKey)
        .map((answer) => answer.value),
      storedStageChoices.flatMap((answer) => {
        if (answer.catalogKey !== catalogKey) return [];
        const choice = readStoredChoice(answer.value);
        return choice === null ? [] : [choice as MaterialChoice];
      }),
    );
    if (reading.kind === "refused") {
      throw new AccountError("invalid_input", {
        stepType,
        catalogKey: reading.catalogKey,
        optionId: reading.optionId ?? "none",
      });
    }
  }

  // One statement, so a plan and a measurement sent together land together,
  // and each CASE's first operand is what keeps an absent field off the row.
  db.prepare(
    `UPDATE flow_steps
        SET planned_params = ?, planned_materials = ?, note = ?,
            actual_params = CASE WHEN ? THEN ? ELSE actual_params END,
            equipment_id = CASE WHEN ? THEN ? ELSE equipment_id END,
            measured_equipment_id = CASE WHEN ? THEN ? ELSE measured_equipment_id END
      WHERE id = ?`,
  ).run(
    JSON.stringify(parsed.data),
    JSON.stringify(materials.materials),
    draft.note,
    actual === undefined ? 0 : 1,
    actual === undefined || Object.keys(actual).length === 0 ? null : JSON.stringify(actual),
    draft.equipmentId === undefined ? 0 : 1,
    draft.equipmentId ?? null,
    draft.measuredEquipmentId === undefined ? 0 : 1,
    draft.measuredEquipmentId ?? null,
    stepId,
  );
  return stepFrom(readStepRow(db, stepId));
}

const chipNameSchema = z.string().trim().min(1).max(120);

/**
 * A note is free text, so the only things done to it are a trim and a cap. An
 * empty box becomes NULL rather than '', which keeps one representation of
 * "wrote nothing" on both sides of the column's CHECK.
 */
const noteSchema = z
  .union([z.string().max(500), z.null()])
  .transform((raw) => (raw === null || raw.trim() === "" ? null : raw.trim()));

const positionSchema = z.number().int().min(1).max(MAX_FLOW_STEPS + 1);

const stepSeenSchema = z.object({
  chipId: chipIdSchema,
  stepType: stepTypeSchema,
  createdAt: z.string().max(64),
});

/**
 * Every write this unit offers, as one discriminated union rather than
 * seventeen verbs on seventeen routes. A flow has a lifecycle, so the shapes
 * that move it along belong in one place where the dispatch below is exhaustive
 * and an eighteenth cannot be forgotten at a call site.
 *
 * A step command names only its step. The chip is a property of the row, so
 * sending it too would be a second thing the client has to get right and a
 * second thing the ownership read has to reconcile. A save and the two deletes do
 * send it, inside `seen`, as part of saying which row they were shown; StepSeen
 * says why.
 *
 * plannedParams and plannedMaterials are records of unknown here and nothing
 * more. Which schema applies depends on the stored row's step type, so this
 * layer proves only that an object arrived and setStep does the rest. A looser
 * materials shape here than "keys are catalog keys" is deliberate: the real
 * rule is narrower, it lives in readStepMaterials, and stating a weaker version
 * of it here as well would be one rule in two places.
 *
 * plannedMaterials is required rather than defaulted, because a save replaces
 * the whole object. A caller that leaves it out means "no materials", and
 * silently wiping a step's chemistry is a worse answer to an out-of-date client
 * than a 400.
 */
export const flowCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create_chip"),
    name: chipNameSchema,
    layoutId: layoutIdSchema.nullable(),
    // Required and not defaulted. A default would be this surface guessing the
    // answer again, which is the whole defect 0010 exists to delete, and a
    // client that forgot to ask should get a 400 rather than a chip quietly
    // marked self-run.
    ebeamMode: ebeamModeSchema,
    // Required and not nullable, which is where 기판 없는 칩은 없다 actually
    // becomes unrepresentable. `offersBlankChoice` takes 선택 안 함 off the box
    // and 0046's column stays nullable so an old row can still say nobody was
    // asked; this arm is the half that closes the front door, because it is the
    // one route a chip is created through. A client that forgot to ask gets a
    // 400, exactly as ebeamMode above.
    //
    // `choiceSchema` and not an id, so the typed arm reaches the column:
    // `offersTypedChoice("substrate")` is true and a designer whose substrate
    // the lab has not published answers with its name.
    substrate: choiceSchema,
  }),
  z.object({ type: z.literal("set_ebeam_mode"), chipId: chipIdSchema, ebeamMode: ebeamModeSchema }),
  z.object({ type: z.literal("rename_chip"), chipId: chipIdSchema, name: chipNameSchema }),
  // Length and count are settleTags' to refuse, after trimming and collapsing; these bounds only keep a body small.
  z.object({ type: z.literal("set_chip_tags"), chipId: chipIdSchema, tags: z.array(z.string().max(512)).max(64) }),
  // The chip's own name, on the command rather than checked in the browser and
  // sent as a boolean. lib/beta/confirm-phrase.ts says why a client-only check
  // is theatre, and a route that took `confirmed: true` would be one: the
  // command has to carry something only a caller that read the row could send.
  z.object({ type: z.literal("delete_chip"), chipId: chipIdSchema, confirmName: z.string().max(512) }),
  z.object({
    type: z.literal("add_step"),
    chipId: chipIdSchema,
    stepType: stepTypeSchema,
    atPosition: positionSchema,
  }),
  z.object({
    type: z.literal("add_commission"),
    chipId: chipIdSchema,
    atPosition: positionSchema,
  }),
  // The answers as one object rather than two fields beside the chip id,
  // because they are one value. lib/beta/recommended-flow.ts owns what a
  // designer may answer and this schema states nothing about it.
  z.object({ type: z.literal("generate_flow"), chipId: chipIdSchema, answers: recipeAnswersSchema }),
  // toPosition is a block position, which flow-blocks.ts explains. The name is
  // the command's, not the number's, because what moves is the block the named
  // step belongs to.
  z.object({ type: z.literal("move_block"), stepId: flowStepIdSchema, toPosition: positionSchema }),
  z.object({ type: z.literal("duplicate_step"), stepId: flowStepIdSchema }),
  // The name and the layout are required and have no default, like every other
  // answer this schema asks for by name. A server-derived name would be this
  // surface guessing, and it would store one language on a surface whose
  // language is a cookie; the browser builds it. A defaulted layout would be
  // the guess 0010 refuses for ebeamMode: a client that forgot to ask the
  // designer gets a 400 rather than a copy quietly drawn from no file.
  z.object({
    type: z.literal("duplicate_chip"),
    chipId: chipIdSchema,
    name: chipNameSchema,
    layoutId: layoutIdSchema.nullable(),
  }),
  // The text and not what the dialog read out of it: createChipFromFile says why.
  // Its length is checkFlowFile's to refuse, in words.
  z.object({
    type: z.literal("create_chip_from_file"),
    text: z.string(),
    name: chipNameSchema,
    layoutId: layoutIdSchema.nullable(),
    // The check's own answer. Required, so a command sent without a check makes nothing.
    fingerprint: z.string().min(1).max(128),
  }),
  // `seen` is optional here and required by the two deletes, which refuse its
  // absence as an out-of-date page. A 400 would tell the reader of one to check
  // what they entered.
  z.object({
    type: z.literal("delete_step"),
    stepId: flowStepIdSchema,
    seen: stepSeenSchema.optional(),
  }),
  z.object({
    type: z.literal("delete_commission"),
    commissionId: commissionIdSchema,
    seen: z.object({ chipId: chipIdSchema, createdAt: z.string().max(64) }).optional(),
  }),
  // The end state and not a toggle, which is what makes it idempotent: sending
  // "the frontier is 5" twice is trivially the same operation, where a press
  // that flipped a step would depend on what the last one did. It is also the
  // whole command for both directions, because a linear flow's frontier moves
  // back the same way it moves forward.
  z.object({
    type: z.literal("set_flow_progress"),
    chipId: chipIdSchema,
    doneThrough: z.number().int().min(0).max(MAX_FLOW_STEPS),
  }),
  // Unit 137. `completed` and not two command types, because closing and
  // reopening are the two answers to one column and lib/beta/flows.ts says why
  // one verb owns both. A boolean rather than a nullable stamp on the wire: the
  // moment is the server's, exactly as it is for every other `this happened`
  // column here, and a client that could name it could name one in 1970.
  //
  // `fills` is what the closing popup was given for steps that had none, written
  // with the stamp so one press is one command. Strict on both levels, so a page
  // left open across a change to this shape is refused rather than closed with
  // what it filled in silently dropped.
  z.strictObject({
    type: z.literal("set_chip_completion"),
    chipId: chipIdSchema,
    completed: z.boolean(),
    fills: z
      .array(
        z.strictObject({
          stepId: flowStepIdSchema,
          equipmentId: equipmentIdSchema.optional(),
          actualParams: z.record(z.string(), z.unknown()).optional(),
          measuredEquipmentId: equipmentIdSchema.optional(),
        }),
      )
      .max(MAX_FLOW_STEPS)
      .optional(),
  }),
  z.object({
    type: z.literal("set_step"),
    stepId: flowStepIdSchema,
    seen: stepSeenSchema.optional(),
    plannedParams: z.record(z.string(), z.unknown()),
    plannedMaterials: z.record(z.string(), z.unknown()),
    note: noteSchema,
    actualParams: z.record(z.string(), z.unknown()).optional(),
    equipmentId: equipmentIdSchema.nullable().optional(),
    measuredEquipmentId: equipmentIdSchema.nullable().optional(),
  }),
  // Unit 96. Nullable because unlinking is the same operation as linking: the
  // box offers `레이아웃 없음` first and createChip has taken that answer since
  // the chip form was written.
  z.object({
    type: z.literal("set_chip_layout"),
    chipId: chipIdSchema,
    layoutId: layoutIdSchema.nullable(),
  }),
]);

export type FlowCommand = z.infer<typeof flowCommandSchema>;

/** What a command answers with: the chip it touched and the step, when the command was about one. */
export interface FlowCommandResult {
  readonly chip: Chip;
  readonly step: FlowStep | null;
}

/**
 * The one place a validated command becomes a flow operation, so the route holds
 * no dispatch of its own, and so the one place a flow's `updated_at` is stamped.
 *
 * Every command here writes the chip it answers with, so the stamp is that
 * chip's. A refused command throws before the stamp, and a delete leaves no
 * chip to stamp.
 *
 * AFTER THE COMMAND AND NOT AROUND IT. An outer transaction would hold the
 * deletes' commits open past `unlinkRequestDocuments`, which unlinks a request
 * sheet only once its row is committed gone; wrapped, a failed outer commit
 * would leave a row pointing at a file that no longer exists. The price is a
 * stamp that a crash between the two statements could leave one edit behind.
 */
export function runFlowCommand(caller: ActiveCaller, command: FlowCommand): FlowCommandResult {
  const result = dispatchFlowCommand(caller, command);
  if (command.type !== "delete_chip") {
    getDb().prepare("UPDATE chips SET updated_at = datetime('now') WHERE id = ?").run(result.chip.id);
  }
  return result;
}

function dispatchFlowCommand(caller: ActiveCaller, command: FlowCommand): FlowCommandResult {
  switch (command.type) {
    case "create_chip":
      return {
        chip: createChip(caller, {
          name: command.name,
          layoutId: command.layoutId,
          ebeamMode: command.ebeamMode,
          substrate: createdSubstrate(caller, command.substrate),
          tags: [],
        }),
        step: null,
      };
    case "set_ebeam_mode":
      return { chip: setEbeamMode(caller, command.chipId, command.ebeamMode), step: null };
    case "rename_chip":
      return { chip: renameChip(caller, command.chipId, command.name), step: null };
    case "set_chip_tags":
      return { chip: setChipTags(caller, command.chipId, command.tags), step: null };
    case "set_chip_layout":
      return { chip: setChipLayout(caller, command.chipId, command.layoutId), step: null };
    case "delete_chip":
      return { chip: deleteChip(caller, command.chipId, command.confirmName), step: null };
    case "add_step": {
      const step = addStep(caller, command.chipId, command.stepType, command.atPosition);
      return { chip: readChipFlow(caller, command.chipId).chip, step };
    }
    case "add_commission": {
      const commissionId = addCommission(caller, command.chipId, command.atPosition);
      const flow = readChipFlow(caller, command.chipId);
      // The exposure member, because from unit 42 that is the step the designer
      // pressed. The control that reached here used to be 의뢰 공정 추가, where
      // the body's first step was the only sensible thing to open; it is now
      // 전자빔리소그래피 in the list of step types, and a press that opens a
      // different step than the one named on it is the page answering a question
      // nobody asked. The pane is the body's either way, slot picker included.
      const step =
        flow.steps.find(
          (held) => held.commissionId === commissionId && held.stepType === COMMISSION_EXPOSURE,
        ) ?? null;
      return { chip: flow.chip, step };
    }
    case "generate_flow": {
      const flow = generateFlow(caller, command.chipId, command.answers);
      // The first step, which is the chip prep, because a designer works a
      // generated flow from the top.
      return { chip: flow.chip, step: flow.steps[0] ?? null };
    }
    case "duplicate_step": {
      const step = duplicateStep(caller, command.stepId);
      return { chip: readChipFlow(caller, step.chipId).chip, step };
    }
    // No step: the result is a chip, and no step of the copy is "the" one the
    // designer pressed. The browser navigates by chip.id.
    case "duplicate_chip":
      return { chip: duplicateChip(caller, command.chipId, command.name, command.layoutId), step: null };
    case "create_chip_from_file":
      return { chip: createChipFromFile(caller, command), step: null };
    case "move_block": {
      const flow = moveBlock(caller, command.stepId, command.toPosition);
      return { chip: flow.chip, step: flow.steps.find((step) => step.id === command.stepId) ?? null };
    }
    case "delete_step": {
      const flow = deleteStep(caller, command.stepId, command.seen);
      return { chip: flow.chip, step: null };
    }
    case "delete_commission": {
      const flow = deleteCommission(caller, command.commissionId, command.seen);
      return { chip: flow.chip, step: null };
    }
    // No step, because a prefix write touches many and none of them is "the" one.
    case "set_flow_progress":
      return { chip: setFlowProgress(caller, command.chipId, command.doneThrough).chip, step: null };
    // No step: closing a flow is about the whole of it and no step of it
    // changed.
    case "set_chip_completion":
      return {
        chip: setChipCompletion(caller, command.chipId, command.completed, command.fills ?? []),
        step: null,
      };
    case "set_step": {
      const step = setStep(caller, command.stepId, {
        plannedParams: command.plannedParams,
        plannedMaterials: command.plannedMaterials,
        note: command.note,
        actualParams: command.actualParams,
        equipmentId: command.equipmentId,
        measuredEquipmentId: command.measuredEquipmentId,
      }, command.seen);
      return { chip: readChipFlow(caller, step.chipId).chip, step };
    }
  }
}
