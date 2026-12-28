import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { assertSlotEditKeepsBookings } from "./booking-guards";
import { listEquipmentOwners, type EquipmentOwner } from "./equipment-owners";
import { AccountError } from "./errors";
import { userIdSchema, type UserId } from "./ids";
import { labDateSchema, labToday } from "./lab-time";
import type { PersonNames } from "./person-name";
import { REQUIREMENT_SET_NAMES, type RequirementSetName } from "./slot-requirements";
import { isHalfHourMultiple, type SlotSchedule } from "./slot-schedule";
import {
  BEAM_CURRENTS_NA,
  SLOT_STEP_TYPES,
  STEP_TYPE_RULES,
  slotSchedule,
  type BeamCurrentNa,
  type SlotStepType,
} from "./slot-step-types";
import {
  SLOT_TIMETABLE_KEYS,
  timetableShapeFor,
  type PlacedOccurrence,
  type SlotTimetableKey,
} from "./slot-timetables";
import { asOperatorCaller, type ActiveCaller, type AdminCaller, type OperatorCaller } from "./session";

/**
 * Everything a caller may do to a 공정 슬롯, and every SQL statement against the
 * table but one.
 *
 * A 공정 슬롯 is a day of equipment time opened for one process, with the setup
 * cost already settled, that designers commission their own work into. What a
 * step type implies lives in slot-step-types.ts, which this consults rather than
 * branching on the step type itself, and whether a slot's day rations its
 * minutes lives in slot-schedule.ts.
 *
 * THE ONE EXCEPTION IS slot-placement.ts, which lays down the slots the lab's
 * standing runs call for. This file used to claim to be the only writer and the
 * claim is now narrower rather than quietly false. Two things buy the split. A
 * placed slot is nobody's act, so it has no caller to narrow and no session to
 * read, and 25 measured that reaching it through here drags next/headers into a
 * CLI's typecheck. And that module takes no draft: every value it writes comes
 * from a static registry, so there is no path through it that an operator's
 * input can reach.
 */

declare const slotIdBrand: unique symbol;
export type SlotId = number & { readonly [slotIdBrand]: true };

/**
 * The person this slot names, as a designer reads them off the card.
 *
 * `사용자들이 쉽게 연락할 수 있도록 각 슬롯 상세 정보에는 담당자의 메일을 명시하여
 * 주기.` The address is the whole point of carrying this, so it travels with
 * the name rather than being looked up a second time somewhere else.
 */
export interface SlotInCharge extends PersonNames {
  readonly userId: UserId;
  /** The account's own address. users.email is NOT NULL with a non-blank CHECK. */
  readonly email: string;
  /**
   * True once the account is retired. 0002 keeps the name and the address on
   * the row, and only one of those two still means anything: the name is who
   * ran this, and the address is a way to reach somebody who has left. The card
   * shows the first and withholds the second.
   */
  readonly retired: boolean;
}

export interface Slot {
  readonly id: SlotId;
  /**
   * Who opened it, or nobody.
   *
   * NULL MEANS THE LAB'S TIMETABLE PUT THIS HERE and no person did. 0025 made
   * the column nullable and paired it to `placedBy` below, so exactly one of
   * the two is ever set and a reader can answer "whose promise is this" from
   * either one.
   */
  readonly openedBy: UserId | null;
  /** The person who opened it, resolved for whichever language the reader chose, or nothing for a placed slot. A retired account keeps its name. */
  readonly openedByNames: PersonNames | null;
  /** True when the reader is the opener, which is what earns the edit and close controls on a hand-opened slot. Never true of a placed one. */
  readonly openedByMe: boolean;
  /**
   * The standing run that placed this slot, or null for one a person opened.
   *
   * IT IS ALSO THE ONLY THING THAT SAYS LP OR PE. Both oxide runs place a `cvd`
   * slot, so the step type cannot tell them apart and the timetable's own label
   * is what the card names. slot-timetables.ts holds the labels.
   */
  readonly placedBy: SlotTimetableKey | null;
  /**
   * The lab-local date the timetable was speaking about, or null for a slot a
   * person opened.
   *
   * PAIRED WITH placedBy ABOVE, which 0025 makes a schema fact: both columns or
   * neither, so these two fields are null together or set together.
   *
   * IT IS NOT WHEN THE SLOT IS. An operator may move a placed slot's own date
   * and 0025 leaves this one where it was on purpose, because it is the
   * occurrence's identity rather than its schedule. That is exactly why the
   * deferral reads it: `다음번 런` is the next occurrence of the run, which is
   * the next identity along, and not the next slot by clock time.
   */
  readonly placedForDate: string | null;
  /**
   * The 담당자 of the machine this slot runs on, which is not the opener.
   *
   * NULL IS A REAL STATE AND NOT A MISSING VALUE. Every slot stored before
   * 0024 has nobody named, and so does any e-beam slot opened before the
   * operator picks among the several people named for that machine. The card
   * says so in words rather than falling back to opened_by, which would be the
   * page asserting something nobody decided.
   */
  readonly owner: SlotInCharge | null;
  /**
   * What this reader may do to this slot, decided here so the page offers
   * exactly what the route will accept. Editing restates what the lab will run
   * and so needs the grant; closing only withdraws the statement and does not.
   */
  readonly canEdit: boolean;
  readonly canClose: boolean;
  /**
   * Whether this reader may move this slot's commitments to the next occurrence
   * of its own standing run.
   *
   * A PLACED SLOT ONLY, because `다음번 런` is a fact a timetable has and a
   * hand-opened slot does not: there is no later occurrence of a window one
   * person opened once, so the gesture has nowhere to move the work to.
   *
   * THE GRANT, AND NOT THE ADMIN'S WIDER CLOSE REACH. Closing exists for the
   * admin because a suspended operator's windows need withdrawing, and a
   * deferral is not that: it commits other designers' work to a run of the lab's
   * that nobody has yet stood at, which is the thing the grant gates.
   *
   * OPEN OR CLOSED, DELIBERATELY, which is the one way this differs from canEdit
   * and canClose above. `장비에 문제가 생겼을 경우` the operator closes the broken
   * window and then moves the work out of it, in that order, so reading closed_at
   * here would take the control away at exactly the moment it is wanted.
   */
  readonly canDefer: boolean;
  readonly stepType: SlotStepType;
  /**
   * Which day this slot is, and whether that day rations minutes. Narrow it
   * before asking about minutes: an unrationed day has none to ask about, which
   * is the whole point of the union. The day itself is on both members, so
   * `schedule.onDate` needs no narrowing.
   */
  readonly schedule: SlotSchedule;
  readonly beamCurrentNa: BeamCurrentNa | null;
  /**
   * How many times the column is loaded on this day, or nobody's answer.
   *
   * Null on every e-beam slot opened before 0025 and on any whose operator left
   * the box empty, which the column allows on purpose. The unit that counts
   * chips against this figure is the one that decides what a null means to it.
   */
  readonly ebeamLoadingCount: number | null;
  /** A note the operator passes to whoever commissions into this slot, shown exactly as typed. Never parsed. */
  readonly operatorMemo: string | null;
  readonly requirementSet: RequirementSetName | null;
  readonly closedAt: string | null;
  readonly createdAt: string;
}

