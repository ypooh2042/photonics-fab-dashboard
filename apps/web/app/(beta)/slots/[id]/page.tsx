import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "../../glyphs";
import SlotControls from "../SlotControls";
import SlotHoldings from "../SlotHoldings";
import SlotSeats from "../SlotSeats";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { deferChoicesOf, deferDestinationsOf, slotContentsFor } from "@/lib/beta/bookings";
import { slotHasLoading } from "@/lib/beta/ebeam-jobs";
import { FACT_SEPARATOR, factRun, withUnit } from "@/lib/beta/fact-run";
import { frameClass } from "@/lib/beta/page-frame";
import { asOperatorCaller, requireActive } from "@/lib/beta/session";
import { slotDayHref } from "@/lib/beta/slot-calendar";
import { slotHeadingKey } from "@/lib/beta/slot-naming";
import { formatBeamCurrent, STEP_TYPE_RULES } from "@/lib/beta/slot-step-types";
import { listInChargeCandidates, listOpenSlots, slotIdSchema } from "@/lib/beta/slots";
import type { EquipmentOwner } from "@/lib/beta/equipment-owners";
import type { Slot } from "@/lib/beta/slots";
import type { SlotFormValues } from "../SlotForm";

/**
 * ONE 공정 슬롯, AND EVERYTHING ANYBODY DOES TO IT.
 *
 * `이거 너무 정보가 많아서 난잡해. 이거 형식을 전체 자리 여기까지만 보여주고 의뢰
 * 목록이랑 Job 짜기 다음 런 미루기 슬롯 수정/삭제 이건 아예 상세 정보 페이지로
 * 몰아버리자. -> 상세 정보 클릭하면 안쪽 페이지에 의뢰 공정 플로우들이 카드 형식으로
 * 뜨고, 그 안에서 슬롯 수정이랑 삭제, Job 짜기 이런걸 할 수 있도록 하는거지.`
 *
 * WHAT WAS ACTUALLY WRONG WAS THAT ONE PANEL ANSWERED FOUR QUESTIONS. The day
 * panel is 22rem wide and a reader opens a day to ask where there is room. On an
 * e-beam window with work in it the card answered that and then went on to list
 * who had asked, to offer the Job builder, to offer the deferral, and to offer
 * the pen and the can, in a column narrower than any of them wants. Splitting it
 * is not a layout preference: the panel keeps the one question the calendar is
 * for, and the four gestures get the width they were always short of.
 *
 * IT DECIDES NO PERMISSION OF ITS OWN, WHICH IS THE WHOLE RISK OF MOVING THEM.
 * #81 settled that a general member reads 제목 and 의뢰자 and the 담당자 reads the
 * flow, and that judgment is `asSlotRunner`, taken once by `slotContentsFor`.
 * This page calls that function and draws the arm it is handed. The pen, the can
 * and the deferral are `canEdit`, `canClose` and `canDefer`, decided in
 * lib/beta/slots.ts and enforced again by the route behind each press. There is
 * no second rule here to disagree with any of them.
 *
 * AND THE SLOT COMES OUT OF THE MONTH'S OWN LISTING RATHER THAN OFF ITS ID. That
 * is the same deliberate choice: `readBookableSlot` would read any slot by id,
 * open or closed, which is what the booking boundary needs and is wider than
 * what this surface publishes. The month draws `listOpenSlots` and nothing else,
 * so a slot that listing does not carry has never had a card on this surface and
 * does not get a page here either. A closed slot's work is still movable from the
 * holding's own page, which is where that gesture was put for exactly this
 * reason.
 */
