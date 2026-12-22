"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { FigureOverlay } from "@/components/LayoutGridPreview";
import { useLanguage } from "@/components/LanguageContext";
import { Pin } from "@/components/ZoomedSvg";
import { actionClass } from "@/lib/beta/action-weight";
import {
  MARK_LAYER,
  MARK_LETTERS,
  MAX_ARM_UM,
  MAX_CENTRE_UM,
  MIN_ARM_UM,
  MIN_CROSS_WIDTH_UM,
  freshMarksDraft,
  markTemplate,
  marksExtent,
  marksVerdict,
  placedMarks,
  polygonsPath,
  typedSpanUm,
  type MarkLetter,
  type MarkShape,
  type MarksDraft,
  type MarksVerdict,
} from "@/lib/beta/align-marks";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { calculatorFigureKeys, previewLayerKey, sameLayer } from "@/lib/beta/exposure-layer-pick";
import type { LayoutLayer } from "@/lib/beta/layout-analysis";
import type { LayoutId } from "@/lib/beta/layouts";
import type { DictKey } from "@/lib/i18n";
import ExposureLayerFigure from "../ExposureLayerFigure";
import { NumberBox } from "../loadings/DialogBox";
import MadeLayoutTitle, { useMadeLayout } from "./MadeLayoutTitle";

/** What a press the route would refuse says, per verdict, with the figures off align-marks.ts. */
function refusalOf(verdict: Exclude<MarksVerdict, { kind: "ready" }>, t: (key: DictKey) => string): string {
  switch (verdict.kind) {
    case "too_few":
      return t("betaLayoutsMarksTooFew");
    case "half_row":
      return t("betaLayoutsMarksHalfRow").replace("{letter}", verdict.letter);
    case "far":
      return t("betaLayoutsMarksFar").replace("{max}", String(MAX_CENTRE_UM));
    case "arm":
      return t("betaLayoutsMarksArmRange").replace("{min}", String(MIN_ARM_UM)).replace("{max}", String(MAX_ARM_UM));
    case "cross_width":
      return t("betaLayoutsMarksWidthRange")
        .replace("{min}", String(MIN_CROSS_WIDTH_UM))
        .replace("{max}", String(verdict.underUm));
  }
}

/**
 * The marks over the figure: each placed row's cross and brackets in ink, and
 * its letter at its corner at screen size.
 *
 * ONE PATH PER MARK, THE TEMPLATE MOVED, which is what the analyzer is sent
 * spelled the other way: align-marks.ts makes the template once and places it,
 * so the preview cannot draw a mark the file will not hold.
 *
 * THE OUTLINE KEEPS A 5 µm LINE ON SCREEN AT REST. A 3 mm mark in a 20 mm frame
 * is about sixty pixels, so its arms are a tenth of a pixel and its brackets
 * under half a one; the 1px stroke design-system.css gives `.align-mark-new` is
 * what makes them visible before anybody zooms, and it does not grow with the
 * zoom.
 *
 * A ROW WITH NO SOUND SHAPE IS ITS LETTER ALONE, so a designer who is still
 * typing the size sees where the mark will stand without the preview computing
 * a bracket count for a figure nobody means yet.
 */
function marksOverlay(centres: PlacedCentres, shape: MarkShape | null): FigureOverlay | null {
  if (centres.length === 0) return null;
  return {
    region: marksExtent({ centres: centres.map((placed) => placed.centre), crossSizeUm: shape?.crossSizeUm ?? 0 }),
    drawing: shape === null ? null : <MarkDrawing centres={centres} {...shape} />,
    // In the mark's upper-left corner, inside its square: the frame holds every
    // square whole, so a letter inside one is never cut by the figure's edge,
    // which a letter outside was for a mark at the frame's edge. The halo
    // design-system.css gives it keeps it legible over the brackets.
    pins: centres.map(({ letter, centre }) => {
      const half = (shape?.crossSizeUm ?? 0) / 2;
      return (
        <Pin key={letter} x={centre.xUm - half} y={-(centre.yUm + half)} screen>
          <text className="align-mark-letter" x={3} y={14}>
            {letter}
          </text>
        </Pin>
      );
    }),
  };
}

type PlacedCentres = ReturnType<typeof placedMarks>["centres"];

