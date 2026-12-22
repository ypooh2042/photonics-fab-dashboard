"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { HALF_HOUR_MINUTES, type SlotSchedule, type SlotScheduleKind } from "@/lib/beta/slot-schedule";
import {
  BEAM_CURRENTS_NA,
  REQUIREMENT_SET_LABEL_KEYS,
  SLOT_STEP_TYPES,
  STEP_TYPE_RULES,
  formatBeamCurrent,
  type SlotStepType,
} from "@/lib/beta/slot-step-types";
import type { RequirementSetName } from "@/lib/beta/slot-requirements";
import { defaultInChargeFor, ownersFor, type EquipmentOwner } from "@/lib/beta/equipment-owners";
import { displayNameFor } from "@/lib/beta/person-name";
import { actionClass } from "@/lib/beta/action-weight";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import CancelButton from "../CancelButton";
import SaveButton from "../SaveButton";

/**
 * One form for opening a 공정 슬롯 and for editing one, because the server takes
 * one shape for both. A separate edit form would be a second place every rule
 * below has to be got right.
 *
 * WHICH BOXES EXIST IS THE STEP TYPE'S ANSWER AND NOT THE OPERATOR'S. The
 * registry says whether a slot of this kind rations its day and whether it fixes
 * a beam current, so the boxes the operator is shown are exactly the columns the
 * database will accept, and the ones it refuses cannot be filled in. Every step
 * type asks for a 날짜; e-beam also asks for a 가용시간 and a current.
 *
 * THE 날짜 BOX IS NO LONGER ON ONE SIDE OF A BRANCH, which is what unit 148
 * changed here. This form used to ask an e-beam operator for a `시작` on an
 * `<input type="datetime-local">` and the other two for a bare `날짜`, because a
 * slot's day lived in one of two columns. The owner's instruction was that
 * nobody decides the hour (`전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각
 * 지정을 안하는데 뭐하러 시간을 넣었어`), so the box is gone and the date box is
 * unconditional. What is left inside the branch is the one thing the e-beam
 * genuinely has that the others do not, which is how many minutes the day gives.
 *
 * The requirement set sits beside the step type rather than at the end, because
 * picking a step type resets it: the box that changes under the operator is the
 * box next to the one they changed.
 */

/**
 * The boxes, all of them, as strings.
 *
 * Flat and not the SlotSchedule union, deliberately. A form's state is what is
 * in its boxes, an unused box holds the empty string, and a half-typed length
 * is not a number yet. The union is built once on submit, from the step type's
 * own answer, which is the one place a draft's shape is decided.
 */
export interface SlotFormValues {
  readonly stepType: SlotStepType;
  /** An account id as a `<select>` carries it, or the empty string for 담당자 없음. */
  readonly inChargeUserId: string;
  /** `가용시간 (분)`, as a number box carries it. Empty for a step type whose days ration nothing. */
  readonly durationMinutes: string;
  /**
   * A lab calendar date, as `<input type="date">` carries it. No conversion
   * either way: a date is not an instant.
   *
   * ON EVERY STEP TYPE SINCE UNIT 148, where it used to be on two of the three
   * and the e-beam carried a `startsAt` instead. That field is gone with the
   * column, and so is the only value on this form the server had to convert.
   */
  readonly onDate: string;
  readonly beamCurrentNa: string;
  /** `로딩 횟수는 공정 관리자가 슬롯을 열 때 설정 가능하게.` The empty string is the operator saying nothing, which the column takes. */
  readonly ebeamLoadingCount: string;
  readonly operatorMemo: string;
  readonly requirementSet: RequirementSetName | "";
}

export const EMPTY_SLOT_FORM: SlotFormValues = {
  stepType: "ebeam_litho",
  // Nobody, because a constant has no roster to read. Who the e-beam names is a
  // fact about equipment_owners rather than about this shape, so the two callers
  // that hold the roster put it in: openFormOn in SlotDayPanel on the way in and
  // selectStepType below the moment the operator picks a machine. Unit 203 made
  // that answer a name rather than a blank on the e-beam too, which is why this
  // says what the constant lacks instead of what the machine holds.
  inChargeUserId: "",
  durationMinutes: "",
  onDate: "",
  beamCurrentNa: String(BEAM_CURRENTS_NA[0]),
  // Empty, not 1. The owner asked for a settable figure and named a default for
  // the slots a timetable places, not for the ones an operator opens by hand;
  // pre-filling one here would have the form answer a question on their behalf.
  ebeamLoadingCount: "",
  operatorMemo: "",
  requirementSet: "kanc_ebeam_v1",
};

