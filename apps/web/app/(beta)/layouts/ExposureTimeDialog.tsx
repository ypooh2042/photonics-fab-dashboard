"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import {
  estimateLayoutExposure,
  type LayoutExposureEstimate,
} from "@/lib/beta/exposure-estimate";
import {
  calculatorFigureKeys,
  layerPickRows,
  pickedLayers,
  toggled,
} from "@/lib/beta/exposure-layer-pick";
import { doseRun } from "@/lib/beta/booking-verdict";
import { unbroken, withUnit } from "@/lib/beta/fact-run";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { squareMillimetres } from "@/lib/beta/layout-extent";
import type { LayoutLayer } from "@/lib/beta/layout-analysis";
import {
  BEAM_CURRENTS_NA,
  formatBeamCurrent,
  type BeamCurrentNa,
} from "@/lib/beta/slot-step-types";
import { countPhrase, type DictKey } from "@/lib/i18n";
import ExposureLayerFigure from "../ExposureLayerFigure";

/**
 * How long this layout would take to write, asked of the layout itself.
 *
 * `계산기 모양 아이콘 누르면 팝업으로 "노광 시간 계산" 뜨고, 전자빔 전류랑 노광
 * 레이어 선택하면 예상 시간 계산해주는 방식으로`, and then `아 도즈도
 * 입력받아야지`. The figure already existed and only the booking path could ask
 * for it: a designer on this page had to name a chip, build a flow, fill an
 * e-beam step and pick a slot before the site would say what their own file
 * costs. This asks the same arithmetic with three boxes instead of four pieces
 * of state.
 *
 * NOTHING IS WRITTEN AND THAT DECIDES THE SHELL. The window picker and the layer
 * picker both end in 확인, because a press there changes a row. This has one way
 * out, so Escape, 닫기 and the backdrop are one transition through the element's
 * own `close` and there is no confirm to draw. It is also why the boxes are not
 * reseeded on the way in: a dialog that stores something has an abandoned
 * session to discard, and `ExposureLayerPickDialog` seeds its ticks for exactly
 * that reason, while a designer who shuts this to read the card and opens it
 * again wants the dose they typed to still be there.
 *
 * THE ANSWER IS COMPUTED IN RENDER AND HELD NOWHERE. Three pieces of state, and
 * the minutes, the figure's revealed groups and the tick list are all functions
 * of them. An effect keeping a fourth value in step with the other three is the
 * one way this surface could show a designer a figure that belongs to inputs
 * they have already changed.
 */
