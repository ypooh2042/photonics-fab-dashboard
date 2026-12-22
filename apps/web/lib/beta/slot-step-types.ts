import type { DictKey } from "@/lib/i18n";
import { withUnit } from "./fact-run";
import type { SlotScheduleKind } from "./slot-schedule";
import type { RequirementSetName } from "./slot-requirements";

/**
 * The step types a grant holder can open a slot for, and what each one implies.
 *
 * The step type is a slot's one axis of variation, so it is a registry and not
 * a run of conditionals spread over the write path, the form and the card. The
 * form reads it to decide which fields to ask for, the write path reads it to
 * decide which to accept, and slots.test.ts checks it against the CHECK
 * constraints the slots table carries, so the two statements of these rules
 * cannot drift apart unnoticed. Named as the rule rather than as the migration
 * that wrote it, because a rebuild moves every one of them to a new file and 23
 * is the second rebuild this table has had.
 *
 * Its own module, with no database import, because the open-a-slot form is a
 * client component and has to be able to import this.
 *
 * Deliberately not bound to the process step registry being built separately.
 * A slot stores its step type as text against the small list below, so the two
 * stay independent and reconciling them is one later migration.
 */

export const SLOT_STEP_TYPES = ["ebeam_litho", "cvd", "dicing"] as const;
export type SlotStepType = (typeof SLOT_STEP_TYPES)[number];

/**
 * The currents the column runs at, and the whole set of them.
 *
 * `전자빔 전류: 콤보박스 선택으로, 500pA, 1nA, 2nA, 5nA, 10nA, 20nA.` 0006
 * refused an upper bound because the operator was the person who knew what the
 * column would run at. The owner has now named the settings, so this is a
 * closed set: the type is these six values and nothing else, which is what
 * makes a seventh unrepresentable rather than merely refused. 500 pA is 0.5 nA,
 * which is why the smallest member is a half.
 *
 * The column's matching CHECK is the backstop for a route that never parses.
 */
export const BEAM_CURRENTS_NA = [0.5, 1, 2, 5, 10, 20] as const;
export type BeamCurrentNa = (typeof BEAM_CURRENTS_NA)[number];

/**
 * A current as the owner named it and as the machine is set.
 *
 * Below a nanoamp it reads in picoamps, because 500 pA is what the setting is
 * called and 0.5 nA is the same number in a unit nobody uses for it.
 */
export function formatBeamCurrent(na: number): string {
  return na < 1 ? withUnit(String(Math.round(na * 1000)), "pA") : withUnit(String(na), "nA");
}

/**
 * What a slot of this kind takes in, which is the owner's own table written as
 * a type.
 *
 * `이빔 슬롯만 해당이고, CVD랑 다이싱은 직접공정이어도 슬롯지정 가능해야함.` An
 * electron-beam window takes one commission, meaning a resist coating, an
 * exposure and an etch as one body from a chip whose designer said the e-beam
 * work is commissioned. A CVD window takes a CVD step and a dicing window takes
 * a dicing step, from any chip at all, commissioned or self-run.
 *
 * Two values and not a boolean on the chip, because this is a property of the
 * window rather than of whoever books it, and because the thing that varies is
 * *what the window accepts* rather than *who may ask*. It is here beside the
 * beam current because both are the same kind of fact: what opening a window of
 * this kind commits the lab to.
 */
export type SlotIntake =
  /** One commission, three steps, one booking. Only an e-beam window today. */
  | "commission"
  /** One standalone step of the matching flow step type, from any chip. */
  | "step";

/**
 * How many people the lab names as 담당자 of this machine.
 *
 * `CVD Oxide 증착 담당자는 1명.` `칩 다이싱도 ... 담당자는 1명.` `이빔 공정의
 * 경우는 여러 명 지정이 가능.`
 *
 * THE INDEX IS THE AUTHORITY AND THIS IS THE MIRROR, exactly as beamCurrent
 * below mirrors a CHECK. 0024's partial unique index is what refuses a second
 * oxide owner; this field is what lets the account page say so in a sentence
 * instead of handing the admin a constraint failure.
 * schema-equipment-owners.test.ts writes a second row for every step type and
 * checks the two answers against each other, so the mirror cannot drift
 * unnoticed.
 */
export type OwnerCount =
  /** One person at a time. A second is refused until the first is un-named. */
  | "sole"
  /** As many as the lab names. */
  | "several";