/**
 * What a form holds before the operator has typed anything, with the roster read.
 *
 * EMPTY_SLOT_FORM is the shape and this is the shape plus the one answer a
 * constant cannot hold, so the two places a fresh form appears stop deciding
 * that separately. They had drifted: the panel read the roster on the way in and
 * the submit handler reset to the bare constant, so opening a slot and then
 * opening another showed the 담당자 filled the first time and blank the second
 * on the same machine. Since unit 203 named the e-beam's one 담당자 that blank
 * is on a box the rule has an answer for, which is the blank this form's own
 * design says reads as a bug.
 */
export function freshSlotForm(owners: readonly EquipmentOwner[]): SlotFormValues {
  const owner = defaultInChargeFor(owners, EMPTY_SLOT_FORM.stepType);
  return { ...EMPTY_SLOT_FORM, inChargeUserId: owner === null ? "" : String(owner) };
}

/**
 * Which of the two jobs this form is doing, and everything that differs.
 *
 * The subject is on the edit arm alone because only that arm wears glyphs, and
 * a glyph's accessible name is the only name it has. An opener filling the one
 * form at the top of the page is looking at a heading; a pen opens this form
 * inside one card of a list, where 저장 on its own is every card's save.
 */
type Target =
  | { readonly kind: "open" }
  | { readonly kind: "edit"; readonly slotId: number; readonly subject: string };

/**
 * The boxes this slot uses, as the one value the server takes. The only place
 * the form decides which member of the union a draft is.
 *
 * The date goes on both members, so this reads one box either way and the branch
 * is only about the allowance.
 */
function scheduleOf(values: SlotFormValues, schedule: SlotScheduleKind): SlotSchedule {
  return schedule === "rationed"
    ? {
        kind: "rationed",
        onDate: values.onDate,
        durationMinutes: Number(values.durationMinutes),
      }
    : { kind: "unrationed", onDate: values.onDate };
}

