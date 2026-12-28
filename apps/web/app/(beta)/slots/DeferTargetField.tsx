"use client";

import { useId } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { DeferDestinations } from "@/lib/beta/bookings";
import type { DeferTarget } from "@/lib/beta/defer-pick";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { nameDeferralSlots } from "@/lib/beta/slot-pick-naming";
import type { DictKey } from "@/lib/i18n";

const IN_TURN = "in-turn";

/** What the press will do for the choice as it stands. */
function warningKey(inTurn: DeferDestinations["inTurn"], target: DeferTarget): DictKey {
  // Not chosen has two reasons: the machine is uncertain, or a slot that was picked
  // is to be picked again.
  if (target === null) return inTurn === null ? "betaSlotsDeferWarningChoose" : "betaSlotsDeferWarningAgain";
  if (target !== IN_TURN) return "betaSlotsDeferWarningOne";
  return inTurn === "run" ? "betaSlotsDeferWarningRun" : "betaSlotsDeferWarning";
}

/**
 * WHERE THE WORK GOES, AND WHAT THE PRESS WILL DO ABOUT IT.
 *
 * One component for the popup and for the holding page's inline question, so the
 * two cannot offer different slots or describe one move two ways.
 *
 * WITH NOTHING AHEAD IT SAYS SO BEFORE THE PRESS, in the refusal's own words.
 * The caller holds 옮기기 back on the same condition, a null `target`.
 */
export default function DeferTargetField({
  destinations,
  target,
  busy,
  onTarget,
}: {
  readonly destinations: DeferDestinations;
  readonly target: DeferTarget;
  readonly busy: boolean;
  readonly onTarget: (target: DeferTarget) => void;
}) {
  const { t, lang } = useLanguage();
  const base = useId();
  if (destinations.slots.length === 0) {
    return <p className="notice notice-warn">{t("betaErrDeferralNoNextRun")}</p>;
  }

  // A closed native select clips long names. Repeat the exact option below it
  // where it can wrap, including any tie-breaker, and name both origins.
  const options = nameDeferralSlots(destinations.slots, t, lang);
  const picked = options.find((option) => option.id === target);
  const box = fieldMarkup({
    base,
    caption: t("betaSlotsDeferTarget"),
    width: "prose",
    drawn: { hint: picked !== undefined },
  });
  // A single destination already shows the resulting minutes on each booking.
  const reprices = target === IN_TURN && destinations.slots.some((slot) => slot.beamCurrentNa !== null);
  return (
    <>
      <label className={box.className}>
        <span>{t("betaSlotsDeferTarget")}</span>
        <select
          name="deferTarget"
          value={target ?? ""}
          disabled={busy}
          {...box.control}
          onChange={(event) =>
            onTarget(event.target.value === IN_TURN ? IN_TURN : Number(event.target.value))
          }
        >
          {target === null ? (
            <option value="" disabled>
              {t("betaSlotsDeferTargetChoose")}
            </option>
          ) : null}
          {destinations.inTurn === null ? null : (
            <option value={IN_TURN}>{t("betaSlotsDeferInTurn")}</option>
          )}
          {options.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {picked ? (
          <small id={box.id.hint}>
            {picked.name}
            {destinations.slots.find((slot) => slot.id === target)?.openedByHand
              ? null
              : FACT_SEPARATOR + t("betaSlotsOpenedByTimetable")}
          </small>
        ) : null}
      </label>
      <p className="notice notice-warn">
        {t(warningKey(destinations.inTurn, target))}
        {reprices ? ` ${t("betaSlotsDeferReprices")}` : null}
      </p>
    </>
  );
}
