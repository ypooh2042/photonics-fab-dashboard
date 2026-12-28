"use client";

import Link from "next/link";
import { useLanguage } from "@/components/LanguageContext";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { slotDetailHref, weekdayName } from "@/lib/beta/slot-calendar";
import type { StandingSlot } from "@/lib/beta/slot-timetable-commands";

/**
 * What a stopped run still has on the calendar, one link per slot.
 *
 * A stop leaves the reserved ones open, so these are still bookable and nothing
 * else says so. One whose reservation was withdrawn since is here too, empty. It
 * offers no way to close them together: what becomes of them is decided slot by
 * slot, on each one's own page.
 *
 * The second figure is how many of the slots somebody has reserved into, which is
 * what the same two words count on a card that is placing. Each line then says how
 * many reservations its own slot holds.
 */
export default function StandingSlots({
  run,
  slots,
}: {
  /** The run's name. Two runs can go out on one day, so a date alone would name two links. */
  readonly run: string;
  readonly slots: readonly StandingSlot[];
}) {
  const { t, lang } = useLanguage();
  if (slots.length === 0) return <p className="meta">{t("betaTimetableStandingNone")}</p>;

  const reserved = slots.filter((slot) => slot.bookings > 0).length;
  return (
    <>
      <p className="notice">
        {factRun([
          t("betaTimetableStanding"),
          String(slots.length),
          ...(reserved === 0 ? [] : [t("betaTimetableStrandedBooked"), String(reserved)]),
        ])}
      </p>
      <ul className="timetable-stale-list">
        {slots.map((slot) => {
          const line = [
            `${slot.onDate} (${weekdayName(slot.onDate, lang)})`,
            ...(slot.bookings === 0 ? [] : [t("betaTimetableStaleBooked"), String(slot.bookings)]),
          ].join(FACT_SEPARATOR);
          return (
            <li key={slot.slotId}>
              <Link
                className="text-link"
                href={slotDetailHref(slot.slotId)}
                aria-label={`${run}${FACT_SEPARATOR}${line}`}
              >
                {line}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="meta">{t("betaTimetableStandingNote")}</p>
    </>
  );
}
