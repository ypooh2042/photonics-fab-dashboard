import Link from "next/link";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { RECORD, RECORD_NAME } from "@/lib/beta/record-shape";
import { withUnit } from "@/lib/beta/fact-run";
import { formatLabTime } from "@/lib/beta/lab-time";
import { slotDetailHref } from "@/lib/beta/slot-calendar";
import { slotHeadingKey } from "@/lib/beta/slot-naming";
import { isPlacedByTimetable, slotPeopleOf } from "@/lib/beta/slot-people";
import { formatBeamCurrent, STEP_TYPE_RULES } from "@/lib/beta/slot-step-types";
import type { SlotContents } from "@/lib/beta/bookings";
import type { Slot } from "@/lib/beta/slots";
import SlotPeople from "./SlotPeople";
import SlotSeats from "./SlotSeats";

/**
 * One 공정 슬롯 as a designer and its opener both read it.
 *
 * THE HEADING NAMES THE PROCESS AND NOTHING ELSE, which is what is left after
 * `장비 이름: 이거 입력란 필요없을듯. 걍 빼.` It was the process and the machine,
 * and the machine was free text the operator had to retype for every slot. The
 * process is the fact somebody reading this list is choosing on, and when the
 * slot is lives one line below in the facts.
 *
 * THE FACTS LEAD WITH THE DAY, whichever slot this is. An e-beam slot printed
 * its start and end instants here until `이빔도 실제 장비 사용 시각까지는 슬롯에
 * 보여주지 말자. 그냥 날짜만 알려주고, 가용시간만 보여지게.` took the hour off the
 * card.
 *
 * THAT SENTENCE USED TO END "the stored instant stays stored", AND IT NO LONGER
 * DOES. Hiding the hour while still storing it was what let it do damage nobody
 * could see: the open-slot listing cut a day short against it, and the card that
 * would have explained why had stopped printing it. Unit 148 took it out of the
 * table, so what this card shows and what the database holds are the same two
 * facts, the day and the 가용시간.
 *
 * NO 레이아웃 조건 BLOCK, AND THE RULE IS UNTOUCHED. `레이아웃 조건은 슬롯 상세
 * 내용에 명시하지 않음.` The set a slot names is still what the booking
 * preflight measures a designer's GDS against, and the preflight is the one
 * place it is measured. It prints every rule that failed with the figure beside
 * it, which is the requirement stated where the designer can act on it. Stating
 * it here as well put the same wall of millimetres on every card of every
 * e-beam slot in a day, word for word, because it comes from the set rather
 * than from the slot. The operator's form still picks the set.
 *
 * IT STOPS AT 전체 자리, AND EVERYTHING THAT ACTS ON THE SLOT IS ONE PRESS AWAY.
 * D231: `이거 너무 정보가 많아서 난잡해. 이거 형식을 전체 자리 여기까지만 보여주고
 * 의뢰 목록이랑 Job 짜기 다음 런 미루기 슬롯 수정/삭제 이건 아예 상세 정보 페이지로
 * 몰아버리자.` The card had come to answer four questions at once, and only the
 * first of them is what a reader opens a day to ask. What is left is the slot's
 * own facts, its people, its note and how much room is in it; the commission
 * list, the Job builder, the deferral, the pen and the can are on the slot's own
 * page, which the link at the foot of this card goes to.
 *
 * SO THIS CARD HAS NO CONTROLS AT ALL NOW, which is a shape record-shape.ts
 * already names: a record is a name, its facts, its controls and whatever else
 * it has to say, and two of the four are optional. The link is not a control in
 * that sense. It is a route, and it is drawn as the one this surface draws.
 */
