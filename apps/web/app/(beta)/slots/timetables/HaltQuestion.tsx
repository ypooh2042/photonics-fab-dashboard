"use client";

import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { weekdayName } from "@/lib/beta/slot-calendar";
import type { StandingSlot } from "@/lib/beta/slot-timetable-commands";

/**
 * THE QUESTION IN FRONT OF STOPPING A RUN, WHICH CLOSES WHAT NOBODY HAS RESERVED.
 *
 * `그래 함께 닫는 방향으로 가자.` A closed slot does not come back and neither does
 * its date, so the days are named before the press rather than counted after it.
 *
 * SlotControls' close question in every part: the danger notice, the danger press
 * and the quiet way out, with no name to type back because the rows are kept. The
 * card owns whether it is open and the switch that opened it, so Escape and 취소
 * both end there.
 *
 * It is drawn from the page's last read. What the press closed is said afterwards
 * from the server's own count.
 */
export default function HaltQuestion({
  run,
  slots,
  busy,
  onConfirm,
  onCancel,
}: {
  /** The run's name, which leads both presses because four cards stand on the page. */
  readonly run: string;
  /** Everything the run has open and ahead. */
  readonly slots: readonly StandingSlot[];
  readonly busy: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const { t, lang } = useLanguage();
  const closing = slots.filter((slot) => slot.bookings === 0);
  const staying = slots.length - closing.length;
  const confirm = t(busy ? "betaTimetableSwitching" : "betaTimetableHaltConfirm");

  return (
    <div
      className="escape-scope"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || busy) return;
        event.stopPropagation();
        onCancel();
      }}
    >
      <p className="notice notice-error">{t("betaTimetableHaltWarning")}</p>
      {/* `FACT_SEPARATOR` before the dates and not `factRun` over them, for the
          card's own reason: twelve dates in one unbreakable fact overflow it. */}
      <p className="meta">
        {factRun([t("betaTimetableHaltCloses"), String(closing.length)])}
        {FACT_SEPARATOR}
        {closing.map((slot) => `${slot.onDate} (${weekdayName(slot.onDate, lang)})`).join(", ")}
      </p>
      {staying === 0 ? null : (
        <p className="meta">{factRun([t("betaTimetableHaltStays"), String(staying)])}</p>
      )}
      <div className="record-actions record-confirm">
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "primary", tone: "danger" })}
          disabled={busy}
          aria-label={`${run} · ${confirm}`}
          onClick={onConfirm}
        >
          {confirm}
        </button>
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
          disabled={busy}
          aria-label={`${run} · ${t("cancel")}`}
          onClick={onCancel}
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
