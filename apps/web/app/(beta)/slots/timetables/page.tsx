import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "../../glyphs";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { frameClass } from "@/lib/beta/page-frame";
import { requireActive } from "@/lib/beta/session";
import { readTimetableBoard } from "@/lib/beta/slot-timetable-commands";
import PlaceNowButton from "./PlaceNowButton";
import TimetableCard from "./TimetableCard";

/**
 * WHEN THE LAB'S STANDING RUNS GO OUT, AS THE PEOPLE WHO DECIDE IT READ IT.
 *
 * `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.` The four runs were
 * literals in lib/beta/slot-timetables.ts, so moving the e-beam window off
 * Tuesday was a deploy and the person who actually decides that could not do it.
 *
 * UNDER /slots AND NOT AT A TOP LEVEL, which is the notices page's own
 * argument: the only way in is one link on the month, `currentEntry()` matches
 * by longest prefix so this URL lights the 공정 슬롯 pill, and a second nav
 * destination for a page reached from one link would be a third way to find a
 * page that has one.
 *
 * ITS OWN ROUTE AND NOT THE MONTH WITH A PANEL ON IT. /slots is the
 * calendar, and the owner has already had three shut notice headings taken off
 * the top of it for being three lines the month did not get. This page is read
 * by one or two people, a few times a year, and the month is read by every
 * designer every week.
 *
 * NOT FOUND AND NOT A REFUSAL FOR ANYBODY BUT THE SITE ADMIN. 그 정기 run 일정
 * 고치기는 사이트 관리자 전용 권한으로 넣어주고. The office is what every press here
 * needs, whether or not its holder also has the grant, and a page that drew the boxes and then refused the press would be offering a
 * control the route will not accept, which this surface's own rule forbids. A
 * read-only view of the cadences was the alternative and earns nothing: a
 * designer's question is which Friday to book into, and the month answers it
 * with the actual slots.
 */
export default async function BetaSlotTimetablesPage() {
  const me = await requireActive("/slots/timetables");
  if (me.office !== "admin") notFound();

  const board = readTimetableBoard(me);
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);

  return (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      {/* The chevron says nothing out loud, so the name says it instead: this
          link and the bar's own 공정 슬롯 go to the same page. The notices page
          spells its way out exactly this way, and these are the same two
          strings rather than a second pair saying the same thing. */}
      <Link className="text-link text-link-back" href="/slots" aria-label={t("betaSlotNoticesBackAria")}>
        <ChevronLeftIcon />
        {t("betaSlotNoticesBack")}
      </Link>

      <h1 className="display-md">{t("betaTimetableHeading")}</h1>
      <p className="body">{t("betaTimetableIntro")}</p>
      {/* The one consequence of a save, said once at the top rather than on each
          of the four cards. slot-timetable-commands.ts is where the decision it
          describes is argued, and each card now carries the advice that fits the
          number it is reporting, because closing a slot is right about one of
          the two things a save leaves behind and wrong about the other. */}
      <p className="meta">{t("betaTimetableScope")}</p>

      {/* AND THE THING THAT MAKES A SAVE REACH THE CALENDAR AT ALL.
          Measured: the placer is in no crontab, no systemd timer and no route,
          so until this button a save changed what the next run would lay and
          the next run was a shell command nobody had been told to type.
          PlaceNowButton.tsx says why a pressed button is not the page read
          scripts/place-slots.ts argues against. Every reader of this page holds
          the office already, because the page answers notFound without it. */}
      <div className="timetable-placement">
        <PlaceNowButton />
        <p className="meta">{t("betaTimetablePlaceHint")}</p>
      </div>

      {board.runs.map((run) => (
        <TimetableCard
          key={run.timetable.key}
          timetable={run.timetable}
          placed={run.placed}
          halted={run.halted}
          open={run.open}
          today={board.today}
        />
      ))}
    </section>
  );
}
