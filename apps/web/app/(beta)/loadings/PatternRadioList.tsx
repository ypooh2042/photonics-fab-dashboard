"use client";

import { useLanguage } from "@/components/LanguageContext";
import { factRun } from "@/lib/beta/fact-run";
import { formatBytes } from "@/lib/beta/bytes";
import { sourceKey } from "@/lib/beta/loading-pattern-list";
import type { PatternCandidate, UnanalyzedUpload } from "@/lib/beta/ebeam-jobs";
import { UNPICKABLE_KEYS } from "@/lib/beta/layout-analysis-state";
import { displayLayoutName } from "@/lib/beta/layout-name";

/**
 * A list of patterns a reader picks one of, as a radio group.
 *
 * TWO POPUPS DRAW THIS AND IT IS ONE COMPONENT. The `+` popup offers what this
 * Batch's origin shoots and the 내 패턴 가져오기 popup behind it offers the reader's
 * own uploads, which are two lists and the same row: a pattern's facts, whether
 * the list already holds it, and a control to choose it. The two differ only in
 * the group's `name`, and a second copy of this markup would be a second place
 * the key invariant below can be got wrong.
 *
 * ONE ROW PER PATTERN, WHICH IS THE CANDIDATE LIST'S PROPERTY AND NOT THIS
 * COMPONENT'S. The key is `sourceKey`, so two rows sharing a key is a radio
 * group the browser cannot hold a choice in: React asks for both to be checked,
 * the group allows one, and the row that lights is whichever came first in the
 * document. Measured on the ordinary case of a person running their own exposure
 * out of their own window -- a press on the third of four rows lit the first.
 * The step list is deduplicated at its root, in `offeredSteps`, and the upload
 * list is one row per layout row; nothing here guards either, because a guard
 * here would leave the letters and the `(선택됨)` marks still counting the
 * copies.
 *
 * THE KEY IS ALSO WHY `step:` AND `layout:` ARE SPELLED OUT. Step 1 and layout 1
 * both exist, and a key that was the bare id would make the two one row for
 * exactly this purpose.
 *
 * THE `value` IS THAT KEY, WHICH IS THE GROUP'S IDENTITY MADE READABLE. React's
 * own `key` never reaches the document, and a duplicate one is silent in a
 * production bundle because React strips the warning, so without this the one
 * defect this list can have is invisible to everything but a person pressing
 * rows. `pattern-pick-render.test.tsx` reads these.
 *
 * `unavailable` IS THE UPLOADS THE ANALYZER HAS NOT FINISHED WITH, drawn after
 * the choices as rows whose radio is disabled and which say why. They carry the
 * same `layout:<id>` value a ready upload would, and a layout is in one list or
 * the other, so the key invariant above still holds.
 */
export default function PatternRadioList({
  name,
  candidates,
  picked,
  busy,
  onPick,
  unavailable = [],
}: {
  /** The radio group's name. Two groups on one screen may not share one. */
  readonly name: string;
  readonly candidates: readonly PatternCandidate[];
  readonly picked: string | null;
  readonly busy: boolean;
  readonly onPick: (entry: PatternCandidate) => void;
  readonly unavailable?: readonly UnanalyzedUpload[];
}) {
  const { t } = useLanguage();

  return (
    <ul className="layer-pick-list">
      {candidates.map((entry) => (
        <li className="layer-pick-row" key={sourceKey(entry)}>
          {/* The wrapping label names the radio, and its text is the pattern's
              facts, so the name contains the visible text and WCAG 2.5.3 holds by
              construction. */}
          <label>
            <input
              type="radio"
              name={name}
              value={sourceKey(entry)}
              checked={picked === sourceKey(entry)}
              disabled={busy}
              onChange={() => onPick(entry)}
            />
            {/* WHAT A READER PICKS BY, AND IT IS A DIFFERENT FACT PER SOURCE.

                A STEP'S OWN PLACE IS IN THE RUN, because the two facts in front
                of it belong to the CHIP. A chip exposed twice offers two patterns
                reading one name, and a reader asked to pick one of them has
                nothing to pick by. It is the number the flow editor's rail
                already prints beside that step, so it is a figure this reader has
                seen; the step's own id is not, and is a database row number
                rather than anything about their process.

                AN UPLOAD'S IS ITS SIZE, for the same reason and off the same
                ladder. `unique-names.ts` records that two layouts of one name is
                not an error, and D49 settled which fact separates them: the file
                size, which is what the shelf on /layouts already shows
                beside every name. So the two screens tell the same files apart by
                the same figure rather than by two. */}
            <span className="body-strong">
              {factRun(
                entry.kind === "step"
                  ? [
                      entry.chipName,
                      ...(entry.layoutName === null
                        ? []
                        : [displayLayoutName(entry.layoutName)]),
                      `${t("betaFlowStepWord")} ${entry.position}`,
                    ]
                  : [displayLayoutName(entry.layoutName), formatBytes(entry.gdsByteSize)],
              )}
            </span>
            {entry.chosen ? (
              <span className="step-sum layer-pick-mark">{t("betaLoadingPatternChosen")}</span>
            ) : null}
          </label>
        </li>
      ))}
      {unavailable.map((entry) => (
        <li className="layer-pick-row" key={`layout:${entry.layoutId}`}>
          <label>
            <input type="radio" name={name} value={`layout:${entry.layoutId}`} disabled />
            <span className="body-strong">
              {factRun([displayLayoutName(entry.layoutName), formatBytes(entry.gdsByteSize)])}
            </span>
            <span className="step-sum layer-pick-mark">{t(UNPICKABLE_KEYS[entry.analysis])}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