export const slotIdSchema: z.ZodType<SlotId> = z
  .number()
  .int()
  .positive()
  .transform((value) => value as SlotId);

interface SlotRow {
  id: number;
  opened_by: number | null;
  /** NULL together with opened_by, because the join that resolves it is now a LEFT JOIN. */
  display_name: string | null;
  display_name_en: string | null;
  in_charge_user_id: number | null;
  in_charge_display_name: string | null;
  in_charge_display_name_en: string | null;
  in_charge_email: string | null;
  in_charge_status: string | null;
  step_type: string;
  duration_minutes: number | null;
  /** NOT NULL since 0043, on every row of either shape. scheduleFrom reads it without asking. */
  on_date: string;
  beam_current_na: number | null;
  ebeam_loading_count: number | null;
  operator_memo: string | null;
  requirement_set: string | null;
  closed_at: string | null;
  created_at: string;
  placed_by_timetable: string | null;
  placed_for_date: string | null;
}

/**
 * Joined on users.id with no status filter, which 0002 requires of every
 * attribution join: an operator the lab has since retired keeps their name, and
 * filtering on status here would make their slots render with nobody on them.
 *
 * Both joins follow that rule, and the owner's is LEFT because its column is
 * nullable by design. `o.status` is selected rather than filtered on for the
 * same reason: a retired 담당자 keeps their name on the slot, and the status is
 * what tells the card to stop offering their address as a way to reach anybody.
 *
 * THE OPENER'S JOIN IS LEFT TOO, SINCE 0025, AND THAT CHANGE IS NOT COSMETIC.
 * A placed slot has no opener, so an inner join on opened_by dropped every one
 * of them from every listing on this surface while every test, type and CHECK
 * stayed green. It is the sharpest failure mode this unit had, and
 * slots.test.ts holds it by reading a placed slot out of the designers'
 * listing rather than by asserting the word LEFT.
 */
const SELECT_SLOTS = `
  SELECT s.id, s.opened_by, s.step_type, s.duration_minutes,
         s.on_date, s.beam_current_na, s.ebeam_loading_count, s.operator_memo,
         s.requirement_set, s.closed_at, s.created_at, s.in_charge_user_id,
         s.placed_by_timetable, s.placed_for_date,
         u.display_name, u.display_name_en,
         o.display_name    AS in_charge_display_name,
         o.display_name_en AS in_charge_display_name_en,
         o.email           AS in_charge_email,
         o.status          AS in_charge_status
    FROM slots s
    LEFT JOIN users u ON u.id = s.opened_by
    LEFT JOIN users o ON o.id = s.in_charge_user_id`;

const stepTypeSchema = z.enum(SLOT_STEP_TYPES);
const requirementSetSchema = z.enum(REQUIREMENT_SET_NAMES);
const beamCurrentSchema = z.literal(BEAM_CURRENTS_NA);

/**
 * The two scheduling columns read back as the one fact they are.
 *
 * The step type decides which member this is, through the registry, and the
 * row's columns are checked against that rather than trusted. 0043's pairing
 * makes a disagreement unrepresentable, so the throw is reachable only by a row
 * that CHECK could not have accepted. It throws rather than filling the gap with
 * a zero, because a rationed day with no minutes would render as a slot that has
 * nothing left.
 *
 * THE DAY IS NOT CHECKED, because there is nothing left to check: `on_date` is
 * NOT NULL on every row since 0043, so both members read it off the row with no
 * question asked. This function used to need two guards and a conversion, and
 * the conversion is the one this file is glad to be rid of.
 */
function scheduleFrom(row: SlotRow, stepType: SlotStepType): SlotSchedule {
  if (slotSchedule(stepType) === "rationed") {
    if (row.duration_minutes === null) {
      throw new AccountError("internal", { slotId: row.id, stepType });
    }
    return { kind: "rationed", onDate: row.on_date, durationMinutes: row.duration_minutes };
  }
  return { kind: "unrationed", onDate: row.on_date };
}

/**
 * The owner half of a row, as one value or as nothing.
 *
 * The four joined columns are NULL together or present together, because the
 * foreign key means a named id always has a users row behind it. Reached with
 * only some of them, this throws rather than rendering an empty name, which is
 * the same answer scheduleFrom above gives to the same kind of impossibility.
 */
function inChargeFrom(row: SlotRow): SlotInCharge | null {
  if (row.in_charge_user_id === null) return null;
  if (row.in_charge_display_name === null || row.in_charge_email === null) {
    throw new AccountError("internal", { slotId: row.id, inChargeUserId: row.in_charge_user_id });
  }
  return {
    userId: row.in_charge_user_id as UserId,
    displayName: row.in_charge_display_name,
    displayNameEn: row.in_charge_display_name_en,
    email: row.in_charge_email,
    retired: row.in_charge_status === "deleted",
  };
}

/**
 * The opener half of a row, as one value or as nothing.
 *
 * The two columns are NULL together or present together, because the foreign key
 * means an id always has a users row behind it and 0025's pairing means a placed
 * slot has no id here at all. Reached with only one of them, this throws rather
 * than rendering an empty name, which is the answer scheduleFrom and inChargeFrom
 * give to the same kind of impossibility.
 */
function openedByFrom(row: SlotRow): PersonNames | null {
  if (row.opened_by === null) return null;
  if (row.display_name === null) {
    throw new AccountError("internal", { slotId: row.id, openedBy: row.opened_by });
  }
  return { displayName: row.display_name, displayNameEn: row.display_name_en };
}

/**
 * The timetable a row names, as a key this build knows.
 *
 * A key the build has never heard of throws rather than reading as "nobody
 * placed this", which is the one wrong answer available: it would make a placed
 * slot look hand-opened, and the pairing CHECK would then disagree with the type
 * about whether it has an opener. It is reachable only by rolling the code back
 * past a timetable the database already holds rows for.
 */
function placedByFrom(row: SlotRow): SlotTimetableKey | null {
  if (row.placed_by_timetable === null) return null;
  const timetable = timetableShapeFor(row.placed_by_timetable);
  if (timetable === null) {
    throw new AccountError("internal", { slotId: row.id, placedBy: row.placed_by_timetable });
  }
  return timetable.key;
}

