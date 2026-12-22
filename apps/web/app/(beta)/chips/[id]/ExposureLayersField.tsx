"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import { layerKey, layerOfKey, type LayerId } from "@/lib/beta/exposure-layer-pick";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { squareMillimetres } from "@/lib/beta/layout-extent";
import RenameButton from "../../RenameButton";
import ExposureLayerPickDialog from "./ExposureLayerPickDialog";

/**
 * Which of the layout's layers a PHOTOLITHO step writes.
 *
 * ONE DOSE, SELECTED OUTSIDE, AND THIS CARD ONLY SAYS WHICH LAYERS IT WRITES.
 * 포토리소그래피의 경우 단일 dose만 선택되므로 여러 레이어를 선택할 수 있도록
 * 하되 1개 도즈만이 단일 스텝에 적용되도록 함. A mask aligner delivers one flood
 * of light through one mask, so the step's own 노광량 is the dose and a pattern
 * that needs a different one needs a step of its own.
 *
 * IT WAS BOTH LITHOGRAPHIES' CARD AND IS NOW PHOTOLITHO'S ALONE. An e-beam step
 * names several doses and the layers each one writes, which is ExposuresField
 * beside this file: 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각
 * 도즈마다 레이어 지정해주는 식으로. What the two share is the dialog behind the
 * pen, and they share it rather than each drawing its own tick list.
 *
 * THE LAYERS ARE A LINE AND A PEN AND NO LONGER A RUN OF SELECTS, which is the
 * change the e-beam card made first and this card has now taken: 도즈를
 * 추가하는 거랑 레이어를 추가하는 것이 같은 페이지에 있어서 보기 불편하거든? A
 * run of selects with an add button and a remove button each was most of the
 * pane for the one layer somebody was changing, on a form that also holds the
 * dose, the resist, the developer and the PEB. So the card says which layers
 * the step writes, in one line, and the choosing happens in
 * ExposureLayerPickDialog.
 *
 * `ExposureLayerRows` WENT WITH THE SELECTS AND SO DID ITS NOTICES. The rows
 * were shared with the e-beam card and the e-beam card stopped drawing them one
 * unit before this one; `namePrefix` and `labelPrefix` were
 * parameters only that sharing needed, and `exposureLayersIncomplete` said that
 * a row named no layer, which a tick list cannot do. The dialog offers the
 * layout's own layers as ticks, so a half-named layer is unreachable rather than
 * refused.
 *
 * An exposure's layers already exist, measured, in the GDS the chip names, which
 * is what separates this card from the spin stages card and the metal stack. A
 * coat's stages are invented by the designer; these are read off the file. So
 * the card prints every layer's measured area in one line, and the one who wrote
 * the file recognises the field-block layer by its 225 mm² rather than by
 * remembering that it is layer 100.
 *
 * AN EMPTY LIST IS A MEANING AND THE CARD SAYS IT TWICE. Nothing chosen means
 * every layer the slot counts as pattern, at the step's own dose, which is what
 * every exposure written before this card existed means. The card says it on its
 * own line and the dialog says it under the ticks, rather than leaving the
 * designer to infer it from nothing, because the alternative reading of an empty
 * list is "nothing will be exposed" and that is the opposite of what happens.
 */

export interface ExposureLayer {
  readonly layer?: number;
  readonly datatype?: number;
}

/**
 * One layer the chip's layout measures, as the tick list offers it and as the
 * figure beside those ticks draws it.
 *
 * THE BOUNDING BOX IS HERE AND THE PAGE ONCE ARGUED IT SHOULD NOT BE, so the
 * reason it travels now is worth stating. It was left off because the box
 * answers whether a pattern fits a slot's square, which is the booking gate's
 * question and is answered there; a figure on this screen had nothing to do
 * with it. Unit 131 gave it something to do: the dialog behind the e-beam
 * card's pen draws each layer's extent, so a designer ticking a box sees which
 * part of their own layout that dose writes. lib/beta/exposure-layer-pick.ts's
 * `layerExtentSvg` is its one consumer and says why the extent is what the
 * figure has to work from.
 *
 * It is still the measurement and never a judgement. Nothing on the client
 * compares it against anything.
 */
