"use client";

import { useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { HALF_HOUR_MINUTES } from "@/lib/beta/slot-schedule";
import { BEAM_CURRENTS_NA, formatBeamCurrent, slotSchedule } from "@/lib/beta/slot-step-types";
import { slotDetailHref, weekdayName } from "@/lib/beta/slot-calendar";
import {
  readTimetableCadence,
  readTimetableForm,
  type TimetableFormProblems,
  type TimetableFormValues,
} from "@/lib/beta/slot-timetable-fields";
import {
  SLOT_RUN_VALUE_LABEL_KEYS,
  nextOccurrences,
  staleOccurrences,
  strandedOccurrences,
  type PlacedOccurrence,
  type RunValueDrift,
  type SlotTimetable,
} from "@/lib/beta/slot-timetables";
import type {
  StandingSlot,
  TimetablePlacement,
  TimetablePlacementResult,
} from "@/lib/beta/slot-timetable-commands";
import SaveButton from "../../SaveButton";
import HaltQuestion from "./HaltQuestion";
import StandingSlots from "./StandingSlots";
import type { FieldWidth } from "@/lib/beta/field-width";
import type { DictKey } from "@/lib/i18n";

/**
 * ONE STANDING RUN, AND WHAT CHANGING ITS SCHEDULE WOULD DO.
 *
 * `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.`
 *
 * A CARD PER RUN AND NOT ONE FORM OVER FOUR. The four runs are independent: the
 * lab moves the e-beam window without touching the oxide Fridays, and each save
 * is one row. One form with four sets of boxes would make a save either four
 * writes or a choice about which of them the operator meant.
 *
 * WHICH BOXES EXIST IS THE RUN'S OWN ANSWER, which is SlotForm's rule and is
 * stricter here. 0043 pairs each key to the columns it may fill, and the request
 * schema is a discriminated union on the run, so a dicing card drawing a
 * 가용시간 would be drawing a box with nowhere to be sent. The registry decides,
 * through slotSchedule, exactly as the slot form's own boxes do.
 *
 * THE PREVIEW IS WHY THIS IS A CLIENT COMPONENT AT ALL. An operator typing a new
 * cadence cannot see what it produces or what it leaves behind, and both are
 * pure arithmetic over values this card already holds, so they recompute as the
 * boxes change with no round trip and the operator reads the consequence before
 * pressing 저장 rather than after.
 *
 * THE BOXES ARE READ HERE AND NOT LEFT TO THE BROWSER, WHICH IS A DEFECT THIS
 * FILE CARRIED. `noValidate` below turns the browser's own refusals off and
 * readTimetableForm answers in this page's language instead. Three measurements
 * made the browser the wrong party and slot-timetable-fields.ts carries them:
 * `step` on a time box is a picker interval and refuses nothing, a number box
 * throws away what it cannot parse and says nothing at all, and a bubble that
 * does appear speaks the browser's UI language rather than the page's.
 *
 * A REFUSAL IS DRAWN INSIDE THE BOX'S OWN LABEL AND IS NOT PART OF ITS NAME.
 * The element stays there because the stylesheet places it there, and
 * lib/beta/field-markup.ts binds it to the box as a description instead: a
 * sentence folded into the name is a sentence a reader hears twice, once as the
 * name and once as the text after it, which is what D234 measured here.
 *
 * A STOPPED RUN'S CARD SAYS WHAT IS STILL OPEN INSTEAD OF WHAT IS COMING. Its
 * schedule places nothing, so a list of dates would be a list of days nobody is
 * going to run, and what a save would leave behind is a question about a placement
 * that will not happen. The boxes stay editable, and both come back with a restart.
 *
 * This file imports nothing that touches the database. slot-timetables.ts and
 * slot-timetable-fields.ts are pure for exactly this reason, and the schedule
 * rows reach the browser as props from the page's own server read.
 */

/** How many dates ahead the preview shows. Six is what a 격주 run fills a quarter with, which is the placer's own horizon. */
const PREVIEW_DATES = 6;

/**
 * What each box is called, how wide it is, and whether it states a standing
 * rule.
 *
 * A TABLE AND NOT FIVE INLINE DECISIONS, because the caption is needed twice
 * per box: once as the text the eye reads and once as the name the box answers
 * to. Two spellings of one caption is how a box comes to be called one thing on
 * screen and another in the accessibility tree, and the refusal sentence every
 * one of these boxes can draw has to be bound to the box that is drawing it.
 * The 빔 전류 and 로딩 횟수 captions are the slot form's own, because they are
 * the same two boxes.
 *
 * THE WIDTH JOINED IT WITH D310. It was spelled at each `<label>` out of a
 * second module, which is how a box here could get a width without a name. The
 * three facts are now one row per box and one call, and `기준일` being `name`
 * rather than `digits` is a decision this row holds rather than a literal
 * somewhere down the markup: a date control's widest content is its own empty
 * placeholder plus Chromium's picker, which field-width.ts measured at 179px.
 */
const BOX_CAPTIONS: Readonly<
  Record<
    keyof TimetableFormValues,
    { readonly label: DictKey; readonly width: FieldWidth; readonly hint: boolean }
  >
> = {
  anchorDate: { label: "betaTimetableFieldAnchor", width: "name", hint: true },
  everyWeeks: { label: "betaTimetableFieldEveryWeeks", width: "digits", hint: true },
  durationMinutes: { label: "betaTimetableFieldDuration", width: "digits", hint: false },
  beamCurrentNa: { label: "betaSlotsFieldBeamCurrent", width: "code", hint: false },
  ebeamLoadingCount: { label: "betaSlotsFieldLoadingCount", width: "digits", hint: false },
};

function valuesOf(timetable: SlotTimetable): TimetableFormValues {
  return {
    anchorDate: timetable.anchorDate,
    everyWeeks: String(timetable.everyWeeks),
    durationMinutes: timetable.durationMinutes === null ? "" : String(timetable.durationMinutes),
    beamCurrentNa: timetable.beamCurrentNa === null ? "" : String(timetable.beamCurrentNa),
    ebeamLoadingCount:
      timetable.ebeamLoadingCount === null ? "" : String(timetable.ebeamLoadingCount),
  };
}

export default function TimetableCard({
  timetable,
  placed,
  halted = false,
  open = [],
  today,
}: {
  readonly timetable: SlotTimetable;
  readonly placed: readonly PlacedOccurrence[];
  /** Whether the admin has stopped this run. Read off the server every time and never kept here. */
  readonly halted?: boolean;
  /** What the run has open and ahead: what a stop would close or leave, and then what it left. */
  readonly open?: readonly StandingSlot[];
  readonly today: string;
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();

  const [stored, setStored] = useState(timetable);
  const [values, setValues] = useState<TimetableFormValues>(() => valuesOf(timetable));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  /**
   * The boxes this card has refused, or nothing until it has been asked to save.
   *
   * ON THE PRESS AND NOT ON EVERY KEYSTROKE, which is the one state decision
   * here. A card is seeded from a stored schedule and therefore starts valid, so
   * an operator who clears a box to retype it would be told the box is wrong
   * between two keys. Each message clears the moment its own box changes.
   */
  const [problems, setProblems] = useState<TimetableFormProblems>({});
  const [switchPosting, setSwitchPosting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [switchFailure, setSwitchFailure] = useState<PostFailure | null>(null);
  /**
   * How many slots this run had when it was started again on this page, or null.
   * The sentence about 지금 배치하기 goes when that number moves. A placement that
   * finds every date already laid or closed moves nothing, so the sentence says
   * what a press does and never that one is still owed.
   */
  const [resumedWith, setResumedWith] = useState<number | null>(null);
  /** Whether the question in front of a stop is open. */
  const [asking, setAsking] = useState(false);
  /** How many slots the stop pressed on this page closed, by the server's count, or null. */
  const [closedByStop, setClosedByStop] = useState<number | null>(null);
  // Mounted in every state, so cancelling and stopping both hand focus back to it.
  const switchRef = useRef<HTMLButtonElement>(null);
  /* Per card, because four of these stand on one page and every one of them
     draws a box called 기준일. */
  const boxId = useId();

  const shape = slotSchedule(timetable.stepType);
  const rations = shape === "rationed";
  const changed = JSON.stringify(values) !== JSON.stringify(valuesOf(stored));
  const refused = Object.values(problems).some((says) => says !== undefined);

  const placing = !halted;
  // A stop that would close nothing takes nothing away, so it asks nothing.
  const asksFirst = placing && open.some((slot) => slot.bookings === 0);
  const switching = switchPosting || refreshing;
  const switchLabel: DictKey = switching
    ? "betaTimetableSwitching"
    : placing
      ? "betaTimetableHalt"
      : "betaTimetableResume";

  /**
   * The date and the weekday it falls on, because the weekday is the fact being
   * edited: the anchor box is how a run moves from Friday to Thursday, and a
   * list of bare ISO dates does not say whether it worked.
   */
  const dated = (date: string) => `${date} (${weekdayName(date, lang)})`;

  /**
   * TWO READINGS OF THE BOXES, FOR THE TWO QUESTIONS THEY ANSWER.
   *
   * The dates and the stranded count depend on the anchor and the cadence and on
   * nothing else, which SlotCadence says in the type, so they answer out of two
   * boxes and go on answering while the operator is halfway through a 가용시간.
   * What the placed slots would be left holding depends on all five, so it waits
   * for all five; `betaTimetableImpactUnknown` is what it says meanwhile.
   */
  const cadence = readTimetableCadence(values);
  const reading = readTimetableForm(values, shape);

  const coming = cadence === null ? null : nextOccurrences(cadence, today, PREVIEW_DATES);
  const stranded = cadence === null ? null : strandedOccurrences(placed, cadence);
  const stale = reading.kind === "schedule" ? staleOccurrences(placed, reading.schedule) : null;
  const staleBooked = stale === null ? 0 : stale.filter((row) => row.bookings > 0).length;

  /**
   * WHICH OF FOUR THINGS THE CARD CAN SAY, named rather than spelled out of five
   * null checks at each of the four lines it decides.
   *
   * `work` prints both numbers even when one of them is zero, which is the
   * decision worth stating: the pair is what says which of the two states the
   * operator is looking at, and `이 일정에 없는 열린 슬롯 · 0` beside
   * `이 일정과 값이 다른 깔린 슬롯 · 7` is the whole answer where the second line
   * alone would read as the only kind of thing a save can leave behind.
   */
  const consequence =
    stranded === null
      ? "unreadable"
      : stale === null
        ? "partly"
        : stranded.count === 0 && stale.length === 0
          ? "settled"
          : "work";

  /**
   * Each number as its line, built here so the render needs no null check and
   * the two lines cannot come out in two grammars.
   */
  const strandedLine =
    stranded === null
      ? null
      : factRun([
          t("betaTimetableStranded"),
          String(stranded.count),
          ...(stranded.withBookings === 0
            ? []
            : [t("betaTimetableStrandedBooked"), String(stranded.withBookings)]),
        ]);

  const staleLine =
    stale === null
      ? null
      : factRun([
          t("betaTimetableStale"),
          String(stale.length),
          ...(staleBooked === 0 ? [] : [t("betaTimetableStrandedBooked"), String(staleBooked)]),
        ]);

  /** Everything one box's markup is, out of its row above. lib/beta/field-markup.ts holds the decision. */
  function boxFor(key: keyof TimetableFormValues) {
    return fieldMarkup({
      base: `${boxId}-${key}`,
      caption: t(BOX_CAPTIONS[key].label),
      width: BOX_CAPTIONS[key].width,
      drawn: { hint: BOX_CAPTIONS[key].hint, problem: problems[key] !== undefined },
    });
  }

  /**
   * The sentence about one box, or nothing. Inside that box's own label, bound
   * to the box by the id `boxFor` gave it rather than by sitting in its name.
   */
  function says(key: keyof TimetableFormValues) {
    const problem = problems[key];
    return problem === undefined ? null : (
      <small className="notice-error" id={boxFor(key).id.problem}>
        {t(problem)}
      </small>
    );
  }

  /**
   * One field a placed slot and this schedule disagree about, as the field's own
   * name and the two figures.
   *
   * THE UNIT COMES FROM THE FIELD AND NOT FROM A SHARED FORMATTER, which is why
   * the current gets its own arm: `20 nA` and `0.5 nA` are what this surface
   * prints a beam setting as everywhere else, and `20` beside an allowance of
   * `30` would read as two minutes figures. The other two are bare, because
   * their labels already end in `(분)` and `횟수`.
   *
   * It narrows on `field`, which is what RunValueDrift is a union over the
   * fields for: inside each arm the two figures have that field's own type and
   * no cast or coercion is needed to format them.
   */
  function driftLine(drift: RunValueDrift): string {
    const none = t("betaTimetableDriftNone");
    const [was, becomes] =
      drift.field === "beamCurrentNa"
        ? [
            drift.stored === null ? none : formatBeamCurrent(drift.stored),
            drift.scheduled === null ? none : formatBeamCurrent(drift.scheduled),
          ]
        : [
            drift.stored === null ? none : String(drift.stored),
            drift.scheduled === null ? none : String(drift.scheduled),
          ];
    return `${t(SLOT_RUN_VALUE_LABEL_KEYS[drift.field])} ${was} → ${becomes}`;
  }

  function update<K extends keyof TimetableFormValues>(key: K, value: TimetableFormValues[K]) {
    setSaved(false);
    setFailure(null);
    setProblems((previous) => ({ ...previous, [key]: undefined }));
    setValues((previous) => ({ ...previous, [key]: value }));
  }

  /**
   * Its own request, carrying the state wanted and none of the boxes, so stopping
   * a run saves nothing half typed. The boxes are left alone too: the refresh
   * brings back new props and this card's own state stands.
   *
   * WHAT IT CLOSED IS THE SERVER'S FIGURE AND NOT THE LIST THE QUESTION SHOWED. A
   * reservation can land or be withdrawn while the question is open.
   */
  async function setPlacing(wanted: boolean) {
    setSwitchFailure(null);
    setResumedWith(null);
    setClosedByStop(null);
    setSwitchPosting(true);
    const command: TimetablePlacement = { timetable: timetable.key, placing: wanted };
    const result = await postBeta<TimetablePlacementResult>(
      "/api/beta/slot-timetables/placement",
      command,
    );
    setSwitchPosting(false);
    if (!result.ok) {
      setSwitchFailure(result.failure);
      return;
    }
    if (wanted) setResumedWith(placed.length);
    else setClosedByStop(result.data.closed);
    dropQuestion();
    startRefresh(() => router.refresh());
  }

  function dropQuestion() {
    if (!asking) return;
    setAsking(false);
    switchRef.current?.focus();
  }

  function pressSwitch() {
    if (switching) return;
    if (asking) return dropQuestion();
    setSwitchFailure(null);
    if (asksFirst) return setAsking(true);
    void setPlacing(!placing);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    setSaved(false);

    // THE CARD REFUSES BEFORE THE WIRE DOES, and by the same schemas. The route
    // can only answer with a code, so a mistyped box came back as
    // `입력값을 다시 확인해주세요.` with nothing saying which box or why. It is the
    // render's own reading rather than a second one, so what is posted is the
    // schedule the card has been reporting about.
    if (reading.kind === "problems") {
      setProblems(reading.problems);
      return;
    }
    setProblems({});
    setBusy(true);

    // Built from the parsed schedule rather than from the boxes, so the request
    // carries the values the card has just read and agreed to rather than a
    // second conversion of the same strings.
    const command = { timetable: timetable.key, ...reading.schedule };
    const result = await postBeta<{ timetable: SlotTimetable }>("/api/beta/slot-timetables", command);

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    // The stored run comes back from the write, so what the card now calls
    // unchanged is what the database holds rather than what the boxes said.
    setStored(result.data.timetable);
    setValues(valuesOf(result.data.timetable));
    setSaved(true);
    router.refresh();
  }

  return (
    // `noValidate`, so the sentences this card draws are the ones a reader gets.
    // Without it the browser's bubble fires first on the boxes it does refuse,
    // in its own UI language, and stays silent about the two rules it cannot
    // see: the half-hour grid and a number box that threw away what was typed.
    <form className="product-tile-light timetable-card" onSubmit={submit} noValidate>
      <div className="timetable-head">
        <h2 className="tagline">{t(timetable.labelKey)}</h2>
        {/* Wrap the pair together below a long run name. Only the state is
            live, so changing the button label doesn't announce a second action. */}
        <div className="record-actions">
          <span className="state-badge" data-tone={placing ? "ok" : "danger"} role="status">
            {t(placing ? "betaTimetablePlacingState" : "betaTimetableHaltedState")}
          </span>
          {/* The run's name leads the accessible name, as it does on the diskette
              below, because four of these stand on the page. `aria-disabled` and
              not `disabled` for SaveButton's reason: the press is where a keyboard
              reader's focus is. */}
          <button
            ref={switchRef}
            type="button"
            className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
            aria-disabled={switching || undefined}
            aria-expanded={asksFirst || asking ? asking : undefined}
            aria-label={`${t(timetable.labelKey)} · ${t(switchLabel)}`}
            onClick={pressSwitch}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !switching) dropQuestion();
            }}
          >
            {t(switchLabel)}
          </button>
        </div>
      </div>
      {asking ? (
        <HaltQuestion
          run={t(timetable.labelKey)}
          slots={open}
          busy={switching}
          onConfirm={() => void setPlacing(false)}
          onCancel={dropQuestion}
        />
      ) : null}
      {switchFailure ? <p role="alert" className="notice notice-error">{t(switchFailure.key)}</p> : null}
      {placing ? null : <p className="meta">{t("betaTimetableHaltedNote")}</p>}
      <div role="status">
        {placing && resumedWith === placed.length ? (
          <p className="notice">{t("betaTimetableResumed")}</p>
        ) : null}
        {!placing && closedByStop !== null ? (
          <p className="notice">{factRun([t("betaTimetableHaltClosed"), String(closedByStop)])}</p>
        ) : null}
      </div>

      <div className={FIELD_PACK}>
        <label className={boxFor("anchorDate").className}>
          <span>{t("betaTimetableFieldAnchor")}</span>
          <input
            name="anchorDate"
            type="date"
            required
            disabled={busy}
            value={values.anchorDate}
            onChange={(event) => update("anchorDate", event.target.value)}
            {...boxFor("anchorDate").control}
          />
          <small id={boxFor("anchorDate").id.hint}>{t("betaTimetableFieldAnchorHint")}</small>
          {says("anchorDate")}
        </label>

        <label className={boxFor("everyWeeks").className}>
          <span>{t("betaTimetableFieldEveryWeeks")}</span>
          {/* `min` and `step` stop a browser offering a zero or a half. The
              route's schema refuses both and 0040's typeof clause is behind
              that; this is the convenience in front of them, and
              readTimetableForm is what says so in Korean when a reader gets
              past it. */}
          <input
            name="everyWeeks"
            type="number"
            min={1}
            step={1}
            required
            disabled={busy}
            value={values.everyWeeks}
            onChange={(event) => update("everyWeeks", event.target.value)}
            {...boxFor("everyWeeks").control}
          />
          <small id={boxFor("everyWeeks").id.hint}>{t("betaTimetableFieldEveryWeeksHint")}</small>
          {says("everyWeeks")}
        </label>

        {/* A `시간` BOX USED TO LEAD THIS GROUP AND THE OWNER TOOK IT OUT.
            `전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각 지정을 안하는데
            뭐하러 시간을 넣었어. 그냥 날짜만 하자.` It was a clock-time picker,
            and the measurement its comment carried is kept in
            slot-timetable-fields.ts, because the lesson was about browsers and
            not about that control: `step` is a picker interval and refuses
            nothing, so the page has to read its own boxes. The 가용시간 below is
            a number box on the same grid and is read by the same rule.

            Naming that control's own markup here would be a false positive in
            field-markup.test.ts, which reads this file's text for picker types
            and cannot tell a comment from a control. */}
        {rations ? (
          <>
            <label className={boxFor("durationMinutes").className}>
              <span>{t("betaTimetableFieldDuration")}</span>
              <input
                name="durationMinutes"
                type="number"
                step={HALF_HOUR_MINUTES}
                min={HALF_HOUR_MINUTES}
                required
                disabled={busy}
                value={values.durationMinutes}
                onChange={(event) => update("durationMinutes", event.target.value)}
                {...boxFor("durationMinutes").control}
              />
              {says("durationMinutes")}
            </label>

            <label className={boxFor("beamCurrentNa").className}>
              <span>{t("betaSlotsFieldBeamCurrent")}</span>
              {/* The same select the slot form draws, for the same reason: the
                  six settings are what the column runs at, so a seventh has
                  nowhere to be typed. */}
              <select
                name="beamCurrentNa"
                value={values.beamCurrentNa}
                disabled={busy}
                onChange={(event) => update("beamCurrentNa", event.target.value)}
                {...boxFor("beamCurrentNa").control}
              >
                {BEAM_CURRENTS_NA.map((na) => (
                  <option key={na} value={na}>
                    {formatBeamCurrent(na)}
                  </option>
                ))}
              </select>
              {says("beamCurrentNa")}
            </label>

            <label className={boxFor("ebeamLoadingCount").className}>
              <span>{t("betaSlotsFieldLoadingCount")}</span>
              {/* Not `required`, which is the one way it differs from the three
                  above it. STEP_TYPE_RULES calls the loading count `settable`,
                  so an empty box is an answer the column holds. */}
              <input
                name="ebeamLoadingCount"
                type="number"
                min={1}
                step={1}
                disabled={busy}
                value={values.ebeamLoadingCount}
                onChange={(event) => update("ebeamLoadingCount", event.target.value)}
                {...boxFor("ebeamLoadingCount").control}
              />
              {says("ebeamLoadingCount")}
            </label>
          </>
        ) : null}
      </div>

      {placing ? (
        <>
          {/* WHAT THE BOXES ABOVE PRODUCE. Always in the DOM, so a reader who cannot
              see the screen is told the dates changed rather than having them
              appear silently beside a box they just typed in. */}
          <div role="status" aria-live="polite">
            <p className="meta">
              {coming === null
                ? t("betaTimetableNextDatesUnknown")
                : /* `FACT_SEPARATOR` and not `factRun`: the second fact is six
                     dated occurrences joined on a comma, measured at four lines in
                     a 224px box at 320, which is the one thing `unbroken` must not
                     be given. */
                  `${t("betaTimetableNextDates")}${FACT_SEPARATOR}${coming.map(dated).join(", ")}`}
            </p>

            {/* AND WHAT THEY LEAVE BEHIND, WHICH IS TWO DIFFERENT STATES AND
                THEREFORE TWO NUMBERS.

                An occurrence's identity is its run and its date, so the two halves
                of a schedule behave nothing alike on a save. Moving the cadence
                moves dates: a day the new one does not name becomes a row nobody is
                coming to run. Moving the 가용시간, the current or the loading count
                moves no date at all, so every occurrence keeps its row and the
                placer's insert for it is refused as a duplicate, and the slots go on
                holding the figures the old schedule placed.

                The page used to ask only the first question and therefore answered
                `이미 열린 슬롯은 전부 이 일정에 그대로 있습니다.` while seven placed
                slots held a start time this schedule had stopped naming. That
                particular case cannot happen now, because unit 148 removed the start
                time from both sides of the comparison, and the second number is kept
                for the three fields that remain. The two cannot be one number because
                the instrument differs: an orphan is closed or deferred, and closing
                one of the second kind would spend its date for good on a day the lab
                is still running.

                LABEL THEN NUMBER ON BOTH HALVES OF EACH LINE, joined on this
                surface's middle dot. It read `· 1그중 예약이 걸린 것` and
                `· 1of those with a reservation`: the count ran straight into the
                label with no separator, and the second half put the number first
                where the first half puts it last. */}
            {consequence === "work" ? (
              <>
                <p className="notice">{strandedLine}</p>
                {/* DIRECTLY UNDER ITS OWN NUMBER, WHICH IS THE WHOLE POINT OF WHERE
                    IT SITS. Measured at 1440 with three orphans and four stale
                    slots on one card: drawn after both numbers, this sentence sat
                    112px below the number it is about and 68px below the number it
                    contradicts, with nothing but `p.meta` on either of them to say
                    which. Misreading it is not a cosmetic cost. It sends an
                    operator to close four slots whose dates the lab is still
                    running, and 0025's index spends each of those dates for good.

                    THE PAIR STAYS ADJACENT WHENEVER ONE OF THEM IS ZERO, because
                    there is then no advice to come between them, and that is the
                    case the pairing was argued for: `이 일정에 없는 열린 슬롯 · 0`
                    beside `이 일정과 값이 다른 깔린 슬롯 · 7`. The sentence
                    separates them only in the state where the two numbers mean two
                    different jobs, which is the state it exists to disambiguate. */}
                {stranded !== null && stranded.count > 0 ? (
                  <>
                    <p className="meta">{t("betaTimetableStrandedAdvice")}</p>
                    {stranded.withBookings === 0 ? null : (
                      <p className="notice notice-error">{t("betaTimetableStrandedWarning")}</p>
                    )}
                  </>
                ) : null}
                <p className="notice">{staleLine}</p>
              </>
            ) : null}
            {consequence === "settled" ? <p className="meta">{t("betaTimetableStrandedNone")}</p> : null}
            {/* Only once the cadence reads, so this and the dates line above are
                never two `fill in the boxes` sentences at the same time. */}
            {consequence === "partly" ? (
              <p className="meta">{t("betaTimetableImpactUnknown")}</p>
            ) : null}
          </div>

          {/* THE SECOND NUMBER'S RUN OF LINES, OUTSIDE THE LIVE REGION ABOVE.
              The region announces its whole subtree on every change, so a run that
              can be seven links long would be read out again on each keystroke,
              which is a region nobody can type in front of. The two counts and the
              orphan advice stay inside it, because each of those is one sentence
              that changes only when the state it names changes, so a reader is
              still told that this moved; this is the detail they
              then navigate into, and it is mostly non-empty on arrival anyway,
              because a save in some earlier session is what left these slots
              holding the old figures. */}
          {stale === null || stale.length === 0 ? null : (
            <>
              {/* ONE LINE PER SLOT AND NOT A COUNT, which is the whole of what
                  makes this actionable. The lab's decision is that the save changes
                  none of them, so every one of these is a slot somebody has to go
                  and edit, and a count alone had the operator reading the month for
                  a day it would not name.

                  THE WHOLE LINE IS THE LINK, which is the argument this surface
                  already makes wherever a name is a way somewhere: the row holds no
                  other control for a press to swallow, and what the press does is go to the thing the
                  line names, so a separate 고치기 beside it would be a second thing
                  to aim at for one destination. The word is still at the end of the
                  line, so the line says it is a way somewhere rather than relying on
                  the underline alone, and the date at the front is what keeps each
                  row's accessible name its own. D118 is why that matters: controls
                  answering to one name are unreachable to anything that finds a
                  control by name. */}
              <ul className="timetable-stale-list">
                {stale.map((row) => (
                  <li key={row.slotId}>
                    <Link className="text-link" href={slotDetailHref(row.slotId)}>
                      {[
                        dated(row.placedForDate),
                        ...row.drift.map(driftLine),
                        ...(row.bookings === 0
                          ? []
                          : [`${t("betaTimetableStaleBooked")}${FACT_SEPARATOR}${row.bookings}`]),
                        t("betaTimetableStaleFix"),
                      ].join(FACT_SEPARATOR)}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="meta">{t("betaTimetableStaleAdvice")}</p>
              {staleBooked === 0 ? null : (
                <p className="notice notice-error">{t("betaTimetableStaleWarning")}</p>
              )}
            </>
          )}
        </>
      ) : (
        <StandingSlots run={t(timetable.labelKey)} slots={open} />
      )}

      {/* The refusal said once for the card as well as once per box, because a
          long card can hold the box that was refused off the bottom of the
          screen and a press that did nothing says nothing. */}
      {refused ? <p className="notice notice-error">{t("betaTimetableProblemSummary")}</p> : null}
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
      {saved && !changed ? <p className="notice">{t("betaTimetableSaved")}</p> : null}

      {/* The run's own name is the button's subject, because a diskette's
          accessible name is the only name it has and this page holds four of
          them. SaveButton.tsx states that rule. */}
      <div className="record-actions">
        <SaveButton subject={t(timetable.labelKey)} busy={busy} busyAction="betaTimetableSaving" />
        {changed ? <p className="meta">{t("betaTimetableUnsaved")}</p> : null}
      </div>
    </form>
  );
}
