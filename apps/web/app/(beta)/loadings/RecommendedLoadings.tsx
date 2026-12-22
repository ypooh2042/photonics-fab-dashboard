"use client";

import { useLanguage } from "@/components/LanguageContext";
import { windowsOf, type CassetteWindow } from "@/lib/beta/cassette";
import { factRun } from "@/lib/beta/fact-run";
import { canvasFrame, chipFill, chipRect, jobAccent, placementRect } from "@/lib/beta/loading-canvas";
import { figureOf, layerRun, markerRun, mmText } from "@/lib/beta/loading-view";
import type { NamedLoading, RecommendationResult } from "@/lib/beta/recommended-jobs";
import {
  ARRANGED_CAUTIONS,
  LEFT_OUT_REASONS,
  type RecommendedJob,
} from "@/lib/beta/recommended-loading";

/**
 * What 생성 would make: each Batch's windows drawn with their chips and patterns,
 * its Jobs in words, and the steps that are in none of them.
 *
 * The colours are the builder's own, by the same position in the same lists, so
 * the Batch opens looking like the one that was agreed to.
 */
export default function RecommendedLoadings({
  recommendation,
}: {
  readonly recommendation: RecommendationResult["recommendation"];
}) {
  const { t } = useLanguage();
  const { loadings, leftOut, cautions } = recommendation;

  return (
    <>
      {loadings.map((loading) => (
        <RecommendedBatch key={loading.name} loading={loading} />
      ))}
      {cautions.map((one) => (
        <p className="notice notice-warn" key={`${one.stepId}-${one.reason}`}>
          <strong>{one.chipName}</strong> {t(ARRANGED_CAUTIONS[one.reason])}
        </p>
      ))}
      {leftOut.length === 0 ? null : (
        <div className="notice">
          <p className="caption-strong">{t("betaRecommendLeftOut")}</p>
          <ul className="recommend-list">
            {leftOut.map((one) => (
              <li key={`${one.stepId}-${one.reason}`}>
                <strong>{one.chipName}</strong> {t(LEFT_OUT_REASONS[one.reason])}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function RecommendedBatch({ loading }: { readonly loading: NamedLoading }) {
  const { t } = useLanguage();
  const used = windowsOf(loading.cassetteType).filter((win) =>
    loading.chips.some((chip) => chip.window.letter === win.letter),
  );
  const nameOf = new Map(loading.chips.map((chip) => [chip.stepId, chip.name]));

  return (
    <section className="recommend-batch">
      <h3 className="caption-strong">{factRun([loading.name, loading.cassetteType])}</h3>
      <div className="recommend-windows">
        {used.map((win) => (
          <RecommendedWindow key={win.letter} loading={loading} win={win} />
        ))}
      </div>
      <ol className="recommend-list">
        {loading.jobs.map((job, index) => (
          <li className="recommend-line" key={index}>
            <span
              className="loading-swatch"
              aria-hidden="true"
              style={{ backgroundColor: jobAccent(index) }}
            />
            <span>
              {`Job${index + 1}: `}
              <span className="meta">
                {factRun([
                  `Window ${job.window.letter}`,
                  `${figureOf(job.currentNa)}nA`,
                  `${figureOf(job.doseUcCm2)}µC/cm²`,
                  `scan step ${job.scanStep}`,
                ])}
              </span>
            </span>
            <span className="step-sum recommend-line-sub">
              {writesOf(job)
                .map(
                  ({ stepId, layers }) =>
                    `${nameOf.get(stepId)} (${layers === null ? t("betaLoadingLayersAll") : layerRun(layers)})`,
                )
                .join(", ")}
            </span>
            {job.markers === null ? null : (
              <span className="step-sum recommend-line-sub">
                {factRun([t("betaLoadingMarkers"), markerRun(job.markers) ?? ""])}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Each drawing a Job writes, once however many copies of it there are. */
function writesOf(job: RecommendedJob): readonly Pick<RecommendedJob["placements"][number], "stepId" | "layers">[] {
  return [
    ...new Map(
      job.placements.map((one) => [`${one.stepId}|${one.layers === null ? "" : layerRun(one.layers)}`, one]),
    ).values(),
  ];
}

/** Clear space around the window's outline, in the drawing's millimetres. */
const MARGIN_MM = 0.5;

function RecommendedWindow({
  loading,
  win,
}: {
  readonly loading: NamedLoading;
  readonly win: CassetteWindow;
}) {
  const { t } = useLanguage();
  const frame = canvasFrame(win);
  const chips = loading.chips.flatMap((chip, index) =>
    chip.window.letter === win.letter ? [{ ...chip, fill: chipFill(index) }] : [],
  );
  const title = factRun([`Window ${win.letter}`, `${mmText(win.heightUm)}mm`]);

  return (
    <figure className="recommend-window">
      <figcaption className="meta">{title}</figcaption>
      <svg
        role="img"
        aria-label={`${title}: ${chips.map((chip) => chip.name).join(", ")}`}
        viewBox={`${frame.leftMm - MARGIN_MM} ${frame.topMm - MARGIN_MM} ${frame.widthMm + MARGIN_MM * 2} ${frame.heightMm + MARGIN_MM * 2}`}
      >
        {chips.map((chip) => (
          <rect key={chip.stepId} {...chipRect(win, chip)} fill={chip.fill} />
        ))}
        {loading.jobs.flatMap((job, index) =>
          job.window.letter === win.letter
            ? job.placements.map((placement, at) => (
                <rect
                  key={`${index}-${at}`}
                  {...placementRect(placement, placement)}
                  fill={jobAccent(index)}
                  fillOpacity={0.35}
                  stroke={jobAccent(index)}
                  strokeWidth={0.08}
                />
              ))
            : [],
        )}
        <rect
          x={frame.leftMm}
          y={frame.topMm}
          width={frame.widthMm}
          height={frame.heightMm}
          fill="none"
          stroke="currentColor"
          strokeWidth={0.2}
        />
      </svg>
      {/* Under the drawing and not in it: a chip's name is longer than the chip
          is wide at this size. Left to right, as they lie. */}
      <ul className="recommend-list">
        {chips.map((chip) => (
          <li className="recommend-line" key={chip.stepId}>
            <span className="loading-swatch" aria-hidden="true" style={{ backgroundColor: chip.fill }} />
            <span className="step-sum">
              {factRun([
                chip.name,
                t("betaLoadingChipWidthFact").replace("{mm}", mmText(chip.widthUm)),
                t("betaLoadingChipCentreFact").replace("{mm}", mmText(chip.centerXUm)),
              ])}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