export default function ExposureTimeDialog({
  open,
  subject,
  layers,
  patternFileId,
  onClose,
}: {
  readonly open: boolean;
  /** Which layout these minutes are about, said in the heading, because a shelf holds many. */
  readonly subject: string;
  /** Every layer the layout draws, as its analysis measured them. `layouts.layers_json` holds these whatever became of the pictures. */
  readonly layers: readonly LayoutLayer[];
  /** The layout's per-layer polygon document, or null, which leaves the figure on its rectangles. */
  readonly patternFileId: number | null;
  readonly onClose: () => void;
}) {
  const { t, lang } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [beamCurrentNa, setBeamCurrentNa] =
    useState<BeamCurrentNa>(DEFAULT_CURRENT_NA);
  /**
   * The dose as typed, parsed at the edge rather than on each keystroke.
   *
   * A half-typed `3.` is a number nobody means yet and `Number("3.")` is 3, so a
   * box holding the parse would snap under the designer's hands. `null` for an
   * empty box, which `estimateLayoutExposure` answers with a sentence rather
   * than with a figure.
   */
  const [dose, setDose] = useState("");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const headingId = useId();
  const boxId = useId();

  /**
   * The layers as the tick list wants them, which is the one place the two
   * spellings of a layer's area meet.
   *
   * `layouts.layers_json` is the analyzer's own JSON and carries `area_um2`;
   * `layerPickRows` takes the view spelling. The chip page maps the same pair at
   * its own call site and this follows it rather than widening the module.
   */
  const measured = layers.map((entry) => ({
    layer: entry.layer,
    datatype: entry.datatype,
    areaUm2: entry.area_um2,
  }));
  // No dose holds any of these: the dialog builds one group, so nothing is
  // claimed elsewhere and every layer the layout draws is on the list.
  const rows = layerPickRows(measured, []);
  const picked = pickedLayers(rows, ticked);
  const shown = calculatorFigureKeys(layers, picked);
  const answer = estimateLayoutExposure({
    layers,
    chosen: picked,
    doseUcCm2: dose.trim() === "" ? null : Number(dose),
    beamCurrentNa,
  });

  const currentBox = fieldMarkup({
    base: `${boxId}-beamCurrentNa`,
    caption: t("betaSlotsFieldBeamCurrent"),
    width: "code",
    drawn: { hint: true },
  });
  const doseBox = fieldMarkup({
    base: `${boxId}-doseUcCm2`,
    caption: t("betaFlowFieldDoseUcCm2"),
    width: "digits",
    drawn: { hint: true },
  });

  // `element.open` and not `open` alone, which is `ExposureLayerPickDialog`'s
  // own guard: `showModal()` sets it synchronously, so the only run that reaches
  // the method is the one that opens the element.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="layer-pick-dialog slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={onClose}
    >
      {/* The element stays mounted while its contents do not: `showModal` is a
          method on it, and a ref to something React has not rendered is null. */}
      {open ? (
        <>
          <h2 className="tagline" id={headingId}>
            {`${subject} · ${t("betaLayoutsExposureTime")}`}
          </h2>
          <p className="step-sum">{t("betaLayoutsExposureCalcIntro")}</p>

          {/* THE BOXES AND THE ANSWER ARE IN THE LIST'S COLUMN, WHICH IS WHAT
              KEEPS THE PICTURE BESIDE THE MINUTES. They stood above
              `.layer-pick-body` for one driven round, and measured at 1440 that
              left the figure's column empty for the first 610px of a dialog
              capped at 80vh, so the designer scrolled to reach the 닫기 and the
              thing they opened this for was one scroll away from the thing it
              is about. In the column the dialog is as tall as its taller half
              and the sweep is one view: set the two boxes, read the minutes,
              tick, watch both answers move. */}
          <div className="layer-pick-body">
            <div className="layer-pick-choices">
              <div className={FIELD_PACK}>
                <label className={currentBox.className}>
                  <span>{t("betaSlotsFieldBeamCurrent")}</span>
                  {/* A select and not a number box, which is `SlotForm`'s own
                  answer for this input: the six settings are what the column
                  runs at, so a seventh is a value with nowhere to be typed.
                  That is also what keeps `current_missing` off this surface:
                  the arm is in the answer union because `number` cannot say
                  "positive and finite", and the control is what makes it
                  unreachable from here. */}
                  <select
                    name="beamCurrentNa"
                    value={beamCurrentNa}
                    onChange={(event) =>
                      setBeamCurrentNa(
                        Number(event.target.value) as BeamCurrentNa,
                      )
                    }
                    {...currentBox.control}
                  >
                    {BEAM_CURRENTS_NA.map((na) => (
                      <option key={na} value={na}>
                        {formatBeamCurrent(na)}
                      </option>
                    ))}
                  </select>
                  {/* Under the box that causes it, because the box is the thing a
                  designer would otherwise take for the current their booking
                  will run at. */}
                  <small id={currentBox.id.hint}>
                    {t("betaLayoutsExposureCalcSlotNote")}
                  </small>
                </label>

                <label className={doseBox.className}>
                  <span>{t("betaFlowFieldDoseUcCm2")}</span>
                  <input
                    name="doseUcCm2"
                    type="number"
                    min={1}
                    step="any"
                    value={dose}
                    onChange={(event) => setDose(event.target.value)}
                    {...doseBox.control}
                  />
                  <small id={doseBox.id.hint}>
                    {t("betaLayoutsExposureCalcOneDose")}
                  </small>
                </label>
              </div>

              {/* Between the boxes that are settled and the list that is
                  moving, which is where a reader's eye already is. */}
              <ExposureTimeAnswer answer={answer} />

              <ul className="layer-pick-list">
                {rows.map((row) => (
                  /* THE ROW THE OWNER OPENED THIS DEFECT ON. An uploaded layout
                     merged with the lab template offered 100/0 at 1.000 mm²
                     beside the real pattern layer's 0.100, so the biggest figure
                     on the list was the one the minutes never come from and the
                     estimate read as priced off the chip's own outline. The row
                     stays and the control goes:
                     `아예 선택을 할 수 없도록 하는거지. 대신에 회색으로
                     처리해서 보여주고 선택은 안되게 해.` ExposureLayerPickDialog's
                     own row holds why the attribute is `data-locked` and why the
                     box takes native `disabled`; this list has no busy state, so
                     a disabled box here can only be a locked one. */
                  <li
                    className="layer-pick-row"
                    data-locked={row.locked ? "true" : undefined}
                    key={row.key}
                  >
                    {/* The wrapping label names the box, and its text is the
                        layer key and the area the layout measured on it, so the
                        name contains the visible text and WCAG 2.5.3 holds by
                        construction. */}
                    <label>
                      <input
                        type="checkbox"
                        name={`exposureLayer${row.key}`}
                        checked={ticked.has(row.key)}
                        disabled={row.locked}
                        onChange={() => setTicked(toggled(ticked, row.key))}
                      />
                      <span className="body-strong">{row.key}</span>
                      <span className="step-sum">
                        {row.areaUm2 === null
                          ? t("betaFlowLayoutDeleted")
                          : squareMillimetres(row.areaUm2)}
                      </span>
                      {row.locked ? (
                        <span className="step-sum">
                          {t("betaFlowExposureLayerFieldBlock")}
                        </span>
                      ) : null}
                    </label>
                  </li>
                ))}
              </ul>
              {/* `betaFlowExposedLayersAll` and not the chip dialog's e-beam
                  sentence, which says the dose takes what no OTHER dose has
                  claimed. There is one dose here, so nothing ticked is every
                  pattern layer the layout draws, which is the photolitho card's
                  reading of the same empty list. */}
              <p className="step-sum">
                {picked.length === 0
                  ? t("betaFlowExposedLayersAll")
                  : countPhrase(picked.length, "betaFlowExposedLayers", lang)}
              </p>
              {/* The either/or `ExposureLayersField` already draws, and the state
                  it reconciles has changed with the layer roles. The count and
                  the answer used to disagree for a designer who ticked 1/0 and
                  99/0, who read `2 개 레이어` over a figure priced on one; both
                  are now two, because a ticked marker is written. What is left to
                  say is the marker's own rule, which the list cannot show: it is
                  in the time only while it is ticked. The nothing-ticked sentence
                  above covers the empty list already, so it is one sentence
                  either way rather than both. */}
              {picked.length === 0 ? null : (
                <p className="step-sum">{t("betaFlowExposedLayersNote")}</p>
              )}
            </div>
            <ExposureLayerFigure
              open={open}
              measured={layers}
              patternFileId={patternFileId}
              shown={shown}
            />
          </div>

          <div className="record-actions">
            <button
              type="button"
              className={actionClass({
                form: "labelled",
                prominence: "secondary",
                tone: "neutral",
              })}
              onClick={() => dialog.current?.close()}
            >
              {t("close")}
            </button>
          </div>
        </>
      ) : null}
    </dialog>
  );
}