export interface MeasuredLayerView {
  readonly layer: number;
  readonly datatype: number;
  readonly areaUm2: number;
  readonly bbox: {
    readonly xmin: number;
    readonly ymin: number;
    readonly xmax: number;
    readonly ymax: number;
  };
}

/** A stored value read as exposure layers. It arrives from a row whose schema bounds nothing, so the shape is checked here rather than trusted. */
export function exposureLayersOf(value: unknown): readonly ExposureLayer[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    const picked = (entry ?? {}) as { layer?: unknown; datatype?: unknown };
    return {
      layer: typeof picked.layer === "number" ? picked.layer : undefined,
      datatype: typeof picked.datatype === "number" ? picked.datatype : undefined,
    };
  });
}

/** The key one layer answers to, which has to carry both halves of its identity. */
function keyOf(entry: { readonly layer: number; readonly datatype: number }): string {
  return `${entry.layer}/${entry.datatype}`;
}

/** The key of a row that may name neither half yet, or null for one that cannot be identified at all. */
function rowKeyOf(entry: ExposureLayer): string | null {
  return entry.layer === undefined || entry.datatype === undefined
    ? null
    : keyOf({ layer: entry.layer, datatype: entry.datatype });
}

/**
 * Every layer the file draws, with what the analyzer measured on it, in one line
 * a designer reads across.
 *
 * It is how the field-block layer is recognised by its 225 mm² rather than by
 * remembering that it is layer 100, and how the align-marker layer is
 * recognised by being far larger than any pattern. `측정 면적` is the booking
 * panel's own word for the same quantity, reused rather than reworded, because
 * a designer reading `7.400 mm²` in the verdict should be able to see which of
 * these it is the sum of.
 *
 * THE PHOTOLITHO CARD'S ALONE. The e-beam card drew it too until the owner
 * struck it there (`노광 도즈 아래에 측정 면적 보여주던데, 이 문구 삭제해 주고`)
 * for the 예상 노광 시간 box beside that step's beam current.
 */
export function MeasuredLayersLine({ measured }: { measured: readonly MeasuredLayerView[] }) {
  const { t } = useLanguage();
  if (measured.length === 0) return <p className="step-sum">{t("betaFlowExposedLayersNoLayout")}</p>;
  return (
    <p className="step-sum">
      {t("betaBookAreaMeasured")}
      {FACT_SEPARATOR}
      {/* A layer and the area it covers are one fact, so the space between them
          is not a break opportunity: `1/0` ending a line and `1.480 mm²`
          beginning the next is a layer with no area beside an area with no
          layer. The `·` between facts is the one place this run may break.

          `factRun` IS WHAT MAKES BOTH HALVES OF THAT TRUE, and this sentence
          promised them over a plain `.join(" · ")`, which left a break in
          front of every mark. The pair was held together by a RAW U+00A0
          typed into the template literal. That is the spelling
          fact-run.ts' own `NBSP` is a `String.fromCharCode` call to
          avoid. No reader of this file could tell that byte from a
          space, so the sentence above and the character it describes
          could have disagreed for as long as they liked. */}
      {factRun(measured.map((option) => `${keyOf(option)} ${squareMillimetres(option.areaUm2)}`))}
    </p>
  );
}

/**
 * A stored run of layers as identities, with an entry naming only half of one
 * dropped.
 *
 * Nothing on either card can write such an entry and the stored schemas drop it
 * on the way off the row, so this is the shape of the type rather than a state
 * with a remedy. It is dropped rather than carried because a chip with no key in
 * it is a chip saying nothing, and `rowKeyOf` is already the one place that
 * decides what a half-named layer is.
 *
 * HERE RATHER THAN ON EITHER CARD, because both cards hand the same dialog the
 * same shape and it was ExposuresField's own helper while that card was the only
 * one that opened the dialog.
 */