export interface StepTypeRule {
  /**
   * Whether a slot of this step type fixes a beam current. The mirror of
   * 0006_slots.sql's paired CHECK. A registry that drifted from it would be
   * invisible in the worst way: the form would offer a field the column refuses.
   */
  readonly beamCurrent: "required" | "none";
  /**
   * Whether a slot of this step type carries `이빔 로딩 횟수`. `이빔의 경우 ...
   * 로딩 횟수는 공정 관리자가 슬롯을 열 때 설정 가능하게.`
   *
   * `settable` AND NOT `required`, which is the one way this differs from
   * beamCurrent above and is the difference the column's CHECK states too. A
   * current has been required since 0006, so every e-beam row has one; the
   * loading count arrived in 0025, so every e-beam row opened before it has
   * nobody's answer and `nobody said` has to stay representable. The form offers
   * the box and takes an empty one.
   */
  readonly loadingCount: "settable" | "none";
  /**
   * Whether a day opened for this step type rations its minutes, which is the
   * axis slot-schedule.ts splits on.
   *
   * IT IS A PROPERTY OF THE PROCESS AND NOT A CHOICE THE OPERATOR MAKES, so it
   * lives here beside the beam current rather than in a column of its own that
   * an UPDATE could leave disagreeing with the step type. The slots table states
   * the same mapping as a pairing against the set of step types, and
   * slots.test.ts checks the two against each other.
   *
   * THE ARGUMENT THAT USED TO BE HERE WAS THAT "an electron-beam session is a
   * window somebody stands at the machine for", AND THE OWNER HAS DENIED THE
   * PREMISE: `전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각 지정을
   * 안하는데`. Somebody does stand at the machine, and the lab never says when,
   * so the session was never a window in anything but the column's shape. What
   * separates this process from the other two is that its day is finite:
   * `이빔의 경우, 공정 시간 뿐만 아니라 의뢰 가능한 칩 개수도 제한이 있으므로`.
   * A CVD run and a dicing run are a day the lab will get to the work on, and
   * everybody who asks gets in.
   */
  readonly schedule: SlotScheduleKind;
  /** Whether this window takes a commission or a standalone step. No SQL mirror: it is a rule about bookings, and 0009's table is where it is enforced. */
  readonly intake: SlotIntake;
  /** How many 담당자 this machine holds. The mirror of 0024's partial unique index. */
  readonly owners: OwnerCount;
  /** Which requirement sets a slot of this step type may carry. The mirror of the same file's requirement-set CHECK. */
  readonly requirementSets: readonly RequirementSetName[];
  readonly labelKey: DictKey;
}

export const STEP_TYPE_RULES: Readonly<Record<SlotStepType, StepTypeRule>> = {
  ebeam_litho: {
    beamCurrent: "required",
    loadingCount: "settable",
    schedule: "rationed",
    intake: "commission",
    owners: "several",
    requirementSets: ["kanc_ebeam_v1"],
    labelKey: "betaSlotsStepEbeamLitho",
  },
  // Deferred, not cancelled. The owner named these two beside e-beam as what a
  // grant holder can open, and they carry no requirement set because nobody has
  // written one for them yet.
  //
  // `step` intake, which is the rule that was got backwards once. These windows
  // are open to every chip, and a designer running their whole process by hand
  // still books the lab's deposition tool and the lab's saw. The only thing a
  // self-run chip cannot reach is the e-beam window above it.
  //
  // `unrationed`, which is what unit 13 made of them and what unit 148 renamed
  // without changing: they carry a day and nothing else, they ration nothing,
  // and everybody who asks gets in.
  cvd: {
    beamCurrent: "none",
    loadingCount: "none",
    schedule: "unrationed",
    intake: "step",
    owners: "sole",
    requirementSets: [],
    labelKey: "betaSlotsStepCvd",
  },
  dicing: {
    beamCurrent: "none",
    loadingCount: "none",
    schedule: "unrationed",
    intake: "step",
    owners: "sole",
    requirementSets: [],
    labelKey: "betaSlotsStepDicing",
  },
};

/** Whether a slot of this step type rations its day, so no page or boundary reads the record itself. */
export function slotSchedule(stepType: SlotStepType): SlotScheduleKind {
  return STEP_TYPE_RULES[stepType].schedule;
}

/** What this window takes in, so no page or boundary reads the record itself. */
export function slotIntake(stepType: SlotStepType): SlotIntake {
  return STEP_TYPE_RULES[stepType].intake;
}

/** The dictionary key for a requirement set, so the form can name the option a slot will carry. */
export const REQUIREMENT_SET_LABEL_KEYS: Readonly<Record<RequirementSetName, DictKey>> = {
  kanc_ebeam_v1: "betaSlotsRequirementSetKancEbeamV1",
};
