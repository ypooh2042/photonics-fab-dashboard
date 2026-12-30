"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import type { StepReadout, StepText } from "@/lib/beta/flow-readout";
import DismissDialog from "../DismissDialog";
import { EyeIcon } from "../glyphs";

/**
 * The eye on a flow's row, and the whole flow it opens as running text.
 *
 * `공정 플로우 목록에서, 수정 아이콘 오른쪽에 눈동자 모양 아이콘 만들어서 이거 누르면
 * 공정 스텝별 정보를 한눈에 볼 수 있게 줄글로 주루룩 띄워주는 기능.` Reading a flow
 * otherwise means opening it and pressing each step in turn.
 *
 * On every row, a flow with no steps included, so the pen, the copy and the can
 * stand at one place down the list. The popup is headed with the chip's name,
 * because it covers the row it came from.
 */
export default function FlowReadoutButton({
  rowName,
  chipName,
  steps,
}: {
  /** What this row's controls are called, for the reason ChipRowControls gives. */
  readonly rowName: string;
  readonly chipName: string;
  readonly steps: readonly StepReadout[];
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-haspopup="dialog"
        aria-label={`${rowName} · ${t("betaChipsReadout")}`}
        onClick={() => setOpen(true)}
      >
        <EyeIcon />
      </button>
      <DismissDialog open={open} heading={chipName} onClose={() => setOpen(false)}>
        <FlowReadout steps={steps} />
      </DismissDialog>
    </>
  );
}

/** The flow itself. Its strings arrive in the reader's language; flow-readout.ts makes them. */
export function FlowReadout({ steps }: { readonly steps: readonly StepText[] }) {
  const { t } = useLanguage();
  if (steps.length === 0) return <p className="notice">{t("betaChipsNoSteps")}</p>;
  return (
    <ol className="flow-readout">
      {steps.map((step) => {
        const blank =
          step.planned.length === 0 && step.measured.length === 0 && step.etchLine === null && step.note === null;
        return (
          <li key={step.position}>
            <p className="caption-strong">
              {`${step.position}. ${step.process}`}
              {step.done ? (
                <span className="fact-ok">{`${FACT_SEPARATOR}${t("betaChipsDone")}`}</span>
              ) : null}
            </p>
            <div>
              {/* Keyed on the place, because two stages of one recipe can read identically. */}
              {step.planned.map((line, at) => (
                <p key={at}>{line}</p>
              ))}
              {step.measured.length === 0 ? null : (
                <p>{`${t("betaFlowMeasured")}: ${factRun(step.measured)}`}</p>
              )}
              {step.etchLine === null ? null : <p>{step.etchLine}</p>}
              {step.note === null ? null : (
                <p className="step-memo">{`${t("betaEquipmentUsageNote")}${FACT_SEPARATOR}${step.note}`}</p>
              )}
              {blank ? <p>{t("betaChipsReadoutBlank")}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