export default function SlotForm({
  target,
  initial,
  owners,
  onDone,
}: {
  target: Target;
  initial: SlotFormValues;
  /** Everybody this form may name, read once by the page that renders it. */
  owners: readonly EquipmentOwner[];
  onDone?: () => void;
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [values, setValues] = useState<SlotFormValues>(initial);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);

  const rule = STEP_TYPE_RULES[values.stepType];
  const rations = rule.schedule === "rationed";
  const wantsBeamCurrent = rule.beamCurrent === "required";
  const wantsLoadingCount = rule.loadingCount === "settable";

  /* EVERY BOX ON THIS FORM, with its width and whatever it says under itself,
     in the order the form draws them. lib/beta/field-markup.ts says why the two
     are one answer and why a sentence cannot stay in a box's name. Four of the
     eight say something; the 날짜 box is the one whose sentence is conditional,
     for the reason its own comment below gives, and that box is unconditional
     either way.

     Read as a list, this is also what the form asks for and how wide each
     answer is, which is a thing no reader could get out of eight widths spelled
     one at a time down the markup. */
  const boxId = useId();
  const stepTypeBox = fieldMarkup({
    base: `${boxId}-stepType`,
    caption: t("betaSlotsFieldStepType"),
    width: "code",
    drawn: {},
  });
  const ownerBox = fieldMarkup({
    base: `${boxId}-inChargeUserId`,
    caption: t("betaSlotsFieldOwner"),
    width: "name",
    drawn: {},
  });
  const requirementSetBox = fieldMarkup({
    base: `${boxId}-requirementSet`,
    caption: t("betaSlotsFieldRequirementSet"),
    width: "code",
    drawn: {},
  });
  const onDateBox = fieldMarkup({
    base: `${boxId}-onDate`,
    caption: t("betaSlotsFieldOnDate"),
    width: "name",
    drawn: { hint: !rations },
  });
  const durationBox = fieldMarkup({
    base: `${boxId}-durationMinutes`,
    caption: t("betaSlotsFieldDuration"),
    width: "digits",
    drawn: {},
  });
  const beamCurrentBox = fieldMarkup({
    base: `${boxId}-beamCurrentNa`,
    caption: t("betaSlotsFieldBeamCurrent"),
    width: "code",
    drawn: { hint: true },
  });
  const loadingCountBox = fieldMarkup({
    base: `${boxId}-loadingCount`,
    caption: t("betaSlotsFieldLoadingCount"),
    width: "digits",
    drawn: { hint: true },
  });
  const memoBox = fieldMarkup({
    base: `${boxId}-operatorMemo`,
    caption: t("betaSlotsFieldMemo"),
    width: "prose",
    drawn: { hint: true },
  });
  const forThisStepType = ownersFor(owners, values.stepType);
  /**
   * Three groups and not two, because the list can hold somebody the lab has
   * named for nothing.
   *
   * SlotCard puts this slot's own 담당자 into the list when the roster has
   * dropped them, which is what stops an edit about the date from quietly
   * clearing a name. Such a person has `equipment: []`, so a two-way split put
   * them under 다른 장비 담당자, which says they hold other equipment and is
   * false about both ways of getting there: the admin took their machine away,
   * or they retired.
   */
  const forOtherStepTypes = owners.filter(
    (owner) => owner.equipment.length > 0 && !owner.equipment.includes(values.stepType),
  );
  const namedForNothing = owners.filter((owner) => owner.equipment.length === 0);

  function update<K extends keyof SlotFormValues>(key: K, value: SlotFormValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
  }

  /**
   * Changing the step type changes which boxes are legal, so every box that
   * depends on it is reset in the same update. A stale value behind a hidden box
   * would be sent: a CVD slot carrying a beam current, or one carrying a
   * 가용시간 its column refuses, and the operator would read a refusal about a
   * box they cannot see.
   *
   * THE DATE IS NO LONGER ONE OF THEM. It used to be cleared in one direction and
   * `startsAt` in the other, so switching step type threw away the day the
   * operator had typed and SlotDayPanel had to fill both to work around it. Every
   * step type uses the date box now, so what is in it survives the switch.
   */
  function selectStepType(stepType: SlotStepType) {
    const next = STEP_TYPE_RULES[stepType];
    // `자동으로 담당자는 Oxide 증착 담당자를 지정하면 됨.` Picking a machine
    // that holds one 담당자 fills the box with them, and one that holds two or
    // more empties it, which is the same reconciliation the four boxes below
    // get. Since unit 203 the e-beam is on the filling side of that line while
    // the lab has exactly one person named for it, which is the point: the
    // operator reads the name the lab already agreed on instead of a blank.
    //
    // Emptying rather than keeping, because keeping was wrong on the path this
    // rule makes itself: pick CVD and the box fills with the CVD 담당자, then
    // pick e-beam and that person stays on an e-beam slot, having been chosen
    // by this line rather than by the operator.
    const fromRule = defaultInChargeFor(owners, stepType);
    setValues((previous) => ({
      ...previous,
      stepType,
      inChargeUserId: fromRule === null ? "" : String(fromRule),
      durationMinutes: next.schedule === "rationed" ? previous.durationMinutes : "",
      beamCurrentNa: next.beamCurrent === "required" ? previous.beamCurrentNa : "",
      ebeamLoadingCount: next.loadingCount === "settable" ? previous.ebeamLoadingCount : "",
      requirementSet: next.requirementSets[0] ?? "",
    }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);

    const draft = {
      stepType: values.stepType,
      schedule: scheduleOf(values, rule.schedule),
      beamCurrentNa: wantsBeamCurrent ? Number(values.beamCurrentNa) : null,
      // An empty box is nothing said, which is a value the column holds rather
      // than a figure to invent. `Number("")` is 0, which the schema would then
      // refuse as not positive and the operator would read as a refusal about a
      // box they deliberately left alone.
      ebeamLoadingCount:
        wantsLoadingCount && values.ebeamLoadingCount.trim() !== ""
          ? Number(values.ebeamLoadingCount)
          : null,
      operatorMemo: values.operatorMemo,
      requirementSet: values.requirementSet === "" ? null : values.requirementSet,
      inChargeUserId: values.inChargeUserId === "" ? null : Number(values.inChargeUserId),
    };
    const command =
      target.kind === "open" ? { type: "open", ...draft } : { type: "edit", slotId: target.slotId, ...draft };

    const result = await postBeta<{ slot: { id: number } }>("/api/beta/slots", command);

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    // Cleared only on an open, and only on success, so a refused slot is still
    // in the boxes and the operator can read the message against what they
    // actually typed.
    if (target.kind === "open") setValues(freshSlotForm(owners));
    onDone?.();
    router.refresh();
  }

  return (
    <form className={FIELD_PACK} onSubmit={submit}>
      <label className={stepTypeBox.className}>
        <span>{t("betaSlotsFieldStepType")}</span>
        <select
          name="stepType"
          value={values.stepType}
          disabled={busy}
          {...stepTypeBox.control}
          onChange={(event) => selectStepType(event.target.value as SlotStepType)}
        >
          {SLOT_STEP_TYPES.map((stepType) => (
            <option key={stepType} value={stepType}>
              {t(STEP_TYPE_RULES[stepType].labelKey)}
            </option>
          ))}
        </select>
      </label>

      {/* `공정 관리자들은 슬롯 수정에서 이 담당자를 변경할 수 있게 해, 담당자가
          부재한 경우엔 다른 담당자를 지정할 수 있도록 함.` Beside the step type,
          because picking a machine refills it the way it refills the set below.

          Groups rather than one list. Oxide deposition and dicing hold one
          person each, so covering for an absent 담당자 always means reaching
          past this machine's own holders, and an operator doing that has to be
          able to see that is what they are doing.

          Dropped entirely while the lab has named nobody, which is the same
          answer the requirement set gets below and for the same reason: a
          select holding one option that says 담당자 없음 is a question that
          cannot be answered differently. */}
      {owners.length === 0 ? null : (
        <label className={ownerBox.className}>
          <span>{t("betaSlotsFieldOwner")}</span>
          <select
            name="inChargeUserId"
            value={values.inChargeUserId}
            disabled={busy}
            {...ownerBox.control}
            onChange={(event) => update("inChargeUserId", event.target.value)}
          >
            <option value="">{t("betaSlotsOwnerNobody")}</option>
            {forThisStepType.length === 0 ? null : (
              <optgroup label={t("betaSlotsOwnerGroupThis")}>
                {forThisStepType.map((owner) => (
                  <option key={owner.userId} value={owner.userId}>
                    {displayNameFor(owner, lang)}
                  </option>
                ))}
              </optgroup>
            )}
            {forOtherStepTypes.length === 0 ? null : (
              <optgroup label={t("betaSlotsOwnerGroupOther")}>
                {forOtherStepTypes.map((owner) => (
                  <option key={owner.userId} value={owner.userId}>
                    {displayNameFor(owner, lang)}
                  </option>
                ))}
              </optgroup>
            )}
            {namedForNothing.length === 0 ? null : (
              <optgroup label={t("betaSlotsOwnerGroupNamedHere")}>
                {namedForNothing.map((owner) => (
                  <option key={owner.userId} value={owner.userId}>
                    {displayNameFor(owner, lang)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      )}

      {/* Only where there is something to pick. A step type with no requirement
          set rendered a select holding one option that said 조건 없음, which is
          a control that cannot be used and a question that cannot be answered
          differently. The card used to say the same thing in a sentence and no
          longer says anything: 23 took the whole block off it, so this is the
          only place the set is named at all. */}
      {rule.requirementSets.length === 0 ? null : (
        <label className={requirementSetBox.className}>
          <span>{t("betaSlotsFieldRequirementSet")}</span>
          <select
            name="requirementSet"
            value={values.requirementSet}
            disabled={busy}
            {...requirementSetBox.control}
            onChange={(event) => update("requirementSet", event.target.value as RequirementSetName | "")}
          >
            <option value="">{t("betaSlotsRequirementSetNone")}</option>
            {rule.requirementSets.map((name) => (
              <option key={name} value={name}>
                {t(REQUIREMENT_SET_LABEL_KEYS[name])}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* THE ONE BOX EVERY SLOT HAS. `그냥 날짜만 하자.`

          THE HINT IS NOT UNCONDITIONAL AND THE BOX IS, which is a distinction
          this form got wrong for as long as it took to drive it. The sentence is
          `의뢰 수에는 제한이 없습니다.`, and it was written beside a box only
          CVD and dicing drew, so it was true of every slot that had one. Making
          the box unconditional put it on the e-beam too, where it is the
          opposite of true: that day rations minutes and seats, and
          `이빔의 경우, 공정 시간 뿐만 아니라 의뢰 가능한 칩 개수도 제한이
          있으므로` is the sentence it would be contradicting. The 가용시간 box
          below is what an e-beam operator reads instead. */}
      <label className={onDateBox.className}>
        <span>{t("betaSlotsFieldOnDate")}</span>
        <input
          name="onDate"
          type="date"
          required
          disabled={busy}
          value={values.onDate}
          onChange={(event) => update("onDate", event.target.value)}
          {...onDateBox.control}
        />
        {rations ? null : <small id={onDateBox.id.hint}>{t("betaSlotsFieldOnDateHint")}</small>}
      </label>

      {/* `가용시간` and not an end time, and not a span either. `종료: 종료시간이
          아니라 사용시간으로.` It is how many minutes of the day this slot gives,
          which designers' reservations eat into. A number with a half-hour step
          rather than a select of every legal length, so there is no ceiling to
          invent and the spinner adjusts in the unit the owner asked for.

          On the e-beam alone, because it is the only process that rations:
          `이빔의 경우, 공정 시간 뿐만 아니라 의뢰 가능한 칩 개수도 제한이 있으므로.`
          A CVD or dicing day takes everybody who asks, so a box here would be
          offering a ceiling the column refuses to store. */}
      {rations ? (
        <label className={durationBox.className}>
          <span>{t("betaSlotsFieldDuration")}</span>
          <input
            name="durationMinutes"
            type="number"
            step={HALF_HOUR_MINUTES}
            min={HALF_HOUR_MINUTES}
            required
            disabled={busy}
            {...durationBox.control}
            value={values.durationMinutes}
            onChange={(event) => update("durationMinutes", event.target.value)}
          />
        </label>
      ) : null}

      {wantsBeamCurrent ? (
        <label className={beamCurrentBox.className}>
          <span>{t("betaSlotsFieldBeamCurrent")}</span>
          {/* A select and not a number box. `전자빔 전류: 콤보박스 선택으로.`
              The six settings are what the column runs at, so a seventh is not
              a value to refuse but a value with nowhere to be typed. */}
          <select
            name="beamCurrentNa"
            value={values.beamCurrentNa}
            disabled={busy}
            onChange={(event) => update("beamCurrentNa", event.target.value)}
            {...beamCurrentBox.control}
          >
            {BEAM_CURRENTS_NA.map((na) => (
              <option key={na} value={na}>
                {formatBeamCurrent(na)}
              </option>
            ))}
          </select>
          <small id={beamCurrentBox.id.hint}>{t("betaSlotsFieldBeamCurrentHint")}</small>
        </label>
      ) : null}

      {/* `로딩 횟수는 공정 관리자가 슬롯을 열 때 설정 가능하게.` Beside the beam
          current, because both are what opening this window commits the column
          to, and the operator setting one is thinking about the other.

          Not `required`, which is the one way it differs from the select above
          it. The column holds nothing for every e-beam slot opened before this
          existed, so an empty box has a meaning and the form lets it be empty.
          `min` and `step` stop a browser offering a zero or a half. */}
      {wantsLoadingCount ? (
        <label className={loadingCountBox.className}>
          <span>{t("betaSlotsFieldLoadingCount")}</span>
          <input
            name="ebeamLoadingCount"
            type="number"
            min={1}
            step={1}
            disabled={busy}
            value={values.ebeamLoadingCount}
            onChange={(event) => update("ebeamLoadingCount", event.target.value)}
            {...loadingCountBox.control}
          />
          <small id={loadingCountBox.id.hint}>{t("betaSlotsFieldLoadingCountHint")}</small>
        </label>
      ) : null}

      <label className={memoBox.className}>
        <span>{t("betaSlotsFieldMemo")}</span>
        <textarea
          name="operatorMemo"
          maxLength={2000}
          rows={3}
          disabled={busy}
          value={values.operatorMemo}
          onChange={(event) => update("operatorMemo", event.target.value)}
          {...memoBox.control}
        />
        <small id={memoBox.id.hint}>{t("betaSlotsFieldMemoHint")}</small>
      </label>

      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}

      {/* The glyph pair is the pen's, and 슬롯 열기 keeps its word. The one at
          the top of the page opens a slot that does not exist yet, which is an
          add and not a 저장. */}
      <div className="record-actions">
        {target.kind === "open" ? (
          <button className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })} type="submit" disabled={busy}>
            {t(busy ? "betaSlotsOpening" : "betaSlotsOpen")}
          </button>
        ) : (
          <>
            <SaveButton
              subject={target.subject}
              action="betaSlotsSave"
              busyAction="betaSlotsSaving"
              busy={busy}
            />
            {onDone ? (
              <CancelButton subject={target.subject} action="betaSlotsCancel" disabled={busy} onPress={onDone} />
            ) : null}
          </>
        )}
      </div>
    </form>
  );
}