function slotFrom(row: SlotRow, caller: ActiveCaller): Slot {
  // A stored row is external data like any other. Parsed rather than cast, so a
  // step type or a beam current the CHECKs could not have allowed fails here
  // instead of reaching a page as a typed value and breaking it at render time.
  const stepType = stepTypeSchema.parse(row.step_type);
  const placedBy = placedByFrom(row);
  /**
   * WHOSE SLOT THIS IS, WHICH A PLACED SLOT ANSWERS DIFFERENTLY.
   *
   * A hand-opened slot is one person's promise about equipment they are standing
   * at, so the opener is the only operator who may restate it, and that rule is
   * unchanged. A placed slot is nobody's promise: the lab's standing timetable
   * put it there, so `공정 관리자들은 슬롯 수정에서 이 담당자를 변경할 수 있게 해,
   * 담당자가 부재한 경우엔 다른 담당자를 지정할 수 있도록 함` is a sentence about
   * every 공정 관리자 rather than about one of them. Left on the opener-only
   * rule, a placed slot would have been editable by nobody at all, which is the
   * owner's requirement failing silently rather than loudly.
   */
  const mine = row.opened_by === caller.userId;
  const placed = placedBy !== null;
  return {
    id: row.id as SlotId,
    openedBy: row.opened_by === null ? null : (row.opened_by as UserId),
    openedByNames: openedByFrom(row),
    openedByMe: mine,
    placedBy,
    placedForDate: row.placed_for_date,
    owner: inChargeFrom(row),
    canEdit: (mine || placed) && caller.isSlotOperator && row.closed_at === null,
    // The admin keeps the close on anything, for the reason readSlotToClose
    // gives. A placed slot adds the grant holders, because withdrawing the lab's
    // own standing offer is lab business and there is no opener to ask.
    canClose:
      (mine || caller.office === "admin" || (placed && caller.isSlotOperator)) &&
      row.closed_at === null,
    canDefer: placed && caller.isSlotOperator,
    stepType,
    schedule: scheduleFrom(row, stepType),
    beamCurrentNa: row.beam_current_na === null ? null : beamCurrentSchema.parse(row.beam_current_na),
    ebeamLoadingCount: row.ebeam_loading_count,
    operatorMemo: row.operator_memo,
    requirementSet: row.requirement_set === null ? null : requirementSetSchema.parse(row.requirement_set),
    closedAt: row.closed_at,
    createdAt: row.created_at,
  };
}

/**
 * Proof that one named person has to run one named slot.
 *
 * It carries the slot rather than branding the caller, so the value states its
 * own subject. A brand on ActiveCaller could say only that its holder runs some
 * slot, which left every consumer to establish which one in prose.
 */
export interface SlotRunner {
  readonly userId: UserId;
  readonly slotId: SlotId;
}

/**
 * WHETHER THIS CALLER IS THE PERSON WHO HAS TO RUN THIS SLOT, which is the one
 * place that question is answered.
 *
 * `의뢰받은 공정만 해당함. 의뢰받지 않은 타 공정 플로우는 볼 수 없음.` A
 * commission is somebody's unpublished work, so the reader who may open it is
 * the one who has to prepare the run, and that is a fact about this slot rather
 * than about holding a grant.
 *
 * BOTH COLUMNS, BECAUSE EACH COVERS THE OTHER'S NULL, and neither alone states
 * the rule.
 *
 * in_charge_user_id is the 담당자, which 0024 defines as the person `who is
 * standing at the machine and has to`, and it is the arm that answers for a
 * slot the timetable placed: those have no opener at all, so a rule written on
 * opened_by alone would lock the named person out of the runs they are required
 * to do.
 *
 * opened_by answers for the slot nobody has been named on, which is every slot
 * stored before 0024 and any window whose operator has not yet picked among the
 * several people named for that machine. Without this arm a hand-opened window
 * would be readable by nobody until somebody remembered to fill a box, which is
 * the owner's requirement failing silently rather than loudly.
 *
 * IT READS NEITHER THE GRANT NOR equipment_owners. Not the grant, because the
 * 담당자 is by definition the person who must run the slot and requiring the
 * grant on top would refuse the feature to its own subject; openSlot takes an
 * OperatorCaller, so the opener arm is grant-backed in any case. Not
 * equipment_owners, because 0024 is explicit that the table confers a name and
 * an address and never authority. What this reads is a per-slot naming a 공정
 * 관리자 made through the edit form, which is an act of delegation about one run
 * rather than membership of a roster.
 *
 * A TIMETABLE-PLACED SLOT WITH NOBODY NAMED IS READABLE BY NOBODY, deliberately.
 * Both columns are null there, so no commission in it has been received by
 * anyone yet, and the operator who takes the run names themselves on it first.
 *
 * It takes three fields rather than a Slot because `openedByMe` is the answer
 * slotFrom resolved for whoever read the row, and this is asked about a caller
 * that need not be the same person. Out of reach here, it cannot be the field
 * somebody compares.
 */
export function asSlotRunner(
  slot: Pick<Slot, "id" | "openedBy" | "owner">,
  caller: ActiveCaller,
): SlotRunner | null {
  const named = slot.owner !== null && slot.owner.userId === caller.userId;
  const opened = slot.openedBy !== null && slot.openedBy === caller.userId;
  return named || opened ? { userId: caller.userId, slotId: slot.id } : null;
}

/**
 * Soonest day first, and within a day the order the lab opened them in.
 *
 * STILL IN TYPESCRIPT RATHER THAN IN AN ORDER BY, and for a weaker reason than
 * before, which is worth saying plainly so the next reader can take the decision
 * again. It used to be here because a single SQL sort cannot compare a stored
 * UTC instant against a lab-local calendar date without writing the lab's offset
 * into the query. Both members now hold a `YYYY-MM-DD`, so `ORDER BY s.on_date,
 * s.id` would give exactly this order. It stays because this is the comparator
 * three callers' lists are sorted by after `slotFrom` has already run, and
 * moving it into SQL would put the rule in three query strings instead of one
 * function.
 *
 * THE TIE IS THE SLOT'S OWN ID AND THAT IS NOW THE WHOLE OF A DAY'S ORDER, where
 * the hour used to separate two slots before the id was ever reached. Nothing is
 * lost that a reader could see: `이빔도 실제 장비 사용 시각까지는 슬롯에 보여주지
 * 말자` had already taken the hour off the card, so a listing sorted by it was
 * ordering cards by a figure nobody could read, and two 180-minute windows on one
 * Monday looked arbitrary either way. The id is at least the order the lab opened
 * them in, it is stable across reads, and it is the same tiebreak
 * `laterOccurrencesOf` and slot-naming.ts's own ladder already fall back to.
 */
function soonestFirst(left: Slot, right: Slot): number {
  const a = left.schedule.onDate;
  const b = right.schedule.onDate;
  return a === b ? left.id - right.id : a < b ? -1 : 1;
}

