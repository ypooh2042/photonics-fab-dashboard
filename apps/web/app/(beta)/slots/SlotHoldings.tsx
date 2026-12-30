import Link from "next/link";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import type { ListedHolding, ReadableHolding, SlotContents } from "@/lib/beta/bookings";
import { EXPOSURE_KIND_RULES } from "@/lib/beta/exposure-alignment";
import { FACT_SEPARATOR, withUnit } from "@/lib/beta/fact-run";
import { displayNameFor, type PersonNames } from "@/lib/beta/person-name";
import { RECORD, RECORD_FACTS, RECORD_LIST, RECORD_NAME } from "@/lib/beta/record-shape";
import { SLOT_ROLE_LABEL } from "@/lib/beta/slot-people";
import OpenJobMakerButton from "../loadings/OpenJobMakerButton";
import PdfDownloadButton from "../PdfDownloadButton";

/**
 * WHAT A 공정 슬롯 IS HOLDING, AT THE TIER ITS READER IS ALLOWED, ONE CARD EACH.
 *
 * The gap this fills was measured rather than guessed: before unit 85 nothing
 * under app/(beta)/slots/ read the bookings table at all, so a 공정 관리자
 * could open an e-beam window, place six of them on the calendar and have no way
 * to see who had asked for any of them.
 *
 * IT IS NOT ON THE SLOT CARD ANY MORE, WHICH IS D231. `이거 너무 정보가 많아서
 * 난잡해 ... 의뢰 목록이랑 Job 짜기 ... 이건 아예 상세 정보 페이지로 몰아버리자.`
 * The day panel's card now stops at the seat figures, and this list is the first
 * thing on the slot's own page. The move is why the rows became records: 의뢰
 * 공정 플로우들이 카드 형식으로 뜨고 is the owner's word for the shape, and
 * `.record` is this surface's one grammar for a card.
 *
 * WHAT THE CARD DID TO D113, WHICH WAS THE ONE THING WORTH CHECKING ON THE WAY.
 * The row used to carry the minutes in a track of their own, because measured at
 * 833 on a window holding four they ended at 259, 286, 286 and 419: a figure
 * that starts after a chip name a designer typed is not a column, whatever
 * `tabular-nums` claims. A card keeps that property for nothing. The title is
 * the record's name, so it is out of the run entirely; the facts run starts at
 * the track `.record-list` opens for every card at once; and the minutes lead
 * that run, so they begin at one x down the list without a second grid to say
 * so. The names follow them, which is the half a reader reads rather than
 * compares.
 *
 * It names both kinds of exposure through EXPOSURE_KIND_RULES rather than
 * spelling either, so a third kind reaches this list by itself.
 *
 * No `"use client"`. SlotContents crosses as a type that erases and everything
 * else it imports is pure but for `모의 JobMaker`, which is its own client
 * component, and that is what lets the slot's own page render this on the
 * server.
 */
export default function SlotHoldings({
  contents,
  jobBuilderSlotId,
  hasSavedJobs = false,
  lang,
}: {
  contents: SlotContents;
  /**
   * The run whose cassette the 담당자 rehearses and gets Jobs for, or null for
   * every reader and every kind of slot that is not that pair.
   *
   * The page decides it, because whether a run has a cassette at all is the
   * registry's answer and whether this reader may open it is the tier's, and
   * this component is handed the second without the first.
   */
  jobBuilderSlotId: number | null;
  /** Whether any Batch is saved for that slot, which is whether there is a PDF to offer. */
  hasSavedJobs?: boolean;
  lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);

  return (
    <>
      <h2 className="tagline">{t("betaSlotsHoldingsHeading")}</h2>

      {contents.holdings.length === 0 ? (
        <p className="notice">{t("betaSlotsHoldingsNone")}</p>
      ) : (
        <div className={RECORD_LIST}>
          {contents.tier === "listed"
            ? /* Keyed on the position, because a listed holding carries no id
                 and is not given one: a booking id is nothing a designer's
                 screen reads, and publishing one to the whole lab to save an
                 index on a server-ordered list with no per-row state is a bad
                 trade. */
              contents.holdings.map((holding, at) => (
                <ListedCard holding={holding} lang={lang} t={t} key={at} />
              ))
            : contents.holdings.map((holding) => (
                <ReadableCard holding={holding} lang={lang} t={t} key={holding.bookingId} />
              ))}
        </div>
      )}

      {/* THE COMMISSIONED WAY INTO THE e-beam Job BUILDER, which is the second of
          the two `들어오는 길이 둘` names and the one that belongs to whoever
          stands at the machine. Until it landed nothing anywhere linked to that
          screen, so a builder that had shipped and deployed read, to the person
          it is for, as a builder that had not.

          UNDER THE LIST AND NOT ON EACH CARD. A loading is one cassette holding
          several of these commitments at once -- that is what the seat figures
          above it count -- so it is a fact about the run rather than about a
          booking, and a link per card would be the same destination offered as
          many times as the window is full.

          NOT GATED ON THE LIST BEING FULL. A window the lab opened this morning
          holds nothing yet and is still a run somebody may rehearse ahead of,
          and the sentence above already says the list is empty.

          A BUTTON AND NOT A TEXT LINK, AND NOT `이 슬롯의 e-beam Job 미리 짜 보기`
          EITHER. `"이 슬롯의 e-beam Job 미리 짜 보기" 라는 거 말고 "모의 JobMaker"
          버튼을 만들라니깐.` The words are the step pane's, out of one key: the
          flow editor already spends this exact pill on this exact tool, and two
          places that go to the same screen and say the same thing are one
          string. `이 슬롯의` was what the link had instead of a heading, and this
          page has one -- the slot's own name, at the top, with nothing else on
          the page to confuse it with. The day panel is where several slots stand
          in a row, and the panel no longer carries this control at all.

          The paragraph that stood here measured `.meta` against `.step-sum` for
          a `.text-link`'s inherited 17px. A pill carries its own type, so the
          wrapping paragraph is gone with the question it answered. */}
      {jobBuilderSlotId === null ? null : (
        <div className="record-actions">
          <OpenJobMakerButton from={{ kind: "slot", slotId: jobBuilderSlotId }} />
          {/* What that builder saved for this slot, as the paper it is typed in
              from. With nothing saved the sentence points at the button beside
              it, whose popup is where the suggested Jobs are made: a link of its
              own would open the builder's empty page, which suggests nothing. */}
          {hasSavedJobs ? (
            <PdfDownloadButton path={`/api/beta/slots/${jobBuilderSlotId}/jobs-pdf`} label="betaPdfDownloadJobs" />
          ) : (
            <p className="meta">{t("betaPdfSlotNoBatch")}</p>
          )}
        </div>
      )}
    </>
  );
}

