"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { Lang } from "@/lib/i18n";
import type { SlotContents } from "@/lib/beta/bookings";
import type { EquipmentOwner } from "@/lib/beta/equipment-owners";
import { dayHeading } from "@/lib/beta/slot-calendar";
import type { Slot } from "@/lib/beta/slots";
import { nameSlotsOfDay } from "@/lib/beta/slot-naming";
import { PlusIcon } from "../glyphs";
import SlotCard from "./SlotCard";
import SlotForm, { freshSlotForm, type SlotFormValues } from "./SlotForm";

/**
 * ONE DAY OF THE MONTH, FOR WHICHEVER OF THE TWO ROLES PRESSED IT.
 *
 * The same panel in the same place for both, because the two readers are asking
 * about the same day. An operator gets a + bar above the day's slots and a
 * designer does not; everything else here is identical, and `canOpen` is the
 * whole of the difference. The route is what enforces the capability, so a
 * reader who got this panel with the bar in it by any other means still cannot
 * open a slot.
 *
 * THE + BAR IS WHERE THE PAGE'S OWN 공정 슬롯 열기 WENT. `오른쪽에 나타난 섹션에
 * + 바가 있고 이걸 클릭하면 공정 슬롯을 열 수 있는 시스템.` It was a heading and
 * a nine-box form standing permanently above the list, which is a form every
 * designer read past and which said nothing about which day it would open.
 * Behind a bar on a day the operator chose, it opens with that day already in
 * it.
 *
 * Not AddButton, which is the 20px cell beside a list's heading. A bar is the
 * one thing an operator does in here, it is the first thing in the panel, and
 * a 20px glyph on a 22rem column is a control you have to find.
 *
 * AND NOT ITS OWN CLASS EITHER, WHICH IS WHAT D63 WAS ABOUT. The bar used to be
 * `.slot-open-bar`: 352×44, a 1px control border, a rounded rectangle, one
 * centred glyph and no word. A reviewer read it as an empty input before he read
 * it as a button, and he was right. That is the shape of a text field, and the
 * same stylesheet argues four rules earlier that a bordered box reads as one.
 * What makes a control not a box to type in is a word in it, so the bar is the
 * `secondary` cell carrying 공정 슬롯 열기 beside the `+`, stretched by the panel
 * the way `.rail-foot` stretches the rail's own add. Everything the owner asked
 * for survives: a bar, at the head of the panel, opening the form on the day
 * that was pressed.
 *
 * AND NOT `form: "disclosure"`, WHICH IS THE OTHER CELL IT COULD HAVE TAKEN,
 * because it carries `aria-expanded` and opens something underneath itself. A
 * disclosure reveals facts the record already holds; this opens a form that
 * writes something new. The difference is not pedantry here, it is the whole of
 * D63's own counter-argument: a caret on a text control at the head of a 22rem
 * column is a control an operator has to find, and opening a slot is the one
 * thing they came to this panel to do.
 */

/**
 * The pressed day, in the one box every step type uses.
 *
 * THIS USED TO INVENT AN HOUR AND SAY SO. An e-beam slot's schedule was a
 * `<input type="datetime-local">`, which holds a date and a time or neither, so
 * pressing a calendar day could not fill it without also choosing a clock time
 * nobody had asked for. The constant was called `DEFAULT_WINDOW_START`, it was
 * 09:00, and its own comment opened by admitting it was "the one value here
 * nobody chose". Unit 148 removed the hour from the slot, and with it the only
 * reason this function had to fill two fields and the only reason SlotForm had to
 * keep one of them alive across a step-type switch.
 */
function openFormOn(date: string, owners: readonly EquipmentOwner[]): SlotFormValues {
  return { ...freshSlotForm(owners), onDate: date };
}