/**
 * Whether a slot is still a run at all, which is now one question because a slot
 * is now one shape.
 *
 * A SLOT IS A RUN FOR THE WHOLE OF ITS DAY, AND THIS IS THE DEFECT UNIT 148 WAS
 * FOR. The cut had a second arm that measured an e-beam window against its own
 * end instant, `datetime(starts_at, '+' || duration_minutes || ' minutes') > ?`,
 * so a 30-minute slot opened for a morning stopped being offered half an hour
 * later. Measured in production: a slot opened for 10:00 in the lab vanished
 * from the designers' listing at 10:30 and stayed gone for the rest of a day the
 * lab was running, and because `이빔도 실제 장비 사용 시각까지는 슬롯에 보여주지
 * 말자` had taken the hour off the card there was nothing on the screen to say
 * why. The hour was never a decision anybody made, so the arm was cutting the
 * day short on the strength of a number nobody chose. Both arms always agreed
 * about the only thing the lab decides, which is the day, so dropping the
 * invented one leaves the rule the surface always meant: a slot is an offer
 * until its day has passed, because the day somebody is standing at the machine
 * is the day that matters.
 *
 * ONE FRAGMENT BECAUSE TWO READERS ASK IT, which is SELECT_SLOTS' own argument.
 * listOpenSlots below asks it of every slot a designer may pick, and
 * laterOccurrencesOf asks it of a run the lab is about to move work into, and
 * those two have to agree: a second copy of this clause is a place for one of
 * them to start offering a day the other has stopped drawing. It carries one
 * bound parameter now rather than two, so every caller binds the lab's today as
 * its last.
 *
 * THE LAB'S TODAY COMES FROM THE CALLER, for the reason labToday gives: the
 * offset is read from the zone database rather than written into the query. It
 * is also the only clock in this read now. The window arm used to ask SQLite for
 * the time while this one asked JavaScript for the date, which is two clocks
 * nothing could move together, and lab-time.ts carried a `storedNow` whose whole
 * job was to close that gap. One clock needs no such function and it is gone.
 */
const STILL_A_RUN = `s.on_date >= ?`;

/**
 * Every slot a designer can still commission into, soonest first.
 *
 * Open and not yet gone, which together are what make a slot an offer rather
 * than a record. STILL_A_RUN above is the second half and argues its cut.
 *
 * 0043's `idx_slots_open` is `(closed_at, on_date)`, which is this WHERE whole.
 */
/**
 * Every window of a machine on a day, whether the lab still offers it or not.
 *
 * WHAT A STANDING BOOKING'S LINE HAS TO BE NAMED APART FROM, WHICH IS D317.
 * `bookedWindowOf` was handed `listOpenSlots` as the rows its window is read
 * apart from, and a window the lab has closed is not in that list. Close both
 * e-beam windows of one day and each booking's line is then built from a list
 * of one: the facts no longer collide, `uniqueNames` never climbs, and the
 * current F19 put on the line is gone from both. Two bookings, one sentence,
 * which is the defect F19 was.
 *
 * SO THE STABLE SET IS THE DAY AND NOT THE OFFER. Two windows can only be read
 * alike if they agree on every fact, and the date is one of those facts, so a
 * window on another day cannot collide with this one however many there are.
 * Narrowing the neighbours to one day therefore changes no name that was right
 * and fixes the one that was not. Measured: the e-beam pair of one day climbs to
 * the current with this list and does not with `listOpenSlots` once both are
 * closed.
 *
 * NO `STILL_A_RUN` AND NO `closed_at IS NULL`, which is the whole difference
 * from `listOpenSlots` and is deliberate. A designer reading their own standing
 * booking is reading history as often as an offer, and `betaBookClosedButHeld`
 * is the panel's own word for exactly that state. A list that drops the rows a
 * reader may be looking at is a list that cannot name them apart.
 *
 * ONE STATEMENT FOR EVERY DAY A CHIP'S BOOKINGS SIT ON, rather than one per
 * booking. The caller holds a handful of held windows and asks once; the days
 * are deduplicated before the query so a chip holding eight bookings into two
 * runs spends two pairs of parameters rather than sixteen.
 */
export function windowsOnDays(
  caller: ActiveCaller,
  days: readonly { readonly stepType: string; readonly onDate: string }[],
): Slot[] {
  const seen = new Map<string, { stepType: string; onDate: string }>();
  for (const day of days) seen.set(`${day.stepType}\u0000${day.onDate}`, day);
  const wanted = [...seen.values()];
  if (wanted.length === 0) return [];
  const rows = getDb()
    .prepare(
      `${SELECT_SLOTS}
        WHERE ${wanted.map(() => "(s.step_type = ? AND s.on_date = ?)").join(" OR ")}`,
    )
    .all(...wanted.flatMap((day) => [day.stepType, day.onDate])) as SlotRow[];
  return rows.map((row) => slotFrom(row, caller)).sort(soonestFirst);
}

export function listOpenSlots(caller: ActiveCaller): Slot[] {
  const rows = getDb()
    .prepare(
      `${SELECT_SLOTS}
        WHERE s.closed_at IS NULL
          AND ${STILL_A_RUN}`,
    )
    .all(labToday()) as SlotRow[];
  return rows.map((row) => slotFrom(row, caller)).sort(soonestFirst);
}

/**
 * Every occurrence a standing run has already put on the calendar and that the
 * lab has not dealt with, by run.
 *
 * WHAT IT IS FOR. `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.` Changing a
 * run's schedule moves nothing already placed, so the form that changes it has
 * to say what an edit leaves behind. strandedOccurrences and staleOccurrences
 * are the two arithmetics that decide it, and this is the only thing that reads
 * the rows.
 *
 * IT CARRIES EACH SLOT'S OWN VALUES AND NOT ONLY ITS DATE, which is the half
 * this query was first written without. An edit to a run's allowance, current or
 * loading count moves no date, so every occurrence keeps its row and the
 * placer's insert for it is refused as a duplicate: nothing on the calendar
 * changes and the slots now disagree with the run that placed them. A date is
 * not enough to see that, so the slot's three values and its id come along and
 * slot-timetables.ts's SlotRunValues says why those are exactly the three.
 *
 * THERE IS NO CLOCK TIME TO RECONCILE ANY MORE. This query used to turn a
 * window's stored UTC start into the lab-local `HH:MM` a schedule's `time_of_day`
 * held, because comparing the two raw would have reported every window as
 * disagreeing. 0043 drops both columns, so the conversion and the field it fed
 * are gone together.
 *
 * OPEN AND STILL AHEAD, which is the cut that makes the number actionable rather
 * than merely true. A closed occurrence is one an operator has already decided
 * about, with `슬롯 닫기` the instrument for exactly this, and a past one is a day
 * that has happened. A reschedule cannot strand either, and counting them would
 * report a pile of work nobody has to do. `placed_for_date >= today` rather than
 * STILL_A_RUN's two arms, because this is about the occurrence's own identity,
 * which does not move when an operator shifts the slot's time.
 *
 * It groups on the slot and not on the occurrence. 0025's unique index already
 * means one placed slot per run per date, so the grouping is per occurrence by
 * construction and the LEFT JOIN cannot double a date.
 *
 * The caller is a parameter and is not a check, exactly as it is for
 * listInChargeCandidates: every placed slot is on the month any signed-in
 * designer reads, so there is nothing here to withhold, and the page decides
 * which readers it bothers to make this for.
 */