/**
 * 제목과 의뢰자명, in that order, which is what the owner's first bullet asks for
 * and the whole of it.
 *
 * NO LINK AND NO SECOND FACT, which is the type's doing rather than this
 * component's: `ListedHolding` carries two fields and there is no third on the
 * value to draw. bookings.ts says why the projection is written that way round.
 */
function ListedCard({
  holding,
  lang,
  t,
}: {
  readonly holding: ListedHolding;
  readonly lang: Lang;
  readonly t: (key: DictKey) => string;
}) {
  return (
    <article className={RECORD}>
      <h3 className={RECORD_NAME}>{holding.title}</h3>
      <p className={`${RECORD_FACTS} meta`}>
        <Requester who={holding.requester} lang={lang} t={t} />
      </p>
    </article>
  );
}

/**
 * The same card with what the run costs on it, and the way into the flow.
 *
 * THE NAME IS THE CONTROL. A record's name is what a reader presses to open the
 * record, which is the grammar the chips list and the layouts list already use,
 * and what the press does here is go to the thing the name says. A 보기 beside it
 * would be a second thing to aim at for one destination.
 *
 * THE PARTS A HOLDING DOES NOT HAVE ARE DROPPED RATHER THAN PRINTED EMPTY. A
 * standalone step asks for no kind of exposure and a date slot's booking
 * reserves no minutes, so neither gets a fact saying what it is not.
 */
function ReadableCard({
  holding,
  lang,
  t,
}: {
  readonly holding: ReadableHolding;
  readonly lang: Lang;
  readonly t: (key: DictKey) => string;
}) {
  return (
    <article className={RECORD}>
      <h3 className={RECORD_NAME}>
        <Link className="text-link" href={`/slots/holdings/${holding.bookingId}`}>
          {holding.title}
        </Link>
      </h3>
      <p className={`${RECORD_FACTS} meta`}>
        {/* First in the run, which is where D113's column went. `withUnit` and
            not a plain space, so the figure and 분 cannot break apart at the
            narrow end of this page; fact-run.ts holds that rule. */}
        {holding.reservedMinutes === null ? null : (
          <>
            {withUnit(String(holding.reservedMinutes), t("betaSlotsMinutes"))}
            {FACT_SEPARATOR}
          </>
        )}
        {holding.exposureKind === null
          ? null
          : `${t(EXPOSURE_KIND_RULES[holding.exposureKind].labelKey)}${FACT_SEPARATOR}`}
        <Requester who={holding.requester} lang={lang} t={t} />
      </p>
    </article>
  );
}

/**
 * 의뢰자, introduced by a word and drawn in the card's own name voice.
 *
 * D111 IS WHY THERE IS A WORD HERE. A full e-beam window puts six names on one
 * screen, and the slot's own two carry `dt` labels while every requester carried
 * nothing but a position between two other fragments. The word is the label
 * those names never had, and it comes out of `SLOT_ROLE_LABEL` rather than off a
 * key written here, so the three roles this surface states are named in one
 * place. slot-people.ts says why that place is a table.
 *
 * `.slot-person-name` AND NOT A SECOND VOICE. It is the same class the 담당자
 * and the 연 사람 take on the slot's own card, which is the whole of what makes a
 * reader scanning for people able to find all three kinds at once: six names in
 * one weight, each with its role in front of it.
 */
function Requester({
  who,
  lang,
  t,
}: {
  readonly who: PersonNames;
  readonly lang: Lang;
  readonly t: (key: DictKey) => string;
}) {
  return (
    <>
      <span className="slot-person-role">{t(SLOT_ROLE_LABEL.requester)}</span>{" "}
      <span className="slot-person-name">{displayNameFor(who, lang)}</span>
    </>
  );
}