export default async function BetaSlotPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireActive("/slots");
  const asked = slotIdSchema.safeParse(Number((await params).id));
  if (!asked.success) notFound();

  const slot = listOpenSlots(me).find((open) => open.id === asked.data);
  if (slot === undefined) notFound();

  const contents = slotContentsFor(me, [slot]).get(slot.id) ?? null;
  // The same read the month makes, for the same reader and by the same grant.
  // A member with no grant renders no form, so handing them the roster would be
  // serializing every named person into a payload nothing on their screen reads.
  const owners = me.isSlotOperator ? listInChargeCandidates(me) : [];
  // Its own read and not the readable tier above, which is the 담당자's and
  // not the grant's; deferChoicesOf says why the two differ.
  const deferChoices = slot.canDefer ? deferChoicesOf(asOperatorCaller(me), slot.id) : [];
  const deferDestinations = slot.canDefer
    ? deferDestinationsOf(asOperatorCaller(me), slot.id)
    : { inTurn: null, slots: [] };

  /** Whether this reader runs the slot and its process loads a cassette, which is who is offered the e-beam Jobs. */
  const buildsJobs =
    contents?.tier === "readable" && STEP_TYPE_RULES[slot.stepType].loadingCount === "settable";

  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const when = slot.schedule;
  const heading = t(slotHeadingKey(slot));

  /**
   * What the pen, the can and the 미루기 are called.
   *
   * SPELLED HERE OUT OF THE SLOT'S OWN FACTS, which is the thing D118 said a
   * card could not do, and the difference is that this page draws one slot. The
   * ladder in lib/beta/unique-names.ts exists because two e-beam windows of
   * equal length on one day have the same facts and a role query by name takes
   * `.first()`. There are no siblings here to collide with, so the pair that
   * needed the ladder now stands on two pages with two addresses. The day panel
   * still climbs it, for the link that comes here.
   *
   * The same two values the holding page spells for its own deferral, so an
   * operator who reaches the gesture from either side drives the same name. The
   * mark is `FACT_SEPARATOR`, whose U+00A0 folds to an ordinary space in a role
   * query: `\s` includes it and playwright-core folds `\s+`, which unit 188
   * measured rather than assumed.
   */
  const subject = `${heading}${FACT_SEPARATOR}${when.onDate}`;

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      {/* Back to the day rather than to the month's default, because the day
          is where this reader pressed 상세 정보 and the month on its own would
          make them find it again. slot-calendar.ts's `?day=` is what the panel
          opens on.

          `text-link-back` AND NOT `text-link` ALONE, WHICH IS WHAT BROKE IT.
          `< 달력으로 이거 줄바꿈 된거 좀 이상하고.` Every other way back on this
          surface carries both classes; this one carried the first. The second is
          what makes the anchor `inline-flex`, and without it the 14px glyph and
          the word are inline boxes in a grid cell that stretches to the whole
          measure, so the chevron took one line and the word took the next. D90
          is the other half of the same rule, and the stylesheet holds it. */}
      <Link className="text-link text-link-back" href={slotDayHref(when.onDate)}>
        <ChevronLeftIcon />
        {t("betaSlotsBackToMonth")}
      </Link>

      {/* THE SLOT'S NAME AND WHAT MAY BE DONE TO IT, ON ONE LINE.
          `수정/삭제/다음 런 미루기 버튼은 상세정보 페이지에 위쪽 제목 오른쪽에
          있어야 한다고 생각해.` They stood in a tile of their own at the foot of
          this page until now, which is two scrolls below the heading that says
          which slot they act on.

          THAT TILE IS GONE AND ITS HEADING WITH IT. `이 슬롯 관리` was there
          because the pen and the can are glyph cells with no text and, alone in
          a band of white, nothing on the screen said what either did. Beside the
          slot's own name there is a heading over them again, and it is the one
          the page already had.

          NOTHING BESIDE THE NAME FOR A READER WITH NONE OF THE THREE. A
          designer's page is the heading, the facts and the commission list,
          which is exactly what their card used to end at. `slotContentsFor` and
          the three flags are still the whole of that judgment; this page moved
          the controls and decides nothing new about who sees them. */}
      <div className="page-head">
        <h1 className="display-md">{heading}</h1>

        {slot.canEdit || slot.canClose || slot.canDefer ? (
          <SlotControls
            slotId={slot.id}
            subject={subject}
            initial={formValuesOf(slot)}
            owners={inChargeOptions(slot, owners)}
            canEdit={slot.canEdit}
            canClose={slot.canClose}
            canDefer={slot.canDefer}
            deferChoices={deferChoices}
            deferDestinations={deferDestinations}
          />
        ) : null}
      </div>

      {/* THE SLOT'S FACTS IN ONE LINE AND NOT THE CARD'S WHOLE `dl` AGAIN. The
          card a reader came from is still on screen behind this page's own
          link back, and the 담당자, the 연 사람 and the operator's note are
          there. What this page needs is enough to be sure which slot it is
          acting on, which is the day and what the day rations. */}
      <p className="meta">
        {factRun([
          when.onDate,
          when.kind === "rationed"
            ? withUnit(String(when.durationMinutes), t("betaSlotsMinutes"))
            : t("betaSlotsIntakeUnlimited"),
          ...(slot.beamCurrentNa === null ? [] : [formatBeamCurrent(slot.beamCurrentNa)]),
        ])}
      </p>

      {/* THE FIGURES AND THEN THE COMMITMENTS, which is the order SlotHoldings
          has argued for since unit 85: the question an operator brings to a
          window is whether there is room in it and the list is the evidence
          for the answer. The day panel draws the same figures from the same
          component, which is what lets the panel stop there. */}
      {contents === null || contents.tier === "listed" ? null : (
        <SlotSeats
          seats={contents.seats}
          statesLoadings={STEP_TYPE_RULES[slot.stepType].loadingCount === "settable"}
          lang={lang}
        />
      )}

      {contents === null ? null : (
        <SlotHoldings
          contents={contents}
          /* THE COMMISSIONED WAY INTO THE e-beam Job BUILDER, decided here
             because this page holds both facts and the list holds neither.

             WHICH SLOT CARRIES A LOADING AT ALL is the same registry answer as
             `statesLoadings` above and is asked again rather than reused,
             because the two mean different things: that one says whether a
             null census has a sentence, this one says whether there is a
             cassette to rehearse. They agree today and a third process type
             that counts loadings without taking a commission would part them.

             WHO MAY FOLLOW IT is the tier, which is `asSlotRunner`'s answer
             already taken, and `readSlotLoading` asks the same question again
             at the far end. So a designer is offered no link rather than a
             404, which is the rule a link on this surface obeys. */
          jobBuilderSlotId={buildsJobs ? slot.id : null}
          hasSavedJobs={buildsJobs && slotHasLoading(slot.id)}
          lang={lang}
        />
      )}
    </section>
  );
}