export default function SlotDayPanel({
  date,
  slots,
  contents,
  owners,
  canOpen,
  lang,
  onShut,
}: {
  readonly date: string;
  readonly slots: readonly Slot[];
  /** What each slot is holding, keyed by slot id, and empty for a reader the page built none of it for. */
  readonly contents: ReadonlyMap<number, SlotContents>;
  /** Everybody the lab has named for a machine, which the one form in here offers. */
  readonly owners: readonly EquipmentOwner[];
  readonly canOpen: boolean;
  readonly lang: Lang;
  readonly onShut: () => void;
}) {
  const { t } = useLanguage();
  const [opening, setOpening] = useState(false);
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  /**
   * Focus lands here when the panel opens, once per open, because this
   * component mounts with the day.
   *
   * A disclosure normally leaves focus on its trigger and puts the revealed
   * content next to it in the DOM. This panel is the shell's second child and
   * the trigger is one of up to 42 cells before it, so a reader who pressed the
   * 3rd would have 39 days to tab past to reach what they opened. At the widths
   * where this panel replaces the calendar, the cell they pressed is not even
   * on screen. The shell hands focus back to that cell when the panel shuts, so
   * the pair is a loop rather than a one-way trip.
   */
  useEffect(() => {
    heading.current?.focus();
  }, []);

  /**
   * One level at a time. With the form open, Escape drops the form and stops
   * there, so a shell handler cannot take the panel out from under an operator
   * who has typed into it. With the form shut, it goes past this to the shell,
   * which closes the panel and hands focus back to the day.
   */
  function dropFormOnEscape(event: React.KeyboardEvent) {
    if (event.key !== "Escape" || !opening) return;
    event.stopPropagation();
    setOpening(false);
  }

  /**
   * What each card's way in is called, settled across the whole day.
   *
   * D118. THE LIST IS WHERE A NAME CAN BE MADE UNIQUE AND THE CARD IS NOT.
   * SlotCard.tsx spelled this out of its own facts and said in as many words
   * that it did not separate two windows of equal length on one day; driven,
   * both of that pair's pens answered to one name and so did both cans, and a
   * role query by name takes `.first()`. `uniqueNames` climbs only where a
   * group collides, so a day holding one CVD slot still calls it `CVD ·
   * <그 날짜>` and spends nothing on telling it apart from nobody.
   *
   * D231 MOVED WHAT IT NAMES AND NOT WHY IT IS NEEDED. The pen and the can are
   * on the slot's own page now, where there is one slot and nothing to collide
   * with. What is left on the card is the link to that page, and there is still
   * one of those per slot on one day.
   */
  const named = nameSlotsOfDay(slots, t, lang);

  return (
    <section className="slot-day-panel" aria-labelledby={headingId} onKeyDown={dropFormOnEscape}>
      {/* The day as a reader says it, never the ISO key. D57: the key was the
          title, so the one heading on this page that is not a sentence sat
          right under `2026년 11월`. The key is still what the grid's cells are
          called and what every driver presses one by; slot-calendar.ts's
          `dayHeading` says why those two have to stay apart. */}
      <h2 className="tagline" id={headingId} ref={heading} tabIndex={-1}>
        {dayHeading(date, lang)}
      </h2>

      {/* Shown at the widths where this panel is the only pane, and nowhere
          else. The day's own cell is the way back out at every other width,
          because a second press on it shuts the panel, and this control would
          be a second way to do that in the one layout that already has one.
          design-system.css holds the width it appears at.

          AFTER THE HEADING IN THE DOM AND ABOVE IT ON SCREEN, which is the one
          place on this surface where those two orders differ and it is
          deliberate. Focus lands on the heading when the panel opens, so a
          control written before it is one a forward Tab can never reach:
          driven at 800px, the keyboard path ran heading, + bar, 수정, 닫기, and
          `달력으로` never appeared, at the only width where it is the visible
          way back. The stylesheet lifts it with `order` inside the same media
          query that reveals it. */}
      <div className="slot-day-back">
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
          onClick={onShut}
        >
          {t("betaSlotsBackToMonth")}
        </button>
      </div>

      {canOpen ? (
        <>
          <button
            type="button"
            className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
            aria-expanded={opening}
            /* The date is still in the name, and the name still differs from the
               visible text, because the panel's own heading is the only thing
               saying which day this bar opens and two panels can be driven in
               one run. WCAG 2.5.3 wants the visible text inside the name, which
               `<date> · 공정 슬롯 열기` holds in both states. */
            aria-label={`${date} · ${t(opening ? "betaSlotsOpenBarClose" : "betaSlotsOpenHeading")}`}
            onClick={() => setOpening((open) => !open)}
          >
            <PlusIcon />
            {t(opening ? "betaSlotsOpenBarClose" : "betaSlotsOpenHeading")}
          </button>
          {opening ? (
            <SlotForm
              target={{ kind: "open" }}
              initial={openFormOn(date, owners)}
              owners={owners}
              onDone={() => setOpening(false)}
            />
          ) : null}
        </>
      ) : (
        /* THE WAY OUT FOR THE READER WHO CANNOT OPEN A SLOT, WHICH IS D60.

           The owner's own sentence is 여기서 공정 슬롯을 보고 클릭해서 신청하는
           식으로, and the row measured what a designer actually got: 0 controls
           in a 352×625 panel against the operator's 7. They could read a slot's
           facts and then had nowhere to go, because booking lives in the chip's
           own `BookingPanel` and nothing here pointed at it.

           A ROUTE AND NOT A FORM, AND THE BOUNDARY IS NOT MOVED. Booking starts
           from a chip's step because the question is which step goes in this
           slot, and a slot knows nothing about either. So this is one sentence
           saying where the gesture starts, with the link in it, which is the
           shape the page's own intro already uses to send a reader to the
           notices.

           WHERE THE + BAR IS, which makes `canOpen` decide which of two things
           heads the panel rather than whether anything does. The operator gets
           the control that opens a slot and the designer gets the sentence that
           says where asking for one begins, in the same place, so neither
           panel's head is empty.

           ONLY ON A DAY THAT HAS ONE, which a second reader caught. The
           sentence opens `이 슬롯에`, and on an empty day there is no slot for
           `이` to point at: the panel would offer a route to commission a thing
           it is about to say does not exist. The day's own
           `열린 공정 슬롯이 없습니다` below is the whole of what an empty day has
           to say to a designer. */
        slots.length === 0 ? null : (
          <p className="notice slot-guide">
            {t("betaSlotsBookFromChipBefore")}
            <Link className="text-link" href="/chips">
              {t("betaSlotsBookFromChipLink")}
            </Link>
            {t("betaSlotsBookFromChipAfter")}
          </p>
        )
      )}

      {/* The same sentence the day's own cell says in its name, so a reader who
          pressed an empty day is told the same thing by the cell and by the
          panel rather than two differently worded nothings. */}
      {slots.length === 0 ? <p className="notice">{t("betaSlotsDayNone")}</p> : null}
      {named.map(({ slot, name }) => (
        <SlotCard
          key={slot.id}
          slot={slot}
          subject={name}
          contents={contents.get(slot.id) ?? null}
          lang={lang}
        />
      ))}
    </section>
  );
}