export function listPlacedOccurrences(
  caller: ActiveCaller,
): Readonly<Record<SlotTimetableKey, readonly PlacedOccurrence[]>> {
  void caller;
  const rows = getDb()
    .prepare(
      `SELECT s.id                   AS slot_id,
              s.placed_by_timetable  AS timetable,
              s.placed_for_date      AS placed_for_date,
              s.duration_minutes     AS duration_minutes,
              s.beam_current_na      AS beam_current_na,
              s.ebeam_loading_count  AS ebeam_loading_count,
              count(b.id)            AS bookings
         FROM slots s
         LEFT JOIN bookings b ON b.slot_id = s.id
        WHERE s.placed_by_timetable IS NOT NULL
          AND s.closed_at IS NULL
          AND s.placed_for_date >= ?
        GROUP BY s.id
        ORDER BY s.placed_for_date`,
    )
    .all(labToday()) as {
    slot_id: number;
    timetable: string;
    placed_for_date: string;
    duration_minutes: number | null;
    beam_current_na: number | null;
    ebeam_loading_count: number | null;
    bookings: number;
  }[];

  const byRun = Object.fromEntries(SLOT_TIMETABLE_KEYS.map((key) => [key, [] as PlacedOccurrence[]])) as
    Record<SlotTimetableKey, PlacedOccurrence[]>;
  for (const row of rows) {
    // Parsed rather than cast, for placedByFrom's reason: a key this build has
    // never heard of would otherwise index the record to undefined and the page
    // would fail at render time rather than here.
    const timetable = timetableShapeFor(row.timetable);
    if (timetable === null) {
      throw new AccountError("internal", { placedBy: row.timetable });
    }
    byRun[timetable.key].push({
      slotId: row.slot_id,
      placedForDate: row.placed_for_date,
      bookings: row.bookings,
      values: {
        durationMinutes: row.duration_minutes,
        beamCurrentNa: row.beam_current_na === null ? null : beamCurrentSchema.parse(row.beam_current_na),
        ebeamLoadingCount: row.ebeam_loading_count,
      },
    });
  }
  return byRun;
}

/**
 * The closed slots this reader is answerable for, most recently closed first.
 * Closed slots are a record rather than an offer, so they are not mixed into the
 * listing above.
 *
 * THEIR OWN, PLUS EVERY PLACED ONE IF THEY HOLD THE GRANT. The first half is
 * unchanged: a hand-opened slot is one person's promise and its record is their
 * business. A placed slot is the lab's, and if a closed one appeared on nobody's
 * screen then closing it would be the one act on this surface that leaves no
 * trace a person can find -- an operator who closed a Friday run by mistake
 * would have nothing to look at. The 공정 관리자 who could close it is the one
 * who can see it.
 *
 * NOTHING RENDERS IT NOW. 내가 닫은 공정 슬롯을 보여 줄 필요는 없을것같음 took the
 * archive off /slots, so the paragraph above states the grant this query
 * enforces and no longer describes a screen anybody can reach. The trace it
 * argues for is gone until something renders this again, which is the owner's
 * call rather than an oversight here.
 */
export function listClosedSlotsFor(caller: ActiveCaller): Slot[] {
  const rows = getDb()
    .prepare(
      `${SELECT_SLOTS}
        WHERE s.closed_at IS NOT NULL
          AND (s.opened_by = ? OR (s.placed_by_timetable IS NOT NULL AND ?))
        ORDER BY s.closed_at DESC, s.id DESC`,
    )
    .all(caller.userId, caller.isSlotOperator ? 1 : 0) as SlotRow[];
  return rows.map((row) => slotFrom(row, caller));
}

/**
 * One slot, as the operator's form states it. Edit takes the same shape as
 * open, deliberately, so an edit cannot reach a state opening could not: there
 * is one consistency check below and both callers go through it.
 */
export interface SlotDraft {
  readonly stepType: SlotStepType;
  readonly schedule: SlotSchedule;
  readonly beamCurrentNa: BeamCurrentNa | null;
  /** `로딩 횟수는 공정 관리자가 슬롯을 열 때 설정 가능하게.` Null is the operator leaving the box empty, which the column allows. */
  readonly ebeamLoadingCount: number | null;
  readonly operatorMemo: string | null;
  readonly requirementSet: RequirementSetName | null;
  /**
   * Who the operator is naming, which is a stated field like every other one
   * here. `공정 관리자들은 슬롯 수정에서 이 담당자를 변경할 수 있게 해, 담당자가
   * 부재한 경우엔 다른 담당자를 지정할 수 있도록 함.` null is the form saying
   * nobody, not the form saying nothing.
   */
  readonly inChargeUserId: UserId | null;
}

/**
 * THE HALF-HOUR RULE, AT THE BOUNDARY. `사용시간은 30분단위로 조정.`
 *
 * THIS IS THE LAYER THAT ANSWERS A REQUEST, so this is where the rule is
 * actually enforced and where the operator reads a sentence about it. The form's
 * `step` attribute above it is a convenience that stops a browser offering an
 * off-grid value; 0043's CHECK below it is the backstop for the route that never
 * calls this, which by 0006's own standard is the route that will exist.
 *
 * THERE IS NO START TO BE ON THE GRID ANY MORE. `시작: 시간을 30분단위로 가자`
 * was a rule about a box that no longer exists, so the conversion that turned the
 * operator's wall clock into stored UTC on the way in has gone with it, and so
 * has the refusal that kept that instant on the half hour. The grid now applies
 * to one value, which is the allowance, and 가용시간 is the figure the owner
 * asked to be adjustable in half hours.
 */
const rationedDraftSchema = z.object({
  kind: z.literal("rationed"),
  onDate: labDateSchema,
  durationMinutes: z.number().int().refine(isHalfHourMultiple, {
    error: "a day's available time has to be a whole number of half hours",
  }),
});

const unrationedDraftSchema = z.object({ kind: z.literal("unrationed"), onDate: labDateSchema });

const scheduleSchema = z.discriminatedUnion("kind", [rationedDraftSchema, unrationedDraftSchema]);

const draftShape = {
  stepType: stepTypeSchema,
  schedule: scheduleSchema,
  beamCurrentNa: beamCurrentSchema.nullable(),
  /**
   * Free text, so the only things done to it are a trim and a cap. An empty box
   * becomes NULL rather than '', which keeps one representation of "said
   * nothing" on both sides of the column's CHECK.
   */
  operatorMemo: z
    .union([z.string().max(2000), z.null()])
    .transform((raw) => (raw === null || raw.trim() === "" ? null : raw.trim())),
  requirementSet: requirementSetSchema.nullable(),
};

/**
 * An account id, or nobody. WHICH ids are acceptable is a question about rows
 * rather than about shape, so it is asked at the write below and not here.
 *
 * THE ONE FIELD THE TWO ARMS DO NOT SPELL THE SAME WAY, and the asymmetry is
 * the point rather than an oversight. Opening states a slot that did not exist
 * a moment ago, where a caller saying nothing about the 담당자 and a caller
 * saying nobody are the same answer. Editing restates a slot somebody is
 * already reading, where the two are not: a caller that left the field out of
 * an edit about the window's length would clear a name they never touched, and
 * silently. So open defaults and edit insists.
 *
 * It does not reopen what the comment above the union says. An edit still
 * cannot reach a state opening could not, because every value this accepts on
 * one arm it accepts on the other.
 */
const inChargeField = userIdSchema.nullable();