/**
 * The slot's stored values as the edit form's boxes want them.
 *
 * Every box is filled, including the one this slot's step type does not use, and
 * it is filled with the empty string rather than being absent. A form's state is
 * strings, the form is the thing that decides which boxes to render, and giving
 * the boxes a shape of their own would mean converting twice.
 *
 * Nothing is converted here. It used to turn a stored UTC instant into what an
 * `<input type="datetime-local">` wants; unit 148 took the hour off the slot and
 * every value below is now the column's own text.
 */
function formValuesOf(slot: Slot): SlotFormValues {
  const when = slot.schedule;
  return {
    stepType: slot.stepType,
    inChargeUserId: slot.owner === null ? "" : String(slot.owner.userId),
    durationMinutes: when.kind === "rationed" ? String(when.durationMinutes) : "",
    onDate: when.onDate,
    beamCurrentNa: slot.beamCurrentNa === null ? "" : String(slot.beamCurrentNa),
    ebeamLoadingCount: slot.ebeamLoadingCount === null ? "" : String(slot.ebeamLoadingCount),
    operatorMemo: slot.operatorMemo ?? "",
    requirementSet: slot.requirementSet ?? "",
  };
}

/**
 * The list the pen offers, which is the lab's roster plus this slot's own owner
 * when the two have come apart.
 *
 * They come apart whenever the admin takes a machine off somebody, or retires
 * them, while this slot still names them. Without the extra row the select would
 * find no option for the stored value, fall back to 담당자 없음, and an edit about
 * the window's length would silently clear a name the operator never touched.
 * `equipment: []` is the honest thing to say about them: they are on this slot
 * and named for nothing.
 *
 * Built field by field rather than spread from the slot's own owner, because
 * that value carries an address and this list does not. equipment-owners.ts says
 * why the roster has no addresses in it, and a spread would put one back in by
 * the one route a type cannot see.
 */
function inChargeOptions(slot: Slot, owners: readonly EquipmentOwner[]): readonly EquipmentOwner[] {
  const named = slot.owner;
  if (named === null || owners.some((owner) => owner.userId === named.userId)) return owners;
  return [
    ...owners,
    {
      userId: named.userId,
      displayName: named.displayName,
      displayNameEn: named.displayNameEn,
      equipment: [],
    },
  ];
}
