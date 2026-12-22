"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import type { SavedLoadingView } from "@/lib/beta/loading-view";
import type { DictKey } from "@/lib/i18n";
import DismissDialog from "../DismissDialog";

/**
 * What this flow has already been rehearsed as, from the listing row.
 *
 * `그래서 공정 플로우 목록 페이지에서 "Job info" 버튼(어디에 두어야 할지는
 * 고민해봐야할듯)을 누르면 저장된 Job 목록이 뜨고 클릭해서 볼 수 있도록. 한 플로우에
 * 여러 전자빔리소그래피 스텝이 있을 수 있으니 어느 step에 속한 Job 목록인지도
 * 구분해서 뜨면 좋겠지.`
 *
 * IN THE ROW'S OWN ACTION CELL, WHICH IS THE OWNER'S OPEN QUESTION ANSWERED. The
 * parenthesis asked where it should go. It goes beside the pen and the can,
 * because those are the two things a reader already presses on this row and this
 * is a third thing to do to the same flow. The alternatives were a fact in the
 * run, which cannot be pressed, and a vertebra on the spine, which is a step's
 * progress and not a step's rehearsals.
 *
 * DRAWN ONLY WHERE THERE IS SOMETHING BEHIND IT, which the page decides by
 * handing this an empty array. Measured on the live database on 2026-12-14: two
 * of thirty-six flows carry an e-beam step at all, so a button on every row
 * would be thirty-four rows carrying a press that opens an empty box. The count
 * is in the label for the other half of the same point, which is that a press
 * whose contents are a surprise is a press a reader has to make to find out.
 *
 * A DIALOG AND NOT A PAGE. `저장된 Job 목록이 뜨고 클릭해서 볼 수 있도록` -- the
 * list appears and the reader clicks through it, so the list is a stop on the way
 * to the builder rather than a destination of its own.
 *
 * AND `DismissDialog` AND NOT A FOURTH SET OF DIALOG MECHANICS. That component
 * was called `RecipeStageDialog` until this press needed it, and its own
 * docblock already said the name was the only thing about a recipe in it: a
 * heading, the caller's contents, and 닫기 as the only way out, which is this
 * popup exactly. It carries Escape, focus in and back, and the inert row behind.
 */

/** One e-beam step of this flow and what is saved under it. */
export interface JobInfoGroup {
  /** 1-based, as the spine numbers it, so a reader matches the group to the dot they know. */
  readonly position: number;
  /** The process name's dictionary key, because this page has no language of its own on the server. */
  readonly processKey: DictKey;
  readonly saved: readonly SavedLoadingView[];
}

export default function JobInfoButton({
  rowName,
  groups,
}: {
  /**
   * What this row's controls are called, which is the chip's name until two
   * chips share one. D33: the page builds it, because which rows collide is a
   * fact about the list.
   */
  readonly rowName: string;
  /** Empty draws nothing at all, which is every flow with no rehearsal saved under it. */
  readonly groups: readonly JobInfoGroup[];
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  const count = groups.reduce((total, group) => total + group.saved.length, 0);
  if (count === 0) return null;

  const label = t("betaChipsJobInfo").replace("{count}", String(count));

  return (
    <>
      {/* The visible text is inside the accessible name, which is WCAG 2.5.3,
          and the row is in front of it for D33's reason: `chips.name` carries no
          UNIQUE, so a role query by label alone takes whichever row is first. */}
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
        aria-label={`${rowName} · ${label}`}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <DismissDialog
        open={open}
        heading={t("betaChipsJobInfoHeading")}
        onClose={() => setOpen(false)}
      >
        {/* ONE GROUP PER E-BEAM STEP, EVEN WHERE THERE IS ONLY ONE. `어느 step에
            속한 Job 목록인지도 구분해서` is not a guess about the future: one of the
            two flows that have an e-beam step has two of them, so a flat list
            would already be wrong on half of them. */}
        {groups.map((group) => (
          <div className="job-info-group" key={group.position}>
            <p className="caption-strong">
              {t("betaChipsJobInfoStep")
                .replace("{position}", String(group.position))
                .replace("{process}", t(group.processKey))}
            </p>
            <ul className="job-info-list">
              {group.saved.map((saved) => (
                <li key={saved.href}>
                  <a className="text-link" href={saved.href}>
                    {saved.name}
                  </a>
                  <span className="meta">
                    {[
                      saved.cassetteType,
                      saved.jobNames.length === 0
                        ? t("betaFlowSavedLoadingNoJobs")
                        : saved.jobNames.join(", "),
                    ].join(FACT_SEPARATOR)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </DismissDialog>
    </>
  );
}