export default function SlotCard({
  slot,
  subject,
  contents,
  lang,
}: {
  slot: Slot;
  /**
   * What this card's way in is called, built by the day panel out of every slot
   * the day holds.
   *
   * D118 IS WHY IT ARRIVES RATHER THAN BEING BUILT HERE, AND D231 IS WHY IT IS
   * STILL NEEDED. A card can only spell a name out of its own facts, and two
   * e-beam windows of equal length on one day have the same facts, so both of
   * them answered to one name and a role query by name takes `.first()`: the
   * second card was unreachable to a driver and to anybody listening. That used
   * to be about the pen and the can. They have gone to the slot's own page and
   * the defect has not, because the link that goes there is one per card on the
   * same day. The ladder in lib/beta/unique-names.ts settles it across a list,
   * and the list is the panel.
   */
  subject: string;
  /**
   * What this slot is holding, at the tier this reader is allowed, or null for a
   * slot the page read no contents for at all.
   *
   * Only the seat figures are drawn from it here. The commitments themselves are
   * the slot's own page's, which reads the same value through the same function.
   */
  contents: SlotContents | null;
  lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);
  // `withUnit` AND NOT A PLAIN SPACE, which a reader measured as the one place
  // on this surface printing a figure and its unit with a space the browser may
  // break at. fact-run.ts's own rule, and D177 is the measurement of what it
  // costs: `180` ending a line and `분` beginning the next. It also makes this
  // cell read character for character like the rung slot-naming.ts quotes it as.
  const minutes = (value: number) => withUnit(String(value), t("betaSlotsMinutes"));
  const when = slot.schedule;
  const heading = t(slotHeadingKey(slot));

  return (
    <article className={RECORD}>
      {/* D172. This was a bare `.tagline`, 600/21, which is what every name on
          the surface used to be some guess at. Wave 7 gave the part a class and
          one voice, and the slot card was one of three call sites left writing
          the old one by hand: it and a catalog section matched before that wave
          and ended four pixels and one grammar apart after it.

          `.record-name` reaches it with neither of the two ordering rules
          attached, because both are scoped to `.record-list > .record` and a
          slot card stands in a day panel. design-system.css says that scope was
          narrowed for exactly this, in the sentence beginning that it would
          have waited for whoever first gave the slot card a name. */}
      <h2 className={RECORD_NAME}>{heading}</h2>

      <dl className="slot-facts">
        <dt>{t("betaSlotsDate")}</dt>
        <dd>{when.onDate}</dd>

        {when.kind === "rationed" ? (
          <>
            {/* The minutes the operator typed, which are the whole of what a
                designer may book. It is the one figure on the card a designer is
                choosing on, and since unit 148 it is also the only thing a slot
                says about time at all. */}
            <dt>{t("betaSlotsWindowLength")}</dt>
            <dd>{minutes(when.durationMinutes)}</dd>
          </>
        ) : (
          <>
            {/* Where the rationed day's minutes are. An unrationed day rations
                nothing, so a figure here would have to be invented and a blank
                cell would read as missing data. */}
            <dt>{t("betaSlotsIntake")}</dt>
            <dd>{t("betaSlotsIntakeUnlimited")}</dd>
          </>
        )}

        {/* Shown only when there is one, which is the e-beam slot. A date slot
            has no beam and no window, so a row saying "no beam" would be the
            third line running telling a reader what this slot is not. */}
        {slot.beamCurrentNa === null ? null : (
          <>
            <dt>{t("betaSlotsBeamCurrent")}</dt>
            <dd>{formatBeamCurrent(slot.beamCurrentNa)}</dd>
          </>
        )}

        {/* The same decision as the beam current above, and the same reason: a
            date slot has nothing to load, and an e-beam slot whose operator left
            the box empty has nobody's answer rather than a zero. Neither case
            earns a row saying what this slot is not. */}
        {slot.ebeamLoadingCount === null ? null : (
          <>
            <dt>{t("betaSlotsLoadingCount")}</dt>
            <dd>{slot.ebeamLoadingCount}</dd>
          </>
        )}

        {/* WHERE 연 사람 WENT ON A PLACED SLOT, AND IT IS A FACT ABOUT THE
            SLOT RATHER THAN ABOUT A PERSON. `LP Oxide run과 PE Oxide run은
            별도 슬롯 열기 없이도 ... 배치해주면 됨.`

            D92 measured the old shape: these words sat under 연 사람 beside
            `아직 지정되지 않았습니다`, both in one muted token, so an absence
            and a settled fact read alike. slot-people.ts holds the argument
            for moving it rather than re-toning it, and it does not rest on
            D125's 3 L*, which a second reader recomputed at 10.41: two values
            of one question wearing one token read alike at any distance. The reader's question,
            whose statement is this, is answered one element higher and beside
            the heading that already names which run.

            D94 IS THAT SAME SENTENCE ONE LEVEL UP, AND THIS PAIR USED TO BE THE
            ONE MAKING THE MISTAKE. It drew only on a placed slot, so a slot
            somebody opened by hand said nothing here and its origin rode on the
            absence of a fact. The paragraph above already rules that out: two
            values of one question wearing one token read alike at any distance,
            and an absence is weaker than a token. A reader could not tell a
            hand-opened slot from a card they had not finished reading.

            SO BOTH ARMS DRAW, AND NO NEW MARK OR TOKEN WAS MADE. The row asked
            for one and it is not what the defect needed: the facts of this `dl`
            are deliberately uniform, which #117 settled, and promoting one of
            them for a tier-3 opinion would break that grammar to say something
            a second arm says for nothing. The question a reader scans, which
            run goes out regularly, is answered on the calendar, where the marks
            split into LP Oxide, PE Oxide and CVD. */}
        <dt>{t("betaSlotsSource")}</dt>
        <dd>
          {t(isPlacedByTimetable(slot) ? "betaSlotsOpenedByTimetable" : "betaSlotsOpenedByHand")}
        </dd>

        {slot.closedAt === null ? null : (
          <>
            <dt>{t("betaSlotsClosedAt")}</dt>
            <dd>{formatLabTime(slot.closedAt)}</dd>
          </>
        )}
      </dl>

      {/* THE PEOPLE, IN THEIR OWN BLOCK AND EACH ONE LABELLED WITH ITS ROLE.

          Out of `dl.slot-facts` deliberately. That list is the slot's own
          measurements, a date and a length and a beam current, and a person is
          not one of those: D111 counted six names on a full e-beam window with
          two `dt` labels and a position to tell three kinds of person apart.
          slot-people.ts is the vocabulary and this is the only thing that draws
          it. `roles` is a list rather than a field because D122's fold is the
          model's job and not this component's, so the duplicate pair this card
          could render is unwritable here rather than guarded against. */}
      <SlotPeople people={slotPeopleOf(slot)} lang={lang} />

      {/* Heading and all, or neither. The same decision as the beam-current row
          above, and it was not the same decision until a reviewer counted: a
          dicing slot with no note spent two of its six content lines on a
          heading and a sentence that together said nothing was written.
          Rendered as text, never as markup, and never parsed. React escapes it
          and the CSS keeps the operator's own line breaks. */}
      {slot.operatorMemo === null ? null : (
        <>
          <h3 className="meta">{t("betaSlotsMemoHeading")}</h3>
          <p className="slot-memo">{slot.operatorMemo}</p>
        </>
      )}

      {/* AFTER THE OPERATOR'S NOTE, which is where the reading stops being about
          what the lab promised and starts being about how much of the promise is
          left. The note is the last thing the operator wrote about the run; this
          is how full it already is.

          AND IT IS THE LAST FACT ON THE CARD, WHICH IS WHERE D231 DREW THE LINE.
          `전체 자리 여기까지만 보여주고` names the bottom row of this very block.
          The commitments that fill those seats are the evidence for the figure
          and they are on the slot's own page, under a second copy of it.

          `statesLoadings` is read off the registry rather than off the schedule,
          because carrying a loading count is a property of the process and the
          registry is where this surface keeps that. The listed tier has no
          census at all, by the shape of SlotContents, so a designer's card ends
          at the note. */}
      {contents === null || contents.tier === "listed" ? null : (
        <SlotSeats
          seats={contents.seats}
          statesLoadings={STEP_TYPE_RULES[slot.stepType].loadingCount === "settable"}
          lang={lang}
        />
      )}

      {/* THE WAY TO EVERYTHING THIS CARD NO LONGER DRAWS, WHICH IS D231.
          `상세 정보 클릭하면 안쪽 페이지에 의뢰 공정 플로우들이 카드 형식으로 뜨고,
          그 안에서 슬롯 수정이랑 삭제, Job 짜기 이런걸 할 수 있도록 하는거지.`

          FOR BOTH READERS AND NOT ONLY THE OPERATOR. The page behind it shows
          each reader exactly what this card used to: the 담당자 gets the flows,
          the figures and the controls, and everybody else gets 제목 and 의뢰자,
          which is #81's judgment and is made there by the same function. A link
          only one role could follow would be this surface deciding the tier a
          second time, in the one place nothing enforces it.

          `.meta` FOR THE REASON THE JOB LINK CARRIES ON THE PAGE BEHIND IT:
          `.text-link` states `font: var(--type-body)` above its container's
          specificity, and design-system.css answers that once for `:is(.meta,
          .notice, .timetable-stale-list)`.

          THE NAME CARRIES THE DAY AND THE PROCESS, because the visible word is
          the same two on every card of the day and a role query by name takes
          `.first()`. `subject` is the panel's own ladder; the docblock on that
          prop says why a card cannot climb it alone. WCAG 2.5.3 wants the
          visible text inside the name, which `<슬롯> · 상세 정보` holds. */}
      <p className="meta">
        <Link
          className="text-link"
          href={slotDetailHref(slot.id)}
          aria-label={`${subject} · ${t("betaSlotsDetailLink")}`}
        >
          {t("betaSlotsDetailLink")}
        </Link>
      </p>
    </article>
  );
}