/**
 * How many times the column gets loaded, or nobody's answer.
 *
 * NO CEILING, which is 0006's argument for the beam current before the owner
 * closed that set: the operator is the person who knows how many times they
 * will reload, and a limit invented here would refuse a correct value on the day
 * somebody needs it. The owner has named a default and not a set.
 *
 * It takes the same two arms as inChargeField above, for the same reason that
 * comment gives: an open that says nothing and an open that says nobody are one
 * answer, and an edit that leaves the field out would clear a figure the
 * operator never touched.
 */
const loadingCountField = z.number().int().positive().nullable();

/**
 * Open, edit and close as one discriminated union rather than three verbs. A
 * slot has a lifecycle, so the shapes that move it along belong in one place
 * where the handler's switch is exhaustive and a fourth cannot be forgotten at
 * a call site.
 */
export const slotCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("open"),
    ...draftShape,
    inChargeUserId: inChargeField.default(null),
    ebeamLoadingCount: loadingCountField.default(null),
  }),
  z.object({
    type: z.literal("edit"),
    slotId: slotIdSchema,
    ...draftShape,
    inChargeUserId: inChargeField,
    ebeamLoadingCount: loadingCountField,
  }),
  z.object({ type: z.literal("close"), slotId: slotIdSchema }),
]);

export type SlotCommand = z.infer<typeof slotCommandSchema>;

/**
 * The cross-field rules, which zod cannot state field by field. The column's
 * CHECKs hold all of these too and are the backstop for a route that never
 * calls this.
 *
 * NOT ONE OF THEM IS REACHABLE FROM A CORRECTLY RENDERED FORM, so each throws
 * invalid_input and none gets a sentence of its own. lib/beta/client.ts keeps
 * the code and discards the detail, so the form says "check the values you
 * entered" and names no field. A caller that is not this form is the only way
 * to reach one.
 *
 * STEP_TYPE_RULES is the only source of truth here, so the registry, the form
 * and the database agree by construction rather than by three people
 * remembering the same thing.
 */
function assertDraftConsistent(draft: SlotDraft): void {
  const rule = STEP_TYPE_RULES[draft.stepType];

  // Whether the day rations is the step type's answer, never the caller's. A CVD
  // draft carrying an allowance and an e-beam draft carrying none are both
  // refused here, and 0043's pairing CHECK refuses them again.
  if (rule.schedule !== draft.schedule.kind) {
    throw new AccountError("invalid_input", { stepType: draft.stepType, schedule: draft.schedule.kind });
  }

  if ((rule.beamCurrent === "required") !== (draft.beamCurrentNa !== null)) {
    throw new AccountError("invalid_input", { stepType: draft.stepType, beamCurrent: rule.beamCurrent });
  }

  // One-way, where the beam current above is a biconditional, and the registry
  // field says why: a step type that takes no loading count may not carry one,
  // and one that does may still have nobody's answer.
  if (draft.ebeamLoadingCount !== null && rule.loadingCount !== "settable") {
    throw new AccountError("invalid_input", {
      stepType: draft.stepType,
      loadingCount: rule.loadingCount,
    });
  }
  if (draft.requirementSet !== null && !rule.requirementSets.includes(draft.requirementSet)) {
    throw new AccountError("invalid_input", {
      stepType: draft.stepType,
      requirementSet: draft.requirementSet,
    });
  }
}

/**
 * Who a slot may name, which the draft's own shape cannot say.
 *
 * The pool is everybody the admin has named for a machine, rather than only
 * the holders of this slot's own machine. Oxide deposition and dicing hold one
 * person each, so a pool of one would mean the cover an absent 담당자 needs is
 * the one thing it could never offer, and `담당자가 부재한 경우엔 다른 담당자를
 * 지정할 수 있도록 함` is the sentence this exists for.
 *
 * An unchanged owner is always acceptable, even when that person is no longer
 * in the pool. The admin can take somebody's machine off them, or retire them,
 * while an operator has this slot's form open, and an edit about the window's
 * length must not quietly clear a name the operator never touched.
 */
function assertInChargeNamable(db: Database.Database, draft: SlotDraft, current: Slot | null): void {
  if (draft.inChargeUserId === null) return;
  if (current?.owner?.userId === draft.inChargeUserId) return;
  if (listEquipmentOwners(db).some((owner) => owner.userId === draft.inChargeUserId)) return;
  throw new AccountError("invalid_input", { inChargeUserId: draft.inChargeUserId });
}

/**
 * Everybody a slot's form may offer.
 *
 * THE CALLER IS NOT A CHECK HERE, which is the opposite of what listAccounts
 * does with the same `void` idiom. There an AdminCaller has no constructor
 * outside session.ts, so the parameter is the office; here an ActiveCaller is
 * what every signed-in reader already holds, and taking one asks for nothing
 * beyond being signed in. It is the parameter rather than nothing because a
 * read of the lab's roster is a read by somebody, and the page decides which
 * readers it bothers to make it for.
 *
 * Here rather than on the page, because the page would then be the second place
 * that knows a slot's 담당자 comes from this list, and the write above is the
 * first.
 */
export function listInChargeCandidates(caller: ActiveCaller): readonly EquipmentOwner[] {
  void caller;
  return listEquipmentOwners(getDb());
}

/**
 * The minutes this day gives, or nothing for a day that rations none, which is
 * the one column a schedule's two members disagree about.
 *
 * It was `columnsOf` and returned three columns, because a slot's day lived in
 * one of two places depending on which member it was. Both members carry
 * `onDate` now, so the statements below write `schedule.onDate` directly and this
 * is what is left: one decision, in one place, for the one value that varies.
 */
function rationedMinutesOf(schedule: SlotSchedule): number | null {
  return schedule.kind === "rationed" ? schedule.durationMinutes : null;
}

function readSlot(db: Database.Database, caller: ActiveCaller, id: SlotId): Slot {
  const row = db.prepare(`${SELECT_SLOTS} WHERE s.id = ?`).get(id) as SlotRow | undefined;
  if (!row) throw new AccountError("not_found");
  return slotFrom(row, caller);
}

/**
 * One slot a designer has named, for the booking boundary to judge.
 *
 * Any slot, open or closed, rather than only the ones listOpenSlots offers. A
 * closed slot is not a hidden slot: a designer may still be holding a booking
 * in one, and the preflight has to be able to say "this window is closed"
 * rather than "no such slot", which is a different and misleading answer.
 *
 * Here rather than in lib/beta/bookings.ts, because this file is the only one
 * that issues SQL against slots.
 */
export function readBookableSlot(db: Database.Database, caller: ActiveCaller, id: SlotId): Slot {
  return readSlot(db, caller, id);
}

/**
 * The slot this operator may restate, which is their own or any the lab's
 * timetable placed.
 *
 * Not found and not theirs answer identically, so this cannot be used to learn
 * that somebody else's slot exists. The opener is the owner of a hand-opened
 * slot: it is a promise one person made about equipment they are standing at,
 * and a second operator editing it would change a promise they are not the one
 * keeping.
 *
 * A PLACED SLOT HAS NO SUCH PERSON, so every grant holder may restate it. That
 * is `공정 관리자들은 슬롯 수정에서 이 담당자를 변경할 수 있게 해` taken at its
 * word, and it is the only way the sentence can be true: the standing run names
 * whoever the roster held at placement time, and when that person goes on leave
 * there is no opener to ask for the swap.
 *
 * The OR cannot widen a hand-opened slot by accident, because 0025 pairs the two
 * columns: a slot with an opener carries no timetable and a slot with a
 * timetable carries no opener.
 */