export function layerIdsOf(layers: readonly ExposureLayer[]): readonly LayerId[] {
  return layers.flatMap((entry) => {
    const key = rowKeyOf(entry);
    return key === null ? [] : [layerOfKey(key)];
  });
}

export default function ExposureLayersField({
  layers,
  measured,
  patternFileId,
  editable,
  busy,
  onChange,
}: {
  layers: readonly ExposureLayer[];
  /** Every layer the chip's layout draws, as its analysis measured them. Empty for a chip naming no layout. */
  measured: readonly MeasuredLayerView[];
  /** The layout's per-layer polygon document, as a file id, which the dialog's figure fetches when it opens. Null leaves it on the rectangles. */
  patternFileId: number | null;
  editable: boolean;
  busy: boolean;
  onChange: (layers: readonly ExposureLayer[]) => void;
}) {
  const { t, lang } = useLanguage();
  const writable = editable && !busy;
  const [picking, setPicking] = useState(false);
  const named = layerIdsOf(layers);

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaFlowExposedLayersHeading")}</span>
        <span className="step-sum">
          {countPhrase(layers.length, "betaFlowExposedLayers", lang)}
        </span>
      </div>

      <MeasuredLayersLine measured={measured} />

      {/* The e-beam card's own line, minus the dose: one label, the keys this
          step writes, and the pen that opens the list. The group head's classes
          rather than new ones, because it is the same line doing the same job on
          a card that holds one of them. */}
      <div className="exposure-group-head">
        <span className="exposure-group-layers">
          <span className="step-sum">{`${t("betaFlowExposureLayersLabel")}:`}</span>
          {/* 패턴 레이어 전부 and never 없음. An empty list is every pattern
              layer the layout draws, which the sentence under this card spells
              out, and a label with nothing after it reads as a step exposing
              nothing. */}
          {named.length === 0 ? (
            <span className="step-sum">{t("betaFlowExposedLayersEvery")}</span>
          ) : (
            named.map((entry) => (
              <span className="layer-chip" key={layerKey(entry)}>
                {layerKey(entry)}
              </span>
            ))
          )}
        </span>
        <RenameButton
          subject={t("betaFlowExposedLayersHeading")}
          action="betaFlowExposureLayersEdit"
          opensDialog
          disabled={!writable}
          onPress={() => setPicking(true)}
        />
      </div>

      <p className="step-sum">
        {t(layers.length === 0 ? "betaFlowExposedLayersAll" : "betaFlowExposedLayersNote")}
      </p>
      {/* Said in both states, because the one dose is the fact a designer needs
          whether they have chosen layers or not. Its own line rather than a
          third sentence on each of the two above, which would be the same
          sentence written twice. */}
      <p className="step-sum">{t("betaFlowExposedLayersOneDose")}</p>

      {/* THE SUBJECT IS THE CARD AND NOT A DOSE, which is the one prop that
          reads differently here. The e-beam names the dose being edited,
          because a step holds up to eight and the heading has to say which;
          this step has one run of layers, so the card's own heading is what the
          dialog is about.

          `onConfirm` GOES STRAIGHT TO `onChange`, which is the pane's
          `setExposedLayers`, and that already reads an empty list as the key's
          absence. So the autosave boundary needed nothing: a 확인 with nothing
          ticked is the same edit as deleting the last row was. */}
      <ExposureLayerPickDialog
        open={picking}
        subject={t("betaFlowExposedLayersHeading")}
        measured={measured}
        patternFileId={patternFileId}
        chosen={named}
        intro="betaFlowExposedLayersPickIntro"
        noneChosenNote="betaFlowExposedLayersAll"
        busy={busy}
        onConfirm={onChange}
        onClose={() => setPicking(false)}
      />
    </div>
  );
}