/**
 * The template path once per shape, keyed on its three figures: the template is
 * 677 polygons at the lab's size and every keystroke in the dialog re-renders it.
 */
function MarkDrawing({
  centres,
  crossSizeUm,
  crossWidthUm,
  brackets,
}: { readonly centres: PlacedCentres } & MarkShape) {
  const path = useMemo(
    () => polygonsPath(markTemplate({ crossSizeUm, crossWidthUm, brackets })),
    [crossSizeUm, crossWidthUm, brackets],
  );
  return (
    <g className="align-mark-new">
      {centres.map(({ letter, centre }) => (
        <path key={letter} d={path} transform={`translate(${centre.xUm} ${-centre.yUm})`} />
      ))}
    </g>
  );
}

/**
 * 정렬 마크 추가: where the marks go, how big, and a figure of where they land
 * on the layout, then a new layout with them drawn in.
 *
 * `ToneConvertDialog`'S SHELL, which is the other dialog on this shelf that makes
 * a layout: seeded on the way in, `aria-disabled` and never `disabled` on 확인,
 * and the new layout's name beside the title until it is ready, when the dialog
 * closes itself. That file says why each.
 *
 * THE BOXES ARE THE JOB'S MARKER BOXES, `P x(µm)` and the rest in
 * `.loading-dialog-fields`, so a designer who has set a Job's markers reads the
 * same boxes here. Every row starts empty: an empty row is a mark not drawn, and
 * two filled rows are the least that aligns anything. The cross's box is the
 * Job's 길이(µm) too, the arm, with JobMaker's sentence under it saying the
 * cross that makes, so 1500 means a 3000 µm cross on both screens.
 *
 * 확인 IS PRESSABLE WHATEVER THE BOXES HOLD, and a press the route would refuse
 * says why in one sentence instead of posting. A control that does nothing when
 * pressed and says nothing is the thing `ToneConvertDialog`'s gap ceiling was
 * written to avoid, and here every rule is one the designer can break by typing.
 *
 * THE OLD MARKS ARE SHOWN GREY, OR NOT AT ALL WHEN THEY ARE GOING. The figure is
 * the layout that will be written, so shapes 기존 99번 도형 지우기 removes are
 * not in it, and shapes it keeps are told from the new marks by colour alone.
 */
