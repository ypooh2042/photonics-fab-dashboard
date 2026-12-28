import Link from "next/link";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { requireActive } from "@/lib/beta/session";
import { slotContentsFor } from "@/lib/beta/bookings";
import { listOpenSlots, listInChargeCandidates } from "@/lib/beta/slots";
import { askedSlotDay } from "@/lib/beta/slot-calendar";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { labToday } from "@/lib/beta/lab-time";
import { haltedRunsFor } from "@/lib/beta/slot-timetable-commands";
import { SLOT_TIMETABLE_SHAPES } from "@/lib/beta/slot-timetables";
import { frameClass } from "@/lib/beta/page-frame";
import FeatureGuide from "../guide/FeatureGuide";
import GuideButton from "../guide/GuideButton";
import SlotMonth from "./SlotMonth";

/**
 * One page for both roles. A designer reads the month and the slots on it; an
 * operator reads the same month and additionally gets the + bar on a day and,
 * on their own slots, the edit and close controls.
 *
 * Two pages was the alternative and it costs a second nav entry, a second read
 * of the same query and a reader who has to work out which page answers "what
 * can I book into". The capability already decides what renders, so splitting
 * it by URL records the same decision twice.
 *
 * CLOSED SLOTS ARE NOT ON THIS PAGE. 공정슬롯 밑에 내가 닫은 공정 슬롯을 보여 줄
 * 필요는 없을것같음. The month answers what can be booked and the archive under
 * it answered nothing anybody arrived with. `listClosedSlotsFor` still enforces
 * who may see a closed slot and nothing renders it now, so closing one leaves
 * no trace on screen; slots.ts carries that consequence beside the query.
 *
 * The listing is this component's own read. There is no GET route behind it,
 * matching every other read on this surface.
 *
 * `?day=` OPENS ONE DAY'S PANEL AND IS THE ONLY PARAMETER THIS PAGE READS.
 * slot-calendar.ts's slotDayHref says what it is for. It is not written back:
 * pressing another day is the reader moving around inside the month, and
 * rewriting the URL under them would put a day in their history for every cell
 * they pressed.
 *
 * `?slot=` IS GONE, WHICH IS D231. It named which card on the day arrived with
 * its pen open, and the pen is on `/slots/<id>` now, so a link that wants
 * one slot asks for that page instead of asking this one to match an id against
 * the cards the browser happens to be drawing.
 *
 * In this Next.js `searchParams` is a promise and awaiting it opts this page
 * into request-time rendering, which it already was by reading a session
 * cookie.
 */
export default async function BetaSlotsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ day?: string | string[] }>;
}) {
  const me = await requireActive("/slots");
  const openSlots = listOpenSlots(me);
  // One read for the whole page, and only for the reader who has a form. Every
  // form on this page offers the same roster, so a read per card would be one
  // query per slot for a list that does not change between them; and a reader
  // with no grant renders no form at all, so handing them the roster would be
  // serializing every named person into a payload nothing on their screen
  // reads. The grant is the same one `canOpen` is drawn from.
  const owners = me.isSlotOperator ? listInChargeCandidates(me) : [];
  // One read for every reader, which is a decision the owner made rather than a
  // default this page drifted into.
  const contents = slotContentsFor(me, openSlots);
  const asked = await searchParams;
  const openDate = askedSlotDay(asked.day);
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const halted = haltedRunsFor(me);

  return (
    <FeatureGuide feature="slots" readerId={me.userId}>
      <section className={`product-tile-light ${frameClass("tool")}`}>
        <div className="list-head">
          <h1 className="display-md">{t("betaSlotsHeading")}</h1>
          <GuideButton />
        </div>
        {/* 캘린더가 아래에 보이니 보기안좋네. The three equipment notices used to
            sit here, shut, and three headings over the month were still three
            lines of it the month did not get. 공정 슬롯 설명에 반드시 명시 is met
            by the sentence that sends a designer to read them. Measured across
            the move: the first day cell went from 436px down the page to 313px
            at 1440, and from 429 to 331 at 400. */}
        {/* `.meta` AND NOT `.body`, WHICH IS ONE THIRD OF D50'S ANSWER. That
            row measured the heaviest ink on this page as the `공정 슬롯` h1
            rather than the calendar, which is what the page is for, against a
            doc that wants a highlight's subject largest and the UI around it
            near-invisible.

            The sentence is a signpost rather than the subject: 공정 슬롯
            설명에 반드시 명시 is met by sending the reader to the notices,
            which the link in it still does at full link ink. The day number
            went up a step in the same pass.

            THE SENTENCE THAT STOOD HERE SAID THE TITLE COULD NOT MOVE, because
            seventeen `h1`s share `--type-display-md` and one page shrinking its
            own would leave a hole in a family. Both reviewers of that pass
            then looked at the screenshot and said the ranking was not closed,
            and they were right: 34px over a 17px day number is 2×. The reading
            was correct about one page's heading and was the wrong unit. The
            TOKEN moved instead, to 28px, which is one decision for all
            seventeen and leaves no hole. design-system.css carries it. */}
        {/* The way to the standing runs' schedules is inside this same
            paragraph rather than on a line of its own, which D50 is the reason
            for: the sentence is already the page's one signpost, and a second
            `.meta` line would be another line the calendar does not get on the
            page the owner had three headings taken off. Only for the site
            admin, because the page it leads to answers notFound for everybody
            else, a grant holder included.

            A STOPPED RUN IS SAID HERE FOR THE SAME REASON, and it is said
            because the grant holder who has to open those slots by hand cannot
            see the page that stopped it. haltedRunsFor decides who reads it. */}
        <p className="meta slot-guide">
          {t("betaSlotsIntroBefore")}
          <Link className="text-link" href="/slots/notices">
            {t("betaSlotsIntroLink")}
          </Link>
          {t("betaSlotsIntroAfter")}
          {halted.length === 0 ? null : (
            <>
              {" "}
              {t("betaSlotsHaltedBefore")}
              {halted.map((key) => t(SLOT_TIMETABLE_SHAPES[key].labelKey)).join(", ")}
              {t("betaSlotsHaltedAfter")}
            </>
          )}
          {me.office === "admin" ? (
            <>
              {FACT_SEPARATOR}
              <Link className="text-link" href="/slots/timetables">
                {t("betaSlotsTimetableEditLink")}
              </Link>
            </>
          ) : null}
        </p>

        {/* The lab's today from here, so the server and the browser render the
            same month. labToday reads the zone database rather than writing +9
            down; lab-time.ts says why. */}
        <SlotMonth
          slots={openSlots}
          contents={contents}
          owners={owners}
          today={labToday()}
          openDate={openDate}
          canOpen={me.isSlotOperator}
          lang={lang}
        />

        {/* A page-level fact the grid cannot state, because the grid shows one
            month and this is about every month. Only when there is nothing at
            all: a month with no slots in it says so by being empty, and a
            notice under it as well would be the same nothing said twice. */}
        {openSlots.length === 0 ? <p className="notice">{t("betaSlotsEmpty")}</p> : null}
      </section>
    </FeatureGuide>
  );
}
