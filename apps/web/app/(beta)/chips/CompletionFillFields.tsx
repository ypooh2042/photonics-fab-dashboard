"use client";

import { useLanguage } from "@/components/LanguageContext";
import { listedChoice } from "@/lib/beta/choice";
import {
  coatFigures,
  measurementTyped,
  type CompletionStep,
  type FillAsk,
  type FillDraft,
  type MeasureAsk,
} from "@/lib/beta/completion-fill";
import { machineOptionLabel, type MachineView } from "@/lib/beta/equipment-pick";
import { factRun, withUnit } from "@/lib/beta/fact-run";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { MEASURED_STEP_PARAMS, rowsTakingTyping } from "@/lib/beta/measured-fields";
import { STEP_REGISTRY } from "@/lib/beta/step-registry";
import type { DictKey } from "@/lib/i18n";
import ChoiceField from "../ChoiceField";
import { FieldBox } from "../FieldBoxes";
import MeasuringEquipmentField from "./[id]/MeasuringEquipmentField";

/** `6. 식각 · SiN_DH`, which is what tells one etch of a flow from the next. */
export function completionStepSays(step: CompletionStep, t: (key: DictKey) => string): string {
  return factRun([`${step.position}. ${t(STEP_REGISTRY[step.stepType].label)}`, ...step.names]);
}

/**
 * One step of the closing popup's second question: its 장비 where it names none,
 * then each 실측 box nobody has filled, then the machine they were read off.
 *
 * A FIELDSET, because the same box repeats down the popup, two etches in a flow
 * and two `strip 전 단차`. The legend is what a reader or a screen reader has to
 * tell them apart, so no caption carries a number that could be taken for a
 * figure.
 *
 * The planned figure stands in a box as its placeholder, for the pane's reason:
 * an untouched box says nobody measured.
 */
export default function CompletionFillFields({
  ask,
  draft,
  instruments,
  busy,
  onChange,
}: {
  readonly ask: FillAsk;
  readonly draft: FillDraft;
  readonly instruments: readonly MachineView[];
  readonly busy: boolean;
  readonly onChange: (next: FillDraft) => void;
}) {
  const { t } = useLanguage();
  const { machine, measure } = ask;
  return (
    <fieldset className="completion-step">
      <legend className="caption-strong">{completionStepSays(ask, t)}</legend>
      {machine === null ? null : (
        <div className={FIELD_PACK}>
          <ChoiceField
            name={`equipment_${ask.stepId}`}
            label="betaFlowEquipment"
            value={draft.equipmentId === null ? undefined : listedChoice(draft.equipmentId)}
            options={machine.machines.map((one) => ({
              id: one.id,
              label: machineOptionLabel(one, t("betaEquipmentUnavailable")),
              labelEn: null,
            }))}
            offersTyped={false}
            editable
            busy={busy}
            onChange={(next) =>
              onChange({
                ...draft,
                equipmentId: next !== undefined && next.kind === "listed" ? next.optionId : null,
              })
            }
          />
        </div>
      )}
      {measure === null ? null : (
        <>
          <MeasuredBoxes
            measure={measure}
            typed={draft.typed}
            busy={busy}
            onType={(key, value) => onChange({ ...draft, typed: withTyped(draft.typed, key, value) })}
          />
          {measure.asksInstrument ? (
            <MeasuringEquipmentField
              machines={instruments}
              picked={draft.measuredEquipmentId}
              stored={null}
              editable
              busy={busy}
              onPick={(measuredEquipmentId) => onChange({ ...draft, measuredEquipmentId })}
            />
          ) : null}
          {storable(ask, draft) ? null : (
            <p className="step-sum">
              <span className="fact-warn">{t("betaErrInvalidInput")}</span>
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}

/** Whether the server would take this step's figures, asked with the schema it asks with. */
export function storable(ask: FillAsk, draft: FillDraft): boolean {
  return (
    ask.measure === null ||
    Object.keys(draft.typed).length === 0 ||
    MEASURED_STEP_PARAMS[ask.stepType].safeParse(measurementTyped(ask.measure, draft.typed)).success
  );
}

function withTyped(typed: FillDraft["typed"], key: string, value: unknown): FillDraft["typed"] {
  const rest = Object.fromEntries(Object.entries(typed).filter(([held]) => held !== key));
  return typeof value === "number" ? { ...rest, [key]: value } : rest;
}

function MeasuredBoxes({
  measure,
  typed,
  busy,
  onType,
}: {
  readonly measure: MeasureAsk;
  readonly typed: FillDraft["typed"];
  readonly busy: boolean;
  readonly onType: (key: string, value: unknown) => void;
}) {
  const { t } = useLanguage();
  const word = t("betaFlowMeasured");
  if (measure.kind === "figures") {
    return (
      <div className={FIELD_PACK}>
        {measure.boxes.map(({ box, planned }) => (
          <FieldBox
            key={box.key}
            field={box}
            value={typed[box.key]}
            writable
            busy={busy}
            measuredAgainst={{ planned, word }}
            onSet={onType}
          />
        ))}
      </div>
    );
  }
  const typing = rowsTakingTyping(measure.rows, coatFigures(measure, typed));
  const numbered = measure.open.length > 1;
  return measure.open.map(({ at, resist }) => {
    const row = measure.rows[at];
    return (
      <div className="completion-coat" key={row.stage}>
        <p className="step-sum">
          {factRun([
            ...(numbered ? [`${t("betaFlowStageNumber")} ${row.stage}`] : []),
            resist,
            ...(row.rpm === undefined ? [] : [withUnit(String(row.rpm), "rpm")]),
          ])}
        </p>
        <FieldBox
          field={{ key: "thicknessNm", label: "betaFlowFieldThicknessNm", kind: "decimal" }}
          value={typed[at]}
          indexedAs={numbered ? row.stage : undefined}
          writable={typing[at]}
          busy={busy}
          measuredAgainst={{ planned: row.targetNm, word }}
          onSet={(_, value) => onType(String(at), value)}
        />
      </div>
    );
  });
}
