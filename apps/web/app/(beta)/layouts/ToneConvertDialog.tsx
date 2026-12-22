"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { ACCOUNT_ERROR_KEYS } from "@/lib/beta/errors";
import {
  convertibleLayers,
  figureLayerKeys,
  layerPickRows,
  pickedLayers,
  toggled,
} from "@/lib/beta/exposure-layer-pick";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { MAX_ISOLATION_GAP_UM } from "@/lib/beta/isolation-gap";
import { squareMillimetres } from "@/lib/beta/layout-extent";
import type { LayoutLayer } from "@/lib/beta/layout-analysis";
import type { LayoutId } from "@/lib/beta/layouts";
import ExposureLayerFigure from "../ExposureLayerFigure";
import MadeLayoutTitle, { useMadeLayout } from "./MadeLayoutTitle";

/**
 * The layout again for the other resist tone, asked of the layout itself.
 *
 * 레이아웃 타입 변환 기능은 내 레이아웃에 있는 카드에 변환 버튼을 옆에 추가해서
 * 하는 식이면 좋을듯. The old surface is a page with its own upload box, so a
 * lab member whose file was already on the site uploaded it a second time to
 * convert it. The gesture belongs beside the card because the card is where the
 * file already is.
 *
 * `ExposureTimeDialog`'S SHELL, AND THE PAIR IT ALREADY DRAWS IS THE WHOLE
 * REASON. That dialog is a per-layer tick list and one numeric box in the
 * `.layer-pick-body` two-column shape, which is exactly the two inputs a
 * conversion needs, and its figure redraws what the ticks select. So this is
 * that shell with the beam current and the dose replaced by one gap, and the
 * only structural difference is below.
 *
 * IT WRITES, SO IT HAS A CONFIRM AND IT RESEEDS. The calculator ends in 닫기
 * alone because nothing it does survives the press. This one posts, so it ends
 * in a 변환 the way the window and the layer pickers end in 확인, and the ticks
 * and the gap are seeded on every open rather than kept: an abandoned selection
 * is a selection somebody would otherwise press 변환 on without reading it.
 * `ExposureLayerPickDialog` seeds for the same reason and the calculator
 * deliberately does not.
 *
 * NOTHING IS DISABLED WHILE IT RUNS, 변환 included, and that is deliberate. A
 * `disabled` element cannot hold focus, so disabling the run of boxes a reader
 * is standing in would drop them to the document mid-conversion, which is the
 * reason `ExposureLayerPickDialog` gives for `aria-disabled`. There is nothing
 * to protect either: the post carries the selection it was given, and a tick
 * made while it is in flight belongs to the next press.
 *
 * THE GAP BOX OPENS ON 5 AND THAT IS A FIX RATHER THAN A COPY. The old page
 * hands the designer an empty box, and 이 랩은 SiN 300 nm 기준 gap을 5 µm 씁니다
 * lives only in docs/layout-design-rules.md, so the number was typed from memory
 * on every run. It is a generation rule in the design rules, which makes the
 * empty box the old page's defect rather than its contract, and the hint under
 * the box says where the 5 comes from so a designer on another film knows it is
 * theirs to change.
 *
 * THE LIST IS NOT EVERY LAYER THE LAYOUT DRAWS. The two the lab's template draws
 * are off it, which is #141's rule arriving at the one surface where it is about
 * a file and not a picture: layer 100 is 1 mm squares tiling the whole allotted
 * area, 225 mm² of it, and converting that makes a moat around 225 field blocks.
 * The exposure calculator keeps them on its list so a designer can untick one;
 * here nothing is ticked to start with, so there is nothing to untick and the
 * only thing their presence could do is be pressed.
 *
 * ONE REFUSAL AT A TIME AND IT IS THE ROUTE'S OWN. Two of the three arms this
 * can come back with are not retryable from inside the dialog, and
 * lib/beta/errors.ts holds which sentence each gets. What this file decides is
 * only where it lands, which is under the 변환 it refused.
 */