/**
 * 5 nA, which is the middle of the six and the one the column is usually left
 * at, so the dialog opens with one blank box rather than two.
 *
 * It is a default and not a stored preference. Which current a designer wants is
 * half of what they open this to sweep, and remembering last time's would mean
 * the figure on screen depends on a session nobody can see.
 */
const DEFAULT_CURRENT_NA: BeamCurrentNa = 5;

/**
 * The sentence a refusal is, per arm.
 *
 * A TABLE AND NOT THREE BRANCHES, so a fourth arm added to
 * `LayoutExposureEstimate` is a type error here rather than a silently
 * unhandled kind that renders nothing. `BOOKING_BLOCK_KEYS` is the same shape
 * on the booking side for the same reason.
 */
const REFUSAL_KEYS: Readonly<
  Record<Exclude<LayoutExposureEstimate["kind"], "estimated">, DictKey>
> = {
  current_missing: "betaLayoutsExposureCalcNoCurrent",
  dose_missing: "betaLayoutsExposureCalcNoDose",
  no_exposed_layer: "betaLayoutsExposureCalcNoLayer",
};

/**
 * What the calculator answers, as the figure or as the reason there is none.
 *
 * ITS OWN COMPONENT BECAUSE IT IS WHAT THE PIN TEST READS.
 * `renderToStaticMarkup` runs no effect and presses no control, so the dialog
 * around this can only ever be rendered in the state a fresh mount picks. A
 * block fed an answer the test built is how the printed minutes get asserted
 * against `reserveExposure`'s own, which is the one claim no screenshot of this
 * page could make.
 *
 * `BookingPanel`'s ROW ORDER AND ITS KEYS, which is the other half of that: the
 * minutes, then the measured area, the layer count and the doses they came off.
 * A designer who reads 92 분 here and 92 분 on the booking verdict is reading one
 * figure, and the rows under it are what let them see it came off the file
 * rather than off something typed.
 *
 * `data-exposure-answer` CARRIES THE ARM, AND IT IS HERE BECAUSE THE REFUSAL WAS
 * NOT ADDRESSABLE. The estimate answers to `dl.slot-facts`; a refusal was a bare
 * `<p class="step-sum">` among the dialog's several, so a probe asking what the
 * calculator said picked the intro sentence and reported it as the answer.
 * Measured: driving a tick on layer 100/0 came back with
 * `빔 전류와 도즈를 정하고…` where the no-pattern sentence belongs, which reads as
 * the refusal being wrong rather than as the reading being. `data-chosen` on a
 * slot row is this surface's precedent, and the value is the kind rather than a
 * bare marker so what is read back is the state and not a sentence in one of two
 * languages.
 */
export function ExposureTimeAnswer({
  answer,
}: {
  readonly answer: LayoutExposureEstimate;
}) {
  const { t } = useLanguage();
  if (answer.kind !== "estimated") {
    return (
      <p className="step-sum" data-exposure-answer={answer.kind}>
        {t(REFUSAL_KEYS[answer.kind])}
      </p>
    );
  }
  const { reservation } = answer;
  return (
    <dl className="slot-facts" data-exposure-answer={answer.kind}>
      <dt>{t("betaBookEstimate")}</dt>
      <dd>
        {withUnit(String(reservation.calculatedMinutes), t("betaSlotsMinutes"))}{" "}
        {unbroken(
          `(${t("betaBookEstimatePecMax")} ${withUnit(String(reservation.reservedMinutes), t("betaSlotsMinutes"))})`,
        )}
      </dd>

      <dt>{t("betaBookAreaMeasured")}</dt>
      <dd>{squareMillimetres(reservation.patternAreaUm2)}</dd>

      <dt>{t("betaBookLayers")}</dt>
      <dd>{reservation.patternLayerCount}</dd>

      <dt>{t("betaBookDose")}</dt>
      <dd>{doseRun(reservation.dosesUcCm2)}</dd>
    </dl>
  );
}
