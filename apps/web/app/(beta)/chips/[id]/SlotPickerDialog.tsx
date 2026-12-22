"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import {
  SLOT_INTAKE_KEYS,
  slotIntakeOf,
  type SlotIntake,
  type SlotRations,
  thicknessFacts,
} from "@/lib/beta/booking-verdict";
import { FACT_SEPARATOR, NBSP, withUnit } from "@/lib/beta/fact-run";
import type { SeatAsk, SeatCensus } from "@/lib/beta/loading-seats";
import type { PersonNames } from "@/lib/beta/person-name";
import { RECORD } from "@/lib/beta/record-shape";
import { nameSlotsOfPick } from "@/lib/beta/slot-pick-naming";
import { formatBeamCurrent, type SlotStepType } from "@/lib/beta/slot-step-types";
import type { DictKey } from "@/lib/i18n";
import { ChevronLeftIcon } from "../../glyphs";

/**
 * Where a designer chooses the window, which is a dialog and no longer a run of
 * cards down the page.
 *
 * `슬롯을 왜 다 주루룩 보여주냐... 보기 안좋네. 이거는 슬롯 선택을 누르면 팝업창이
 * 뜨고 거기 목록에서 고르게 하는게 좋을듯.` Six open windows inline is six cards
 * of conditions a designer scrolls past to reach the one control the panel
 * exists for, and the conditions are what make each card tall. The list is the
 * same list. What changed is that it is only on screen while somebody is
 * choosing from it, and that a row says what it is offering only when they are
 * looking at that row.
 *
 * `showModal()` carries the whole of the modal behaviour: Escape, focus in and
 * back out, and the inert page behind. `inert` is the only declaration that
 * takes a painted subtree out of the tab order and the accessibility tree
 * together, and `showModal()` is how the platform applies it to everything that
 * is not this element, so there is no portal and no `z-index` here.
 *
 * `pending` is the row being looked at; the panel learns nothing until 확인:
 * `확인 누르면 팝업창 닫히면서 슬롯 선택되는 식으로.`
 */

/**
 * One slot a designer may commission this work into, flattened by the page for
 * the wire.
 *
 * IT LIVES HERE AND NOT ON THE PANEL, which is where it was until this unit.
 * Every field on it is a fact this dialog renders, and the panel now shows one
 * of them: the window the designer settled on. Keeping the type beside its one
 * renderer is also what stops the panel and the dialog importing each other.
 */
export interface BookableSlotView {
  readonly id: number;
  /** Which flow step type this slot runs, bridged on the server so the panel can filter without the registry. */
  readonly flowStepType: string;
  /** Which machine's slot this is, which is what decides whether a row names its run. slot-pick-naming.ts says why it is this and not the flow type above. */
  readonly slotStepType: SlotStepType;
  /** Whether this slot takes a commission or a standalone step, bridged for the same reason. */
  readonly takesCommission: boolean;
  /** The process this slot runs, as a dictionary key: the page has the clock, this component has the language. */
  readonly stepTypeKey: DictKey;
  /** Already in the lab's clock or on its calendar, formatted by the page, because lab-time.ts has no business in a client bundle. */
  readonly when: string;
  readonly beamCurrentNa: number | null;
  /** What this slot still has to give. A window answers in minutes; a date slot answers that there is no limit. */
  readonly rations: SlotRations;
  /** What the operator wants whoever commissions into this to know, in their own words, shown exactly as typed. */
  readonly operatorMemo: string | null;
  readonly hasRequirements: boolean;
  /** The 담당자 of the machine this slot runs on, or nobody. Both names, because person-name.ts owns the choice between them. */
  readonly owner: PersonNames | null;
  /** The square the slot's requirement set asks a designer to cut to, or null for a slot that requires nothing. */
  readonly chipSquareMm: number | null;
  /**
   * What this window's loadings hold and what is already in them, or null for a
   * window stating no loading count and for every date slot. The exposure kind
   * is not on this type: one page holds a panel per body and each body asks for
   * its own kind, so the kind belongs to the panel and the census to the slot.
   */
  readonly census: SeatCensus | null;
  /**
   * True when this chip already holds a booking in this slot.
   *
   * A FACT AND NOT A REFUSAL, which is why it is separate from the intake state:
   * a chip may put two bodies into one run and the lab does it regularly, so the
   * row stays choosable.
   */
  readonly holdsThisChip: boolean;
}