export default function ToneConvertDialog({
  open,
  subject,
  layoutId,
  layers,
  patternFileId,
  onClose,
}: {
  readonly open: boolean;
  /** Which layout is being converted, said in the heading, because a shelf holds many. */
  readonly subject: string;
  readonly layoutId: number;
  /** Every layer the layout draws, as its analysis measured them. `layouts.layers_json` holds these whatever became of the pictures. */
  readonly layers: readonly LayoutLayer[];
  /** The layout's per-layer polygon document, or null, which leaves the figure on its rectangles. */
  readonly patternFileId: number | null;
  readonly onClose: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  /**
   * The gap as typed, parsed at the edge, which is `ExposureTimeDialog`'s own
   * rule for its dose box and for its reason: a half-typed `0.` is a number
   * nobody means yet and `Number("0.")` is 0, so a box holding the parse would
   * snap under the designer's hands.
   */
  const [gap, setGap] = useState(DEFAULT_GAP_UM);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const job = useMadeLayout(dialog);
  const headingId = useId();
  const boxId = useId();

  /**
   * Seeded on the way in, which is where this differs from the calculator.
   *
   * A dialog that writes has an abandoned session to discard. Without this a
   * designer who opened the dialog, ticked two layers, shut it to read the card
   * and opened it again would meet their old ticks beside a 변환 that posts.
   * The title line is forgotten on the close itself, in the `onClose` below.
   */
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setTicked(new Set());
      setGap(DEFAULT_GAP_UM);
      setFailure(null);
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);

  /**
   * The layers the dialog offers, which is what the layout draws less the lab
   * template's two. `layerPickRows` is handed the filtered list rather than
   * filtering inside it, because that module's own list is a dose's and a dose
   * must keep seeing the markers.
   */
  const offered = convertibleLayers(layers);
  const measured = offered.map((entry) => ({
    layer: entry.layer,
    datatype: entry.datatype,
    areaUm2: entry.area_um2,
  }));
  const rows = layerPickRows(measured, []);
  const picked = pickedLayers(rows, ticked);
  /**
   * The figure shows what is about to be converted, so nothing ticked reveals
   * nothing.
   *
   * NOT `figureLayerKeys`' OWN READING OF AN EMPTY LIST, and that is the one
   * place this dialog has to disagree with the exposure one. There an empty list
   * is the absent state and means every pattern layer, which is the rule
   * exposure-layer-pick.ts exists to keep. Here an empty list is a
   * conversion that cannot run at all, and a figure lighting up every layer over
   * a refused 변환 would be the picture contradicting the control.
   */
  const shown = picked.length === 0 ? new Set<string>() : figureLayerKeys(layers, picked);
  const gapUm = gap.trim() === "" ? null : Number(gap);
  /**
   * THE CEILING IS NOT IN `ready`, WHICH IS THE ONE THING TO GET RIGHT HERE.
   *
   * `ready` governs `aria-disabled`, so a gap above the cap folded into it would
   * make 변환 a control that does nothing when pressed and says nothing about
   * why. A designer who typed 21 would read silence. The press is allowed
   * instead and `convert` refuses it in front of the post, which is where the
   * sentence comes from.
   *
   * The floor stays in `ready` and is deliberately left as unit 204 wrote it: a
   * half-typed box is not a refusal, it is a box somebody is still in.
   */
  const ready = picked.length > 0 && gapUm !== null && Number.isFinite(gapUm) && gapUm > 0;

  const gapBox = fieldMarkup({
    base: `${boxId}-isolationGapUm`,
    caption: t("betaLayoutsConvertGap"),
    width: "digits",
    drawn: { hint: true },
  });

  async function convert() {
    if (!ready || busy) return;
    setFailure(null);

    // THE SAME REFUSAL THE ROUTE WOULD GIVE, SAID BEFORE THE WAIT RATHER THAN
    // AFTER IT. The route's schema is what actually holds the bound, because a
    // request need not come from this dialog; what this arm buys is that a
    // designer who typed 21 reads the range instead of sitting through a round
    // trip to be told. `conversion_refused` and not a code of its own: the
    // sentence behind it names the whole range, so a gap over the cap and a gap
    // too small for some layer's geometry are one thing to read and one thing to
    // do about it.
    if (gapUm !== null && gapUm > MAX_ISOLATION_GAP_UM) {
      setFailure({ key: ACCOUNT_ERROR_KEYS.conversion_refused });
      return;
    }

    setBusy(true);

    const result = await postBeta<{ layoutId: number; name: string }>("/api/beta/layouts/convert", {
      layoutId,
      layers: picked,
      isolationGapUm: gapUm,
    });

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    // The dialog stays open while the queue converts and analyses, with the new
    // name beside its title, because the shelf gains a card whose name differs
    // from the original's by a suffix and the title line is what says which of
    // the two is new. It closes itself once that card is ready.
    job.made({ id: result.data.layoutId as LayoutId, name: result.data.name });
    router.refresh();
  }

  return (
    <dialog
      ref={dialog}
      className="layer-pick-dialog slot-pick-dialog"
      aria-labelledby={headingId}
      onClose={() => {
        job.forget();
        onClose();
      }}
    >
      {/* The element stays mounted while its contents do not: `showModal` is a
          method on it, and a ref to something React has not rendered is null. */}
      {open ? (
        <>
          <MadeLayoutTitle
            headingId={headingId}
            title={`${subject} · ${t("betaLayoutsConvert")}`}
            phase={job.phase}
            running="betaLayoutsConverting"
          />
          <p className="step-sum">{t("betaLayoutsConvertIntro")}</p>
          <p className="step-sum">{t("betaLayoutsConvertWhyMoat")}</p>

          <div className="layer-pick-body">
            <div className="layer-pick-choices">
              <div className={FIELD_PACK}>
                <label className={gapBox.className}>
                  <span>{t("betaLayoutsConvertGap")}</span>
                  <input
                    name="isolationGapUm"
                    type="number"
                    min={0}
                    // The owner's ceiling on the box as well as on the wire, so
                    // the spinner stops where the route does and a reader who
                    // holds the arrow down never reaches a value it refuses.
                    // It is not the guard: nothing stops a designer typing past
                    // it, which is what `convert` answers for.
                    max={MAX_ISOLATION_GAP_UM}
                    step="any"
                    value={gap}
                    onChange={(event) => setGap(event.target.value)}
                    {...gapBox.control}
                  />
                  <small id={gapBox.id.hint}>{t("betaLayoutsConvertGapHint")}</small>
                </label>
              </div>

              {rows.length === 0 ? (
                <p className="step-sum">{t("betaLayoutsConvertNoLayer")}</p>
              ) : (
                <>
                  <p className="step-sum">{t("betaLayoutsConvertPickLayer")}</p>
                  <ul className="layer-pick-list">
                    {rows.map((row) => (
                      <li className="layer-pick-row" key={row.key}>
                        {/* The wrapping label names the box and its text is the
                            layer key and the area, so the accessible name
                            contains the visible text and WCAG 2.5.3 holds by
                            construction. `ExposureTimeDialog` draws the same
                            row. */}
                        <label>
                          <input
                            type="checkbox"
                            name={`convertLayer${row.key}`}
                            checked={ticked.has(row.key)}
                            onChange={() => setTicked(toggled(ticked, row.key))}
                          />
                          <span className="body-strong">{row.key}</span>
                          <span className="step-sum">
                            {row.areaUm2 === null ? "" : squareMillimetres(row.areaUm2)}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <p className="step-sum">{t("betaLayoutsConvertTemplateNote")}</p>
                </>
              )}
            </div>
            <ExposureLayerFigure
              open={open}
              measured={layers}
              patternFileId={patternFileId}
              shown={shown}
              // The figure's default blank sentence is a dose's, and it reads
              // `이 도즈가 가져가는 레이어가 모두 정렬 마커와 필드 블록입니다`
              // over a dialog that has no dose and no markers on its list.
              // Measured on the driven instance before this prop existed.
              blankNote="betaLayoutsConvertFigureBlank"
            />
          </div>

          <div className="record-actions">
            {/* ITS OWN WORD AND NOT THE TOOL'S, which is `DeleteLayoutButton`'s
                rule. It used to keep this button apart from the glyph that opened
                the dialog, which carried `<레이아웃> · 레지스트 타입 변환`; that
                glyph is a row of the record's ⁝ menu now, and a confirm named
                for the tool would still be a second control answering to what
                the heading and the menu already say.

                `aria-disabled` AND NEVER `disabled`, which is
                `ExposureLayerPickDialog`'s own rule and binds harder here. A
                `disabled` element cannot hold focus, and this control is
                unavailable until a box is ticked, so a reader who tabbed to it
                first would be dropped to the document the moment they ticked
                one. The press is refused in the handler instead. */}
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-disabled={!ready || busy || undefined}
              aria-label={`${subject} · ${t(busy ? "betaLayoutsConverting" : "confirm")}`}
              onClick={convert}
            >
              {t(busy ? "betaLayoutsConverting" : "confirm")}
            </button>
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              aria-label={`${subject} · ${t("close")}`}
              onClick={() => dialog.current?.close()}
            >
              {t("close")}
            </button>
          </div>
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      ) : null}
    </dialog>
  );
}

/**
 * 5 µm, which is the lab's own number for SiN 300 nm and is written down in
 * docs/layout-design-rules.md twice, as a generation rule and again on the
 * prompt checklist.
 *
 * A STRING BECAUSE THE BOX HOLDS A STRING. Seeding `5` as a number would mean
 * the box's value and its state are two types and one of them converts on every
 * keystroke.
 *
 * It is a prefill and not a default on the wire. The route has none and refuses
 * a missing gap, so a conversion can never run at a number nobody looked at.
 */
const DEFAULT_GAP_UM = "5";