function readSlotToEdit(db: Database.Database, operator: OperatorCaller, id: SlotId): Slot {
  const row = db
    .prepare(
      `${SELECT_SLOTS} WHERE s.id = ? AND (s.opened_by = ? OR s.placed_by_timetable IS NOT NULL)`,
    )
    .get(id, operator.userId) as SlotRow | undefined;
  if (!row) throw new AccountError("not_found");
  return slotFrom(row, operator);
}

/**
 * Every later occurrence of this slot's own standing run that is still open,
 * soonest first.
 *
 * KEYED ON placed_for_date, which is the identity 0025 argues for and which does
 * not move when an operator shifts a slot's own day. Ordering on `on_date`
 * instead would read a moved occurrence as being wherever it was moved to, so a
 * run shifted a day earlier would stop being the next one along.
 *
 * OPEN ONLY. Moving work into a run the lab has withdrawn would be a promise
 * nobody is keeping, and the operator who closed it is usually the same person
 * deferring into the one after.
 *
 * AND STILL A RUN, WHICH IS A DIFFERENT QUESTION FROM THE ORDERING ABOVE. The
 * `placed_for_date` clause answers which occurrence is next along; STILL_A_RUN
 * answers whether that occurrence is a run at all. Open does not imply ahead:
 * nothing closes a slot when its day passes, so a Tuesday a month gone and a
 * Tuesday a fortnight gone are both open and the second is later than the first.
 * Without this cut a deferral would put a designer's booking on a day that has
 * already happened, which listOpenSlots has stopped offering and their own
 * booked panel still draws. An additional cut and not a replacement: the
 * identity ordering is what makes the next run next.
 *
 * It is the surface's own cut rather than a third version of it, so today's run
 * is still a target however late in the day the deferral happens. Somebody is
 * standing at that machine today, and an operator moving a fortnight-old run's
 * work is sending it exactly there. This used to be argued as "a window that
 * began an hour ago is still a target", measuring the occurrence against its own
 * end instant, and that was the reasoning the production defect came out of: a
 * day the lab was running read as finished because a number nobody chose had
 * gone past. The day is the cut now, on both sides.
 *
 * THE SAME TIMETABLE, so the step type and therefore whether the day rations
 * cannot differ from the source's. That is what lets the trigger on bookings
 * stay silent on the way through: a booking that holds minutes moves into
 * another rationed day, and one that holds none moves into another unrationed
 * one.
 *
 * Empty for a slot no timetable placed, because `다음번 런` is a fact a
 * timetable has: there is no later occurrence of a day one person opened once.
 * The caller refuses that slot outright; this answers honestly rather than
 * relying on it.
 */
export function laterOccurrencesOf(
  db: Database.Database,
  caller: ActiveCaller,
  slot: Slot,
): readonly Slot[] {
  if (slot.placedBy === null || slot.placedForDate === null) return [];
  const rows = db
    .prepare(
      `${SELECT_SLOTS}
        WHERE s.placed_by_timetable = ?
          AND s.placed_for_date > ?
          AND s.closed_at IS NULL
          AND ${STILL_A_RUN}
        ORDER BY s.placed_for_date, s.id`,
    )
    .all(slot.placedBy, slot.placedForDate, labToday()) as SlotRow[];
  return rows.map((row) => slotFrom(row, caller));
}

/**
 * The slot whose commitments this operator may move, which is any the lab's
 * timetable placed.
 *
 * OPEN OR CLOSED, which is the one way this differs from readSlotToEdit and is
 * the common case rather than a corner: `장비에 문제가 생겼을 경우` the operator
 * closes the broken window and then moves the work out of it, in that order.
 *
 * Any placed slot and not only their own, for readSlotToEdit's reason: a placed
 * slot is nobody's promise, so there is no opener to ask and every grant holder
 * speaks for the lab's own standing run.
 *
 * THE TWO REFUSALS DIFFER BECAUSE ONLY ONE OF THEM COULD TELL A CALLER
 * SOMETHING. Their own hand-opened slot answers invalid_input: there is nothing
 * to leak in telling somebody about their own slot, and the code is the
 * informative answer, meaning this slot has no standing run to move work into.
 * The control is not offered on one, so reaching this with one is a caller that
 * is not the form, which is this file's stated convention for exactly that: the
 * code is the answer and the sentence the page shows names no field.
 *
 * Anybody else's hand-opened slot and an id with no row answer not_found
 * identically, which is readSlotToEdit's rule above and is what the caller
 * clause is here for. Read without one, those two came apart, so a grant holder
 * posting arbitrary ids could tell a slot somebody else had opened from one that
 * does not exist; a closed hand-opened slot is otherwise private to its opener,
 * which listClosedSlotsFor is what enforces.
 *
 * The OR cannot widen a placed slot by accident, for readSlotToEdit's reason:
 * 0025 pairs the two columns, so a slot with an opener carries no timetable and
 * one with a timetable carries no opener.
 */
export function readSlotToDefer(db: Database.Database, operator: OperatorCaller, id: SlotId): Slot {
  const row = db
    .prepare(
      `${SELECT_SLOTS} WHERE s.id = ? AND (s.placed_by_timetable IS NOT NULL OR s.opened_by = ?)`,
    )
    .get(id, operator.userId) as SlotRow | undefined;
  if (!row) throw new AccountError("not_found");
  const slot = slotFrom(row, operator);
  if (slot.placedBy === null) throw new AccountError("invalid_input", { slotId: id });
  return slot;
}

/** A closed slot takes no further change, so edit and close share this. */
function assertOpen(slot: Slot): void {
  if (slot.closedAt !== null) throw new AccountError("illegal_transition", { closedAt: slot.closedAt });
}

