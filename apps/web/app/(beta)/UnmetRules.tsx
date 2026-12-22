import { FACT_SEPARATOR, withUnit } from "@/lib/beta/fact-run";
import { FIT_RULE_KEYS, type FitCheck } from "@/lib/beta/slot-fit";
import type { DictKey } from "@/lib/i18n";

/**
 * The rules a layout breaks, each beside both of its numbers.
 *
 * ONE RENDERING, TWO SURFACES. This was the inside of the booking panel's
 * refusal box, and it is what the designer already recognises as the answer to
 * "why not": the rule, what the slot asks for, what the analyzer measured. The
 * refusal became a warning and the same list now also has to reach the person
 * who runs the slot, so it moved here rather than being written a second time
 * in a second file. Two renderings of one verdict is the shape where the two
 * screens eventually disagree about which rule failed.
 *
 * No `"use client"` and no hooks, so it renders inside the panel's client tree
 * and on the server for the holding page. The translator arrives as a prop for
 * that reason: one caller has it off `useLanguage`, the other off the request's
 * own language.
 *
 * `.book-rules` keeps the single indent its own rule in design-system.css
 * argues for, and the figures sit under the sentence they belong to rather
 * than further in.
 */
export default function UnmetRules({
  failed,
  t,
}: {
  readonly failed: readonly FitCheck[];
  readonly t: (key: DictKey) => string;
}) {
  return (
    <ul className="book-rules">
      {failed.map((check) => {
        /* `withUnit` AND NOT A STRING WITH A SPACE IN IT, which is D177 at a
           site fact-run.ts's own sweep did not reach. Measured on
           /slots/holdings/7 at 400 before this, the line read
           `조건 10.5 mm · 측정값 0 mm` with every space a break opportunity, so
           a wrap could leave `10.5` ending one line and `mm` beginning the
           next: a tolerance with no unit beside a unit with no tolerance. A
           count takes none, which is what `check.unit` already decided. */
        const figure = (said: number) =>
          check.unit === "mm" ? withUnit(String(said), "mm") : String(said);
        return (
          <li key={check.rule}>
            <span>{t(FIT_RULE_KEYS[check.rule])}</span>
            <span className="book-figures">
              {t("betaBookRequired")} {figure(check.required)}
              {FACT_SEPARATOR}
              {t("betaBookMeasured")} {figure(check.measured)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
