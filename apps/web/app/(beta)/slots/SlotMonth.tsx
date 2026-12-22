"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { factRun } from "@/lib/beta/fact-run";
import {
  monthGrid,
  monthHeading,
  monthToOpen,
  monthsWithSlots,
  sameMonth,
  stepMonth,
  weekdayColumnNames,
  type MonthKey,
  type MonthTally,
} from "@/lib/beta/slot-calendar";
import { STEP_TYPE_RULES } from "@/lib/beta/slot-step-types";
import { SLOT_TIMETABLE_SHAPES } from "@/lib/beta/slot-timetables";
import type { Lang } from "@/lib/i18n";
import type { SlotContents } from "@/lib/beta/bookings";
import type { EquipmentOwner } from "@/lib/beta/equipment-owners";
import type { Slot } from "@/lib/beta/slots";
import SlotDayPanel from "./SlotDayPanel";

/**
 * THE MONTH IS THE PAGE. `여기에 캘린더를 하이라이트로 넣어주면 좋을 것 같아.
 * 이번 달 캘린더를 메인 하이라이트로 보여주는 게 좋을것 같아. 여기서 공정 슬롯을
 * 보고 클릭해서 신청하는 식으로.`
 *
 * What it replaced was a vertical stack of cards with the operator's form
 * bolted above it. A stack answers "what is open" one card at a time and says
 * nothing about the shape of the month, which is the fact both readers here are
 * actually working on: a designer picking a day they can get their chip onto,
 * and an operator filling the days the machine is free.
 *
 * ONE PANEL FOR BOTH ROLES, and the difference between them is what the panel
 * offers inside it. `공정 관리자는 캘린더 날짜를 눌러서 공정 슬롯을 열어줄 수
 * 있음` and `일반 유저는 캘린더에 적힌 공정 슬롯을 클릭하면 공정 관리자와 동일하게`
 * are the same gesture reaching the same place. Two panels would be the
 * capability decided twice, once in the layout and once in the controls, and
 * the layout's copy would be the one nothing enforces. The route is what
 * enforces it; `canOpen` here only decides whether the + bar is drawn.
 *
 * THE SLIDE IS THE SHELL'S COLUMNS AND NOT A TRANSFORM. `애니메이션으로 캘린더가
 * 왼쪽으로 슬쩍 움직이면서 오른쪽에 섹션이 나타남.` A translate would move the
 * paint and leave every cell's hit area and focus ring where it was, so a
 * reader would be pressing a day one column to the left of the one they can
 * see. design-system.css owns the transition and says what the browser does
 * with it.
 */