export function openSlot(operator: OperatorCaller, draft: SlotDraft): Slot {
  assertDraftConsistent(draft);
  const db = getDb();
  assertInChargeNamable(db, draft, null);
  const id = Number(
    db
      .prepare(
        `INSERT INTO slots (opened_by, step_type, duration_minutes,
                            on_date, beam_current_na, ebeam_loading_count, operator_memo,
                            requirement_set, in_charge_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        operator.userId,
        draft.stepType,
        rationedMinutesOf(draft.schedule),
        draft.schedule.onDate,
        draft.beamCurrentNa,
        draft.ebeamLoadingCount,
        draft.operatorMemo,
        draft.requirementSet,
        draft.inChargeUserId,
      ).lastInsertRowid,
  );
  return readSlot(db, operator, id as SlotId);
}

/**
 * Replaces every stated field, because the form states every field. A patch
 * shape would let an edit set a step type without restating the schedule, and
 * the pair would then have to be reasoned about against what is already in the
 * row rather than against what the operator is looking at.
 *
 * An edit can move the day, cut the allowance and change the step type of a slot
 * designers have already read. assertSlotEditKeepsBookings is what it may not do
 * once bookings exist, and it is the opposite of the answer closeSlot gets below:
 * editing restates what the lab will run, so it may not contradict a promise
 * already made, while closing only withdraws the offer and leaves those promises
 * standing.
 *
 * WHICH DAY the slot is on is deliberately not guarded. Moving it is the operator
 * telling designers the run shifted, which is a true thing that happens and is
 * exactly what a slot's own date is for; what may not change is the two facts a
 * booking was accepted against, the 가용시간 it was measured against and the step
 * type it matched.
 */
export function editSlot(operator: OperatorCaller, id: SlotId, draft: SlotDraft): Slot {
  assertDraftConsistent(draft);
  const db = getDb();
  const current = readSlotToEdit(db, operator, id);
  assertOpen(current);
  assertInChargeNamable(db, draft, current);
  assertSlotEditKeepsBookings(db, current, draft);

  /**
   * THE PLACEMENT COLUMNS ARE NOT IN THIS LIST, WHICH IS THE WHOLE OF WHY AN
   * EDIT CANNOT MAKE THE NEXT RUN PLACE A DUPLICATE. An operator moving a placed
   * Friday slot to the Saturday changes `on_date`; its `placed_for_date` stays on
   * the Friday, so the timetable still reads that occurrence as placed. Keying
   * the identity on `on_date` instead would have made every moved slot come back
   * on its original date.
   *
   * The WHERE repeats readSlotToEdit's own clause rather than narrowing to the
   * caller, because the row this is about may be one nobody opened.
   */
  db.prepare(
    `UPDATE slots
        SET step_type = ?, duration_minutes = ?, on_date = ?,
            beam_current_na = ?, ebeam_loading_count = ?, operator_memo = ?,
            requirement_set = ?, in_charge_user_id = ?
      WHERE id = ? AND (opened_by = ? OR placed_by_timetable IS NOT NULL) AND closed_at IS NULL`,
  ).run(
    draft.stepType,
    rationedMinutesOf(draft.schedule),
    draft.schedule.onDate,
    draft.beamCurrentNa,
    draft.ebeamLoadingCount,
    draft.operatorMemo,
    draft.requirementSet,
    draft.inChargeUserId,
    id,
    operator.userId,
  );
  return readSlot(db, operator, id);
}

/**
 * Stamps closed_at and keeps the row. Never a DELETE: a removed slot would
 * orphan the bookings pointing at it, so the tombstone makes that failure
 * unreachable rather than something a later guard has to catch.
 *
 * Closing twice is refused rather than treated as a no-op. A second close would
 * move closed_at, which is the moment the lab stopped taking work into this
 * slot, and overwriting it would rewrite a fact somebody may have to account
 * for.
 */
export function closeSlot(caller: ActiveCaller, id: SlotId): Slot {
  const db = getDb();
  assertOpen(readSlotToClose(db, caller, id));

  db.prepare("UPDATE slots SET closed_at = datetime('now') WHERE id = ? AND closed_at IS NULL").run(id);
  return readSlot(db, caller, id);
}

/**
 * Closes every slot one standing run still offers and nobody has reserved, and
 * names them. `그래 함께 닫는 방향으로 가자`, about what a stop leaves behind.
 *
 * THE SAME CLOSE AS THE ONE ABOVE, so it is as final: no route reopens a slot, and
 * a closed one keeps its date, which the placer will not lay again.
 *
 * AHEAD BY THE DAY THE SLOT IS ON, which is STILL_A_RUN's cut and so the cut the
 * page lists them by. One moved past its own named day is still on offer; one
 * whose day has gone is a record already.
 *
 * It opens no transaction because the stop it belongs to is one, and a slot
 * reserved while that stop waited for the lock has to be seen as reserved.
 */
export function closeUnreservedSlotsOfRun(
  db: Database.Database,
  admin: AdminCaller,
  run: SlotTimetableKey,
): readonly SlotId[] {
  void admin;
  const rows = db
    .prepare(
      `UPDATE slots AS s SET closed_at = datetime('now')
        WHERE s.placed_by_timetable = ?
          AND s.closed_at IS NULL
          AND ${STILL_A_RUN}
          AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id)
        RETURNING id`,
    )
    .all(run, labToday()) as { id: number }[];
  return rows.map((row) => row.id as SlotId).sort((a, b) => a - b);
}

/**
 * The slot this caller may retract, which is a wider set than the one they may
 * edit, for two reasons.
 *
 * The opener may, grant or no grant. The grant gates committing lab equipment,
 * not giving it back, so requiring it to close means revoking somebody's grant
 * strands every promise they had already made.
 *
 * The admin may close anyone's. A suspended or retired account holds no session
 * at all, since SESSION_CAPABILITY maps both to "none", so without this its
 * windows would advertise equipment with nobody able to withdraw them.
 *
 * A grant holder may close a placed one. `부득이한 사유로 슬롯을 닫아야 하는 경우도
 * 있으므로 ... 슬롯 닫기 기능은 일단 놔두기.` The first reason above does not reach
 * a placed slot, because there is no promise of anybody's to strand, so the
 * question is who speaks for the lab's own standing offer. That is the 공정
 * 관리자 and the admin, which is the same pair that may restate it.
 */
function readSlotToClose(db: Database.Database, caller: ActiveCaller, id: SlotId): Slot {
  const row = (
    caller.office === "admin"
      ? db.prepare(`${SELECT_SLOTS} WHERE s.id = ?`).get(id)
      : db
          .prepare(
            `${SELECT_SLOTS}
              WHERE s.id = ?
                AND (s.opened_by = ? OR (s.placed_by_timetable IS NOT NULL AND ?))`,
          )
          .get(id, caller.userId, caller.isSlotOperator ? 1 : 0)
  ) as SlotRow | undefined;
  if (!row) throw new AccountError("not_found");
  return slotFrom(row, caller);
}

/** The stated fields of a command, named one by one so the draft cannot pick up a command field by accident. */
function draftOf(command: Extract<SlotCommand, { type: "open" | "edit" }>): SlotDraft {
  return {
    stepType: command.stepType,
    schedule: command.schedule,
    beamCurrentNa: command.beamCurrentNa,
    ebeamLoadingCount: command.ebeamLoadingCount,
    operatorMemo: command.operatorMemo,
    requirementSet: command.requirementSet,
    inChargeUserId: command.inChargeUserId,
  };
}

/** The one place a validated command becomes a slot operation, so the route holds no dispatch of its own. */
export function runSlotCommand(caller: ActiveCaller, command: SlotCommand): Slot {
  switch (command.type) {
    // Opening and editing both state what the lab will run, so both need the
    // grant. Closing only withdraws a statement, so it does not. The authority
    // is a property of the command rather than of the route, and this switch is
    // the one place a command becomes an operation.
    case "open":
      return openSlot(asOperatorCaller(caller), draftOf(command));
    case "edit":
      return editSlot(asOperatorCaller(caller), command.slotId, draftOf(command));
    case "close":
      return closeSlot(caller, command.slotId);
  }
}
