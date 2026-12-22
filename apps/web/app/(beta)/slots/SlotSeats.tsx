import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { EXPOSURE_KINDS, EXPOSURE_KIND_RULES } from "@/lib/beta/exposure-alignment";
import {
  hasOwnCeiling,
  seatsFor,
  seatsInAll,
  takenInAll,
  type SeatCensus,
} from "@/lib/beta/loading-seats";

/**
 * HOW MUCH ROOM IS LEFT IN ONE 공정 슬롯, AND NOTHING ELSE.
 *
 * ITS OWN FILE SINCE D231, WHICH IS THE LINE THE OWNER DREW. `전체 자리 여기까지만
 * 보여주고 의뢰 목록이랑 Job 짜기 다음 런 미루기 슬롯 수정/삭제 이건 아예 상세 정보
 * 페이지로 몰아버리자.` 전체 자리 is the last row this component draws, so it is
 * literally where the day panel now stops: the panel answers whether there is
 * room, and everything that acts on the slot is a press away on the slot's own
 * page.
 *
 * It was `SeatFacts` inside SlotHoldings.tsx, which drew the figures and the list
 * together. Two readers want the figures and one of them no longer wants the
 * list, so the figures are a component both can call rather than a branch inside
 * the one that draws the commitments.
 *
 * THE SLOT'S PAGE DRAWS IT TOO, AND THAT IS NOT THE SAME FACT TWICE. The order
 * SlotHoldings argued for is the figures and then the commitments, because the
 * question an operator brings to a window is whether there is room in it and the
 * list is the evidence for the answer. Split across two screens the figure would
 * have no evidence under it on one and the evidence would have no figure over it
 * on the other, so both draw it, from one component and one census.
 *
 * Only ever called on the readable tier. bookings.ts puts the census on that arm
 * alone, which is what stops a designer reading a full window as an empty one.
 */
export default function SlotSeats({
  seats,
  statesLoadings,
  lang,
}: {
  seats: SeatCensus | null;
  /**
   * Whether this is the kind of slot that carries a loading count at all, which
   * only an e-beam window is.
   *
   * It decides what a null census means here, and the two meanings are
   * different. On a window it is nobody's answer, which has a sentence. On a
   * date slot there is nothing to answer: it rations nothing, its own facts
   * already say 무제한 two elements up, and a second nothing here would be the
   * same fact said twice.
   */
  statesLoadings: boolean;
  lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);

  if (seats === null) {
    return statesLoadings ? <p className="step-sum">{t("betaSlotsSeatsUnlimited")}</p> : null;
  }

  return (
    /* D109. THIS WAS A SECOND `dl.slot-facts` DIRECTLY UNDER THE FIRST, and the
       row's own words for it are that the position was right and the clothing
       was wrong. The card's own list is the slot's measurements, a date and a
       length and a beam current, every one of them stated by the operator; this
       is how much of one of those has been used up. Two different kinds of fact
       wore the same element, the same type and the same spacing, separated by
       one `.meta` heading, which is what made a reader read the second list as
       more of the first.

       `.facts-inline` is the garment and design-system.css carries the rule: a
       labelled fact belonging to the heading above it shares a line, where a
       record's own facts line up in the record's column. A count against a
       ceiling is read across rather than down. */
    <dl className="facts-inline">
      {/* A ceiling only where the kind has one of its own. A kind that reaches
          every seat has the window's total for a ceiling, and printing it per
          row made a reader subtract twice and believe more was free than was;
          hasOwnCeiling says why. So a restricted kind reads `2 / 4` and an
          unrestricted one reads the count that is in, with the total below
          carrying the one ceiling they share. */}
      {EXPOSURE_KINDS.map((kind) => (
        /* The `<div>` keeps a label with its figure when the run wraps, which a
           bare `dt`/`dd` pair in a flex row does not: at 352px the line breaks,
           and a break between 전체 자리 and `2 / 4` is a label introducing the
           next kind's count. HTML allows a `dl` to group its pairs this way and
           this is what that allowance is for. */
        <div key={kind}>
          <dt>{t(EXPOSURE_KIND_RULES[kind].labelKey)}</dt>
          <dd>{hasOwnCeiling(kind) ? `${seats.taken[kind]} / ${seatsFor(seats, kind)}` : seats.taken[kind]}</dd>
        </div>
      ))}
      {/* Last, because it is the sum of the figures before it rather than a
          third kind, and because it is the ceiling a window fills up against
          whatever the mix is. */}
      <div>
        <dt>{t("betaSlotsSeatsAll")}</dt>
        <dd>
          {takenInAll(seats)} / {seatsInAll(seats)}
        </dd>
      </div>
    </dl>
  );
}