export default function SlotMonth({
  slots,
  contents,
  owners,
  today,
  openDate,
  canOpen,
  lang,
}: {
  readonly slots: readonly Slot[];
  /**
   * What each slot is holding, read once by the page and handed down to the day
   * panel, which is where the cards are.
   *
   * It is not in a cell's own summary, deliberately: a cell gives a mark about a
   * dozen characters and a holding is a chip's name and a person's, so the month
   * would say either nothing useful or somebody else's work at a glance. The
   * card is where this surface already puts a slot's details.
   */
  readonly contents: ReadonlyMap<number, SlotContents>;
  /** Everybody the lab has named for a machine. Read once by the page and handed down, because every form in here offers the same list. */
  readonly owners: readonly EquipmentOwner[];
  /**
   * The lab's date, from the server. Not read from the browser's clock here,
   * because the server has already rendered this grid once and a client that
   * disagreed about today would re-render a different month under the reader.
   */
  readonly today: string;
  /**
   * The day a link asked for, or nothing. The grid opens on that day's month
   * with its panel already up, which is how anything outside this page sends a
   * reader to one day; slot-calendar.ts's slotDayHref says what needs that.
   *
   * ONE VALUE SINCE D231, WHERE IT USED TO TRAVEL BESIDE A SLOT ID. The id named
   * which card on the day arrived with its pen open, and the pen is on the
   * slot's own page now, so the thing a link carries is a path rather than a
   * signal the panel had to match against its cards.
   *
   * It is a starting state and never a controlled value. Pressing a cell moves
   * the panel and leaves the parameter in the URL where it was, exactly as
   * pressing a chevron already moves the month without saying so, so the one
   * link cannot keep snapping the panel back to the day it named.
   */
  readonly openDate: string | null;
  /** Whether this reader may open a slot, which is the whole of what the two roles differ by here. */
  readonly canOpen: boolean;
  readonly lang: Lang;
}) {
  const { t } = useLanguage();
  /**
   * Every month that holds anything, which is D59's answer and which the grid
   * cannot give because the grid is one month.
   *
   * Over `slots` and not over `byDate`, so the figure is slots rather than days:
   * two windows on one Friday are two places a designer can take.
   *
   * ABOVE THE STATE BECAUSE THE OPENING MONTH IS DRAWN FROM IT, which is D207.
   * The run is already the answer to "where is anything", so the month to open on
   * is a read of it rather than a second pass over the list.
   */
  const elsewhere = useMemo(
    () => monthsWithSlots(slots.map((slot) => slot.schedule.onDate)),
    [slots],
  );

  const [month, setMonth] = useState<MonthKey>(() => monthToOpen(openDate, today, elsewhere));
  /** The day whose panel is up, or nothing at all. */
  const [selected, setSelected] = useState<string | null>(openDate);
  /**
   * The grid, so closing the panel can hand focus back to the day that opened
   * it. A ref per cell would be a map of up to 42 entries to keep in step with
   * the month; one container plus the `data-date` each cell already carries is
   * the same answer in three lines.
   */
  const grid = useRef<HTMLDivElement>(null);
  /** The day a shut is returning focus to, read by the effect below and then cleared. */
  const returnTo = useRef<string | null>(null);

  /**
   * Which slots are on which day, once per list rather than once per cell. The
   * grid asks this question up to 42 times a render and the list is the same
   * list every time.
   */
  const byDate = useMemo(() => {
    const index = new Map<string, readonly Slot[]>();
    for (const slot of slots) {
      const date = slot.schedule.onDate;
      index.set(date, [...(index.get(date) ?? []), slot]);
    }
    return index;
  }, [slots]);

  const cells = useMemo(() => monthGrid(month), [month]);
  const weekdays = useMemo(() => weekdayColumnNames(lang), [lang]);

  /**
   * What one slot says in a cell, which is the process and nothing else. A
   * window's start time led it until `이빔도 실제 장비 사용 시각까지는 슬롯에
   * 보여주지 말자.` took the hour off this surface.
   *
   * A PLACED SLOT NAMES ITS RUN RATHER THAN ITS MACHINE, in the short form the
   * cell has room for. Both oxide runs open a `cvd` slot, so the step type
   * reads `CVD` for each of them and only the run's own label tells them apart.
   * Measured at 1440 on a Friday holding the placed LP run, the placed dicing
   * run, a hand-opened CVD slot and two hand-opened e-beam windows: `LP Oxide`,
   * `다이싱`, `CVD`, `e-beam 노광`, `e-beam 노광`.
   *
   * THAT LAST PAIR IS WHERE THE LABEL RUNS OUT. ebeam_window's markLabelKey is
   * the step type's own label, so two e-beam slots on one day read alike here
   * and no label separates them. SlotCard.tsx says what that costs a reader who
   * cannot see the screen.
   *
   * It feeds the cell's accessible name through nameOf below, so the day a
   * keyboard reader hears is the day the screen shows.
   */
  function summaryOf(slot: Slot): string {
    return slot.placedBy === null
      ? t(STEP_TYPE_RULES[slot.stepType].labelKey)
      : t(SLOT_TIMETABLE_SHAPES[slot.placedBy].markLabelKey);
  }

  /**
   * A day's name is its date and then everything the cell says, because the
   * cell shows the day of the month and the month is only in the heading above
   * the grid. Without the date in here, a reader who cannot see the grid gets
   * thirty-five cells called `24`.
   *
   * JOINED ON THE MIDDLE DOT AND NEVER ON A COMMA. It was a comma, which reads
   * fine and is undriveable: every verb in the verification harness that takes
   * a control to press splits its argument on `,`, so the one cell on this page
   * carrying two slots was the one cell no screenshot, no field measurement and
   * no motion trace could open. The dot is the separator this surface already
   * spells every icon control's name with.
   */
  function nameOf(date: string, daySlots: readonly Slot[]): string {
    const says = daySlots.length === 0 ? [t("betaSlotsDayNone")] : daySlots.map(summaryOf);
    return [date, ...says].join(" · ");
  }

  function stepTo(months: number) {
    setMonth((current) => stepMonth(current, months));
    // The panel named a day in the month being left, so it goes too rather than
    // standing over a grid that no longer holds its date.
    setSelected(null);
  }

  /**
   * The same move as `stepTo`, to a month named rather than counted.
   *
   * It drops the panel for `stepTo`'s reason, and it does so even when the
   * month pressed is the one already on screen: that press is the reader asking
   * for the month rather than for a day, and leaving a day panel standing over
   * it would answer a question they had just closed.
   */
  function goTo(next: MonthKey) {
    setMonth(next);
    setSelected(null);
  }

  function shutPanel() {
    returnTo.current = selected;
    setSelected(null);
  }

  /**
   * Focus back onto the day that opened the panel, after the render that shut
   * it. In the handler it does not work and the reason is worth writing down:
   * the state update has not been applied yet, so at the widths where the panel
   * replaces the calendar the cell is still `display: none` and `focus()` on it
   * is a no-op. A keyboard reader then lands at the top of the document.
   */
  useEffect(() => {
    const date = returnTo.current;
    if (selected !== null || date === null) return;
    returnTo.current = null;
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)?.focus();
  }, [selected]);

  /**
   * On the shell rather than on the panel, so it works from a day's cell as
   * well as from inside the panel. The panel's own handler stops an Escape that
   * belongs to the form it is holding, so this never reaches a half-typed slot.
   */
  function shutOnEscape(event: React.KeyboardEvent) {
    if (event.key !== "Escape" || selected === null) return;
    shutPanel();
  }

  return (
    <div
      className="slot-month-shell"
      data-panel={selected === null ? "shut" : "open"}
      onKeyDown={shutOnEscape}
    >
      <div className="slot-month">
        {/* The month, between the two steps to its neighbours. Stepping is here
            because listOpenSlots hands this component every slot that is still
            open, so a window in December is a slot a designer can book and a
            calendar locked to this month is a page that hides it. No read
            behind either control: the list is already complete. */}
        <div className="slot-month-head">
          {/* `.icon-btn`, which is the surface's one glyph-cell grammar. A
              month step is not one of the owner's six gestures, but it is the
              same 20px bordered cell doing the same job, and a second cell
              shape would be a grammar design-review counts against. */}
          <button
            type="button"
            className="icon-btn"
            aria-label={`${monthHeading(stepMonth(month, -1), lang)} · ${t("betaSlotsMonthPrev")}`}
            onClick={() => stepTo(-1)}
          >
            <Chevron towards="start" />
          </button>
          <h2 className="tagline">{monthHeading(month, lang)}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={`${monthHeading(stepMonth(month, 1), lang)} · ${t("betaSlotsMonthNext")}`}
            onClick={() => stepTo(1)}
          >
            <Chevron towards="end" />
          </button>
        </div>

        {/* The weekday names are in the same grid as the cells rather than in a
            row of their own above it, which is what keeps a name over its own
            column at every width without either of them stating a width. */}
        <div className="slot-month-grid" ref={grid}>
          {weekdays.map((name) => (
            <span className="slot-weekday" key={name}>
              {name}
            </span>
          ))}
          {cells.map((cell) => {
            const daySlots = byDate.get(cell.date) ?? [];
            return (
              <button
                key={cell.date}
                type="button"
                className="slot-day"
                data-date={cell.date}
                data-in-month={cell.inMonth}
                // The day the lab is on, which is the one cell a reader locates
                // the rest from.
                aria-current={cell.date === today ? "date" : undefined}
                // It discloses the panel, so it says whether the panel is open.
                // It is also the way back out: a second press on the open day
                // shuts it, which is the contract this attribute makes.
                aria-expanded={cell.date === selected}
                aria-label={nameOf(cell.date, daySlots)}
                onClick={() => (cell.date === selected ? shutPanel() : setSelected(cell.date))}
              >
                <span className="slot-day-number">{cell.dayOfMonth}</span>
                {daySlots.map((slot) => (
                  <span className="slot-day-mark" key={slot.id}>
                    {summaryOf(slot)}
                  </span>
                ))}
              </button>
            );
          })}
        </div>

        {/* WHERE ELSE ANYTHING IS OPEN, WHICH IS D59.

            `listOpenSlots` hands this component every slot that is still open
            and the grid draws one month, so a designer whose November is empty
            had no way to learn whether March held a window except pressing a
            chevron until one appeared. Their question is when the next place
            is. This answers it from the list already in hand.

            UNDER THE GRID AND NOT IN THE MONTH HEAD. The head is the month and
            its two neighbours, which is a statement about where the reader is;
            this is a statement about every month, so it belongs after the thing
            it is qualifying rather than over it. It is also the one run on this
            page whose length the lab decides, and a head that grew with the
            horizon would push the grid down.

            THE MONTH ON SCREEN IS IN THE RUN AND MARKED. Left out, the run
            would be a list of elsewheres a reader has to read against the
            heading above to place themselves; in it, the run is the whole
            answer and the mark says which one they are standing in.

            NOT SHOWN WHEN THE ONLY MONTH WITH ANYTHING IS THE ONE ON SCREEN,
            because then the grid already shows all of it and this would be the
            same fact said twice. The page's own `betaSlotsEmpty` covers the
            case where there is nothing at all, so there is no third state in
            here. */}
        {elsewhere.length === 0 || (elsewhere.length === 1 && sameMonth(elsewhere[0].month, month)) ? null : (
          <div className="slot-month-elsewhere">
            <p className="meta">{t("betaSlotsMonthsWithSlots")}</p>
            {elsewhere.map((tally) => (
              <MonthStep
                key={`${tally.month.year}-${tally.month.month}`}
                tally={tally}
                here={sameMonth(tally.month, month)}
                lang={lang}
                onPress={() => goTo(tally.month)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Mounted only while a day is chosen. Kept in the DOM and clipped to a
          zero-width column was the alternative, and it leaves every control in
          the panel focusable inside a box nobody can see, which is the exact
          defect `drive reach` exists to catch.

          `key` ON THE DATE, AND IT IS LOAD-BEARING. Without it React keeps one
          instance across a change of day, because the element's type and
          position are the same, and the panel's state outlives the day it
          belongs to. Driven: with the + bar's form open on the 24th, pressing
          the 25th left the heading, the bar's name and the cards all saying the
          25th while the form's start box still read `2026-11-24T09:00`. An
          operator would have opened a slot on the day they had just left.
          SlotForm seeds its boxes from `initial` once, in useState, which is
          correct for a form and is exactly why the panel has to be a new one
          per day. The same key is what makes the panel's focus effect run once
          per open rather than once per page. */}
      {selected === null ? null : (
        <SlotDayPanel
          key={selected}
          date={selected}
          slots={byDate.get(selected) ?? []}
          contents={contents}
          owners={owners}
          canOpen={canOpen}
          lang={lang}
          onShut={shutPanel}
        />
      )}
    </div>
  );
}

/**
 * One month that holds something, and the press that goes there.
 *
 * `quiet`, WHICH IS THE RUNG DEFINED FOR EXACTLY THIS. action-weight.ts calls
 * it "an action that repeats once per row, and which has to stay light
 * precisely because it repeats", and the lab's horizon decides how many of
 * these there are. `secondary` would put a run of Action Blue rings under a
 * calendar the doc wants surrounded by near-invisible UI, and this page's
 * subject is the grid above it.
 *
 * THE COUNT IS IN THE LABEL BECAUSE IT IS THE WHOLE OF WHY A READER WOULD
 * PRESS. `12월` alone says a month exists, which they knew; `12월 · 4` says
 * what is in it.
 *
 * THE DOT AND THE SPELLED-OUT NAME ARE BOTH A SECOND READER'S CATCH, and the
 * defect they close is that the first draft read as a date. A bare figure after
 * a month, under a calendar, is a day: `2026년 12월 13` is the thirteenth of
 * December and `December 2026 13` is worse. The dot is this surface's separator
 * for two facts sharing a line, so it breaks the reading the eye was making,
 * and the accessible name says the figure out loud because a screen reader gets
 * no dot to go on. Those are two different readers and they needed two
 * different answers; the visible text stays short because the run is four
 * capsules under the page's subject.
 *
 * `aria-current="true"` AND NOT `"date"`. The day cells use `date` for the day
 * the lab is on, which is a fact about the calendar; this is the page's own
 * state, which is what the bare `true` is for. A reader who cannot see the run
 * is told which month they are in rather than having to hold the heading above
 * the grid in mind.
 */
function MonthStep({
  tally,
  here,
  lang,
  onPress,
}: {
  readonly tally: MonthTally;
  readonly here: boolean;
  readonly lang: Lang;
  readonly onPress: () => void;
}) {
  const { t } = useLanguage();
  const heading = monthHeading(tally.month, lang);
  return (
    <button
      type="button"
      className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
      aria-current={here ? "true" : undefined}
      aria-label={`${heading} · ${t("betaSlotsMonthSlotCount")} ${tally.count}`}
      onClick={onPress}
    >
      {/* The mark comes from the declaration and the name above keeps its plain
          space, which is the split D337 settled. The two are not one string: the
          name prepends what the figure is (`이 달의 슬롯`) and the visible run
          cannot afford those words, so spelling the mark once in each is the
          only place on this control where the two legitimately differ. */}
      {factRun([heading, String(tally.count)])}
    </button>
  );
}

/**
 * The two steps to the months either side.
 *
 * DRAWN HERE AND NOT IN glyphs.tsx, which another unit owns this wave. It is
 * also the one shape on this surface that is not one of the owner's six
 * gestures: his list is 저장, 내려받기, 취소, 추가, 편집 and 삭제, and a month
 * step is navigation rather than an action on a record.
 *
 * A chevron rather than the words 이전 달 and 다음 달, which is the one place a
 * picture beats a word here: this tile is the page's highlight and the doc wants
 * the UI around a highlight near-invisible, while four words either side of the
 * month are the loudest thing on it. Everything else about it is glyphs.tsx's,
 * including the 14px box, the 24-unit viewBox and the aria-hidden that keeps the
 * name on the button.
 */
function Chevron({ towards }: { readonly towards: "start" | "end" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={towards === "start" ? "M15 4.5 7.5 12 15 19.5" : "M9 4.5 16.5 12 9 19.5"} />
    </svg>
  );
}