export default function SlotPickerDialog({
  open,
  slots,
  seatAsk,
  chosenId,
  onConfirm,
  onClose,
}: {
  open: boolean;
  slots: readonly BookableSlotView[];
  /** Which kind of exposure the body asks for, or null for a standalone step, which asks for none. */
  seatAsk: SeatAsk | null;
  /** The window the panel is holding, which is the row this reopens on. */
  chosenId: number | null;
  onConfirm: (slotId: number) => void;
  onClose: () => void;
}) {
  const { t, lang } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<number | null>(null);
  const headingId = useId();

  // Every way out of the dialog goes through the element's own `close`, so
  // Escape and 취소 and 확인 are one transition rather than three.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setPending(chosenId);
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open, chosenId]);

  const named = nameSlotsOfPick(slots, t, lang);

  return (
    <dialog ref={dialog} className="slot-pick-dialog" aria-labelledby={headingId} onClose={onClose}>
      {/* The element stays mounted while its contents do not: `showModal` is a
          method on it, and a ref to something React has not rendered is null. */}
      {open ? (
        <>
          <h2 className="tagline" id={headingId}>
            {t("betaBookPickDialogHeading")}
          </h2>
          <p className="step-sum">{t("betaBookPickDialogIntro")}</p>
          <ul className="slot-pick-dialog-list">
            {named.map(({ slot, facts, name }) => (
              <SlotRow
                key={slot.id}
                slot={slot}
                facts={facts}
                name={name}
                intake={slotIntakeOf(slot.rations, slot.census, seatAsk)}
                selected={pending === slot.id}
                t={t}
                onSelect={() => setPending(slot.id)}
              />
            ))}
          </ul>
          <div className="record-actions">
            {/* `aria-disabled` and never `disabled`: a `disabled` element cannot
                hold focus, so a reader who reaches this control before choosing
                a row would be dropped to the document the moment a row changed
                its state.

                `data-idle` is what draws it faint while no row is chosen, and it
                is this dialog's own word rather than a style on `aria-disabled`,
                because most of the surface marks a spent button with that and
                keeps it blue. */}
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-disabled={pending === null || undefined}
              data-idle={pending === null || undefined}
              onClick={() => {
                if (pending === null) return;
                onConfirm(pending);
                dialog.current?.close();
              }}
            >
              {t("betaBookPickDialogConfirm")}
            </button>
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              onClick={() => dialog.current?.close()}
            >
              {t("betaBookPickDialogCancel")}
            </button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}

/**
 * One window in the list: `목록은 슬롯 날짜 / 담당자만 보이다가.` Its facts at
 * rest, and what it is offering once it is the chosen row.
 *
 * THE SENTENCE ABOVE ASKED FOR TWO AND THE OWNER LATER ASKED FOR A THIRD.
 * `CVD 슬롯 예약 시에 PE oxide/LP oxide 슬롯 여부를 확인할 수가 없음.` A day and
 * a 담당자 name one window where every row is one machine, and the lab runs two
 * oxide furnaces under one 담당자, so on a CVD day those two facts named both of
 * them identically. slot-pick-naming.ts decides which facts a row states and in
 * what order, and this draws the list it hands back, so the row cannot say
 * something its own control does not answer to.
 *
 * A FOURTH THAT ONLY THE ROWS THAT NEED IT CARRY. Two e-beam windows of one day
 * are one machine and one 담당자 as well, and the e-beam has no furnace to name,
 * so the list has further facts a colliding pair climbs to and a row standing
 * alone never shows. That is still `목록은 슬롯 날짜 / 담당자만 보이다가` for
 * every row the sentence was written about: a rung is on a row only where the
 * alternative is two rows a designer cannot tell apart.
 *
 * A RECORD, AND THERE IS NO LONGER A SECOND SHAPE TO PICK. record-shape.ts used
 * to ask the caller what one record says, and this one answered "a day and a
 * name" because the operator's paragraph had moved inside the expansion. The
 * shape is the container's now: this list is a dialog's own, not a
 * `.record-list`, so the head stacks and the detail opens under the name, which
 * is what the sentence above was choosing anyway.
 *
 * `fact-warn` AND NOT `notice notice-warn`: `.notice` paints
 * `--color-canvas-parchment`, which is this dialog's own fill, so a notice box
 * in here is an invisible box, and design-system.css gives `fact-warn` as `the
 * same fact at listing scale ... where a box would be a box per row`. The
 * warning hue and not the danger hue, because a full window is a fact about the
 * lab's week and not a refusal of anything this designer did.
 */
function SlotRow({
  slot,
  facts,
  name,
  intake,
  selected,
  t,
  onSelect,
}: {
  slot: BookableSlotView;
  /**
   * What this row states, in order, from slot-pick-naming.ts. The first one
   * carries the row's weight, and the last ones are whatever the name ladder
   * had to reach to tell this row from another, which is most often nothing.
   */
  facts: readonly string[];
  name: string;
  intake: SlotIntake;
  selected: boolean;
  t: (key: DictKey) => string;
  onSelect: () => void;
}) {
  const blocked = intake.kind !== "open";
  const [lead, ...rest] = facts;

  return (
    <li className={RECORD} data-chosen={selected} data-blocked={blocked}>
      <button
        type="button"
        className="slot-pick-row-name"
        aria-expanded={selected}
        aria-disabled={blocked || undefined}
        /* Built from the same facts this row draws, so the name contains the
           visible text and WCAG 2.5.3 holds by construction.

           IT HELD FOR THE ROWS NOTHING COLLIDED WITH AND NOT FOR THE REST,
           which is what unit 157 found. The tail `uniqueNames` appends was not
           in the list this line calls `facts`, so two e-beam windows of
           2026-12-08 both printed `2026-12-08 · 담당자 없음` here and answered
           to `· #29` and `· #1`. The facts now spell the name whole. */
        aria-label={name}
        onClick={() => {
          if (blocked) return;
          onSelect();
        }}
      >
        <span>
          <span className="body-strong">{lead}</span>
          {/* THE SEPARATOR IS A TEXT NODE AND NOT A JOIN, which is the half of
              D325 a shared string does not reach on its own. The lead fact
              carries `body-strong`, so this run is elements and there is nothing
              to call `.join` on. What the constant buys is the bytes, and they
              still carry the rule across the markup: the U+00A0 it opens with
              lands between the previous `<span>`'s last glyph and the mark, and
              an inline box boundary is not a break opportunity, so the mark
              cannot leave the fact it follows. The plain space it closes with is
              the one place this run may break.

              It is also what keeps `aria-label` above holding the row's visible
              text character for character, because slot-pick-naming.ts joins the
              name out of these same facts with this same constant. */}
          {/* KEYED BY POSITION BECAUSE A FACT IS CONTENT AND NOT AN IDENTITY,
              which is D330. This was `key={fact}`, and that spelling claims two
              facts on one row can never read the same. Nothing holds that claim
              up: the row states a process name, a time, an owner and then
              whichever tiebreakers `uniqueNames` appended, and no rule anywhere
              says a tiebreaker cannot one day read like one of them. It is
              unreachable today, which is why this is one token and not a round.
              The list is derived fresh per render in a fixed order and nothing
              inserts into or reorders it, which is the case React's own guidance
              keeps the index for. */}
          {rest.map((fact, at) => (
            <Fragment key={at}>
              {FACT_SEPARATOR}
              <span>{fact}</span>
            </Fragment>
          ))}
        </span>
        {/* The disclosure's own chevron, turned by the same `aria-expanded`
            rule. None on a row that will not open. */}
        {blocked ? null : <ChevronLeftIcon />}
      </button>
      {/* THE REFUSAL AND THE PAIR BEHIND IT, WHICH IS WHAT IS LEFT OF D117.
          That row was written against the list this dialog replaced, where the
          cards carried no seat figure and a designer refused for seats could
          only press rows one by one to find a window that would take them.
          `slotIntakeOf` runs per row here, so the refusal is already on every
          row that cannot take this request before anything is pressed, and the
          remedy the row asked for is closed.

          What was still missing is the arithmetic. `slotIntakeOf` returns the
          ceiling and what is already against it, and this line printed the
          sentence and dropped both, so `자리가 남지 않았습니다` read the same on
          a window one seat short as on a window with nothing left at all.
          booking-verdict.ts states the rule this breaks in as many words: a
          verdict carrying only a boolean is one a designer cannot act on, and
          the gate's own `loading_full` block prints exactly this pair.

          `no_time` carries no figures, because there is nothing left to say
          past the sentence: the window is out of minutes and the remaining
          count is zero by construction. */}
      {blocked ? (
        <p className="fact-warn slot-pick-row-why">
          {t(SLOT_INTAKE_KEYS[intake.kind])}
          {intake.kind === "no_seat" ? (
            <>
              {" "}
              {`${t("betaBookSeats")}${NBSP}${intake.seats}`}
              {FACT_SEPARATOR}
              {`${t("betaBookSeatsTaken")}${NBSP}${intake.taken}`}
            </>
          ) : null}
          {intake.kind === "no_window" ? ` ${thicknessFacts(intake, t)}` : null}
        </p>
      ) : null}
      {slot.holdsThisChip ? <p className="step-sum">{t("betaBookSlotHoldsThisChip")}</p> : null}
      {selected ? <SlotConditions slot={slot} t={t} /> : null}
    </li>
  );
}

/**
 * What the chosen window is offering, in the order the owner named them:
 * `상세조건(칩 크기&전류조건&로딩횟수&남은 가용시간 등)`, where the `등` is the
 * operator's note and whether a layout has to satisfy anything.
 *
 * A fact the slot does not have is left out rather than shown empty, which is
 * the idiom `.slot-facts` is read with everywhere else on this surface. The two
 * that are always there are the loadings and the time, because "this window
 * rations no seats" and "there is no limit" are answers rather than absences.
 */
function SlotConditions({
  slot,
  t,
}: {
  slot: BookableSlotView;
  t: (key: DictKey) => string;
}) {
  return (
    <>
      <dl className="slot-facts">
        {slot.chipSquareMm === null ? null : (
          <>
            <dt>{t("betaBookSlotChipSquare")}</dt>
            <dd>
              {`${withUnit(String(slot.chipSquareMm), "mm")}\u00a0×\u00a0${withUnit(String(slot.chipSquareMm), "mm")}`}
            </dd>
          </>
        )}
        {slot.beamCurrentNa === null ? null : (
          <>
            <dt>{t("betaSlotsBeamCurrent")}</dt>
            <dd>{formatBeamCurrent(slot.beamCurrentNa)}</dd>
          </>
        )}
        <dt>{t("betaSlotsLoadingCount")}</dt>
        <dd>
          {slot.census === null ? t("betaSlotsSeatsUnlimited") : slot.census.loadings}
        </dd>
        <dt>{t("betaBookRemaining")}</dt>
        <dd>
          {slot.rations.kind === "minutes" ? (
            <>
              {withUnit(String(slot.rations.remainingMinutes), t("betaSlotsMinutes"))}
              {" / "}
              {withUnit(String(slot.rations.durationMinutes), t("betaSlotsMinutes"))}
            </>
          ) : (
            t("betaSlotsIntakeUnlimited")
          )}
        </dd>
      </dl>
      {slot.operatorMemo === null ? null : <p className="step-sum">{slot.operatorMemo}</p>}
      {slot.hasRequirements ? <p className="step-sum">{t("betaBookSlotHasRequirements")}</p> : null}
    </>
  );
}