export default function AlignMarksDialog({
  open,
  subject,
  layoutId,
  layers,
  patternFileId,
  onClose,
}: {
  readonly open: boolean;
  /** Which layout gains the marks, said in the heading, because a shelf holds many. */
  readonly subject: string;
  readonly layoutId: number;
  /** Every layer the layout draws, as its analysis measured them. */
  readonly layers: readonly LayoutLayer[];
  /** The layout's per-layer polygon document, or null, which leaves the figure on its rectangles. */
  readonly patternFileId: number | null;
  readonly onClose: () => void;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<MarksDraft>(freshMarksDraft);
  const [refused, setRefused] = useState<Exclude<MarksVerdict, { kind: "ready" }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const job = useMadeLayout(dialog);
  const headingId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      setDraft(freshMarksDraft());
      setRefused(null);
      setFailure(null);
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);

  const hasOldMarks = layers.some((entry) => sameLayer(entry, MARK_LAYER));
  const clearing = hasOldMarks && draft.clearExisting;
  const markKey = previewLayerKey(MARK_LAYER);
  const shown = new Set([...calculatorFigureKeys(layers, [])].filter((key) => !(clearing && key === markKey)));

  const placed = placedMarks(draft);
  const overlay = marksOverlay(placed.centres, placed.shape);
  const span = typedSpanUm(draft);

  function type(change: Partial<MarksDraft>): void {
    setDraft((before) => ({ ...before, ...change }));
    setRefused(null);
  }

  function typeRow(letter: MarkLetter, change: Partial<MarksDraft["rows"][MarkLetter]>): void {
    setDraft((before) => ({
      ...before,
      rows: { ...before.rows, [letter]: { ...before.rows[letter], ...change } },
    }));
    setRefused(null);
  }

  async function add(): Promise<void> {
    if (busy) return;
    setFailure(null);
    const verdict = marksVerdict(draft);
    if (verdict.kind !== "ready") {
      setRefused(verdict);
      return;
    }

    setBusy(true);
    const result = await postBeta<{ layoutId: number; name: string }>("/api/beta/layouts/marks", {
      layoutId,
      // Nothing to clear on a layout without the layer, and saying so keeps the
      // stored request a true account of what was asked.
      marks: { ...verdict.marks, clearExisting: clearing },
    });
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    job.made({ id: result.data.layoutId as LayoutId, name: result.data.name });
    router.refresh();
  }

  return (
    <dialog
      ref={dialog}
      className="layer-pick-dialog slot-pick-dialog align-mark-dialog"
      aria-labelledby={headingId}
      onClose={() => {
        job.forget();
        onClose();
      }}
    >
      {open ? (
        <>
          <MadeLayoutTitle
            headingId={headingId}
            title={`${subject} · ${t("betaLayoutsMarks")}`}
            phase={job.phase}
            running="betaLayoutsMarksAdding"
          />
          {/* The marks the layout already draws, in design-system.css's grey
              under the new ones in ink. The selector is written here because it
              names the marker layer, and align-marks.ts is where that layer is
              defined. */}
          <style>{`.align-mark-dialog g.gds-layer[data-layer="${markKey}"] path { fill: var(--align-mark-old); stroke: var(--align-mark-old); }`}</style>

          <div className="layer-pick-body">
            <div className="layer-pick-choices">
              <div className="loading-dialog-fields">
                {MARK_LETTERS.map((letter) => (
                  <MarkRow
                    key={letter}
                    letter={letter}
                    row={draft.rows[letter]}
                    onType={(change) => typeRow(letter, change)}
                  />
                ))}
              </div>
              <div className="loading-dialog-fields">
                <NumberBox
                  caption={t("betaLoadingMarkerArm")}
                  width="digits"
                  value={draft.armUm}
                  onType={(raw) => type({ armUm: raw })}
                />
                <NumberBox
                  caption={t("betaLayoutsMarksCrossWidth")}
                  width="digits"
                  value={draft.crossWidthUm}
                  onType={(raw) => type({ crossWidthUm: raw })}
                />
              </div>
              {span === null ? null : (
                <p className="step-sum">{t("betaLoadingMarkerSpan").replace(/\{span\}/g, String(span))}</p>
              )}
              <label className="loading-pick">
                <input
                  type="checkbox"
                  name="brackets"
                  checked={draft.brackets}
                  onChange={() => type({ brackets: !draft.brackets })}
                />
                <span className="body-strong">{t("betaLayoutsMarksBrackets")}</span>
              </label>
              {hasOldMarks ? (
                <label className="loading-pick">
                  <input
                    type="checkbox"
                    name="clearExisting"
                    checked={draft.clearExisting}
                    onChange={() => type({ clearExisting: !draft.clearExisting })}
                  />
                  <span className="body-strong">{t("betaLayoutsMarksClearExisting")}</span>
                </label>
              ) : null}
            </div>
            <ExposureLayerFigure
              open={open}
              measured={layers}
              patternFileId={patternFileId}
              shown={shown}
              blankNote={null}
              overlay={overlay}
            />
          </div>

          <div className="record-actions">
            <button
              type="button"
              className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
              aria-disabled={busy || undefined}
              aria-label={`${subject} · ${t(busy ? "betaLayoutsMarksAdding" : "confirm")}`}
              onClick={add}
            >
              {t(busy ? "betaLayoutsMarksAdding" : "confirm")}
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
          {refused === null ? null : <p className="notice notice-error">{refusalOf(refused, t)}</p>}
          {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
        </>
      ) : null}
    </dialog>
  );
}

/** One mark's two boxes, captioned the way a Job's marker boxes are. */
function MarkRow({
  letter,
  row,
  onType,
}: {
  readonly letter: MarkLetter;
  readonly row: MarksDraft["rows"][MarkLetter];
  readonly onType: (change: Partial<MarksDraft["rows"][MarkLetter]>) => void;
}) {
  return (
    <>
      <NumberBox caption={`${letter} x(µm)`} width="digits" value={row.x} onType={(raw) => onType({ x: raw })} />
      <NumberBox caption={`${letter} y(µm)`} width="digits" value={row.y} onType={(raw) => onType({ y: raw })} />
    </>
  );
}
