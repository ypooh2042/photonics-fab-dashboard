"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import type { PlacementSummary } from "@/lib/beta/slot-timetable-commands";
import { SLOT_TIMETABLE_SHAPES } from "@/lib/beta/slot-timetables";

/**
 * RUNS THE PLACER, AND SAYS WHAT IT DID.
 *
 * MEASURED: NOTHING ELSE RUNS IT. The generator is in no crontab, no systemd
 * timer and no route; `npm run slots:place` is a command somebody types into a
 * shell. So an admin could change a run's schedule here, press 저장, open
 * the month and find nothing different, with nothing on either page saying that
 * the calendar is filled by a command nobody had run.
 *
 * ON THIS PAGE AND NOT ON THE MONTH, which is where the question is asked. The
 * month is read by every designer every week and answers what can be booked;
 * this page is read by the one or two people who decide the schedules, a few
 * times a year, and the press belongs beside the save that made it necessary.
 *
 * `secondary` AND NOT `primary`, because the four saves above it are the page's
 * subject. This is the step after one of them, it writes nothing an operator has
 * typed, and it is safe to press twice, so the loudest cell on the page would be
 * spent on the least consequential control. It is worded rather than a glyph
 * because it is not one of the owner's six gestures and nothing in glyphs.tsx
 * draws it.
 *
 * WHAT IT DID IN FIGURES AND NOT A TICK. `0 placed, 31 already there` is the
 * answer on the second press and it is the right answer, which a tick could not
 * distinguish from the first press's. The placer's idempotence is why the button
 * needs no question in front of it: every occurrence in the horizon is offered
 * to the database and 0025's unique index keeps the new ones.
 *
 * AND WHICH RUNS IT SKIPPED, by name, because the figures alone are the same for a
 * stopped run as for one with nothing new to lay.
 */
export default function PlaceNowButton() {
  const { t } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<PlacementSummary | null>(null);
  const [failure, setFailure] = useState<PostFailure | null>(null);

  async function place() {
    setBusy(true);
    setFailure(null);
    setSummary(null);

    const result = await postBeta<{ placement: PlacementSummary }>("/api/beta/slot-placement", {});

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setSummary(result.data.placement);
    // The cards are drawn from a server read of the placed occurrences, so the
    // two numbers this just reported are also two numbers every card's
    // `이 일정과 값이 다른 깔린 슬롯` run is computed from.
    router.refresh();
  }

  return (
    <>
      <div className="record-actions">
        <button
          type="button"
          /* D233, AND THE OWNER SETTLED IT THE OTHER WAY ON 2026-11-30.
             `그래 그러면 primary로 해`. Placing the slots is this page's main
             action, so it takes the loudest rung and the four saves below it are
             edits to the record it acts on.

             THAT OVERRULES THE MAKER'S OWN NOTE, WHICH THIS COMMENT USED TO
             FOLLOW. The note said 저장 넷이 페이지의 주제이고 이건 그 뒤의 한
             걸음, and on 11-29 this button was dropped to `quiet` to paint that.
             Measured then: its border went -56 to -7.3 against the saves' -42.4,
             so both signals agreed it was subordinate. The owner read that and
             said the ranking itself was wrong, not the paint.

             WHAT THE TWO FIGURES IN THE ROW CANNOT DO IS SETTLE THIS, which is
             worth keeping. `borderDeltaL -56` and `inkRatio 12.63` are a
             lightness delta and a contrast ratio, so no rank lives between them.
             What ranks here is the shape, and `primary` is a fill rather than an
             outline, which is a rung the saves cannot reach while they are
             glyphs. */
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          disabled={busy}
          onClick={place}
        >
          {t(busy ? "betaTimetablePlacing" : "betaTimetablePlaceNow")}
        </button>
      </div>
      {/* Always in the DOM and empty until the press, for the reason SaveButton
          gives: a live region inserted at the same moment as its text does not
          announce. */}
      <div role="status" aria-live="polite">
        {summary === null ? null : (
          <p className="notice">
            {[
              `${t("betaTimetablePlacedCount")}${FACT_SEPARATOR}${summary.placed}`,
              `${t("betaTimetableAlreadyCount")}${FACT_SEPARATOR}${summary.already}`,
              ...(summary.halted.length === 0
                ? []
                : [
                    `${t("betaTimetableHaltedRuns")}${FACT_SEPARATOR}${summary.halted
                      .map((key) => t(SLOT_TIMETABLE_SHAPES[key].labelKey))
                      .join(", ")}`,
                  ]),
              `${summary.from} → ${summary.through}`,
            ].join(FACT_SEPARATOR)}
          </p>
        )}
        {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
      </div>
    </>
  );
}
