import { translate, type DictKey, type Lang } from "@/lib/i18n";
import type { EtchFitGroup } from "@/lib/beta/etch-fit";
import { etchFitChartOf, HIT_RADIUS, LABEL_LINE, PLOT_HEIGHT } from "@/lib/beta/etch-fit-chart";
import type { MeasuredEtchRecord } from "@/lib/beta/etch-records";
import { factRun } from "@/lib/beta/fact-run";
import EtchFitPicker from "./EtchFitPicker";
import EtchTimeForDepth from "./EtchTimeForDepth";

/**
 * A group's measured etches and the rate fitted through them, drawn. The owner:
 * 식각률 fitting한 그래프도 넣어주라. etch-fit-chart.ts places everything and this
 * prints it, on the server, with no chart library. Where nothing was fitted the
 * points stand on their axes with no line.
 *
 * The svg is the plot alone. The words around it hang outside its box, over the
 * padding `.etch-fit-plot` keeps for them, so they stay at type size while the
 * plot takes the column.
 *
 * TWO LAYERS OF CIRCLES. The first is the 24px a pointer can hit, the second is
 * the marks, over every hit area, so a mark answers for itself where a
 * neighbour's area reaches across it. The table under the graph holds the same
 * records for a reader with no pointer.
 *
 * An equipment editor gets the same svg inside EtchFitPicker, which lays its
 * buttons over the marks. Everybody else gets no press.
 */

const MARK_RADIUS = 5;

const percent = (share: number) => `${Math.round(share * 1e4) / 100}%`;
const pixel = (y: number) => Math.round(y * 10) / 10;

/** A legend key: the mark itself, at its own size. */
function Key({ inFit, caption }: { inFit: boolean; caption: string }) {
  return (
    <span>
      <svg className="etch-fit-key" viewBox="0 0 12 12" aria-hidden="true">
        <circle className={inFit ? "etch-fit-point" : "etch-fit-point etch-fit-left-out"} cx={6} cy={6} r={MARK_RADIUS} />
      </svg>
      {caption}
    </span>
  );
}

export default function EtchFitGraph({
  group,
  lineText,
  fitText,
  editable,
  lang,
}: {
  group: EtchFitGroup<MeasuredEtchRecord>;
  /** What the line is labelled by, a line of text each: the rate, then the delay where there is one. */
  lineText: readonly string[];
  /** The fit as the line above the graph states it. */
  fitText: string;
  /** Whether the reader may put a record in the fit or take it out. */
  editable: boolean;
  lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);
  const chart = etchFitChartOf(group, lineText);
  if (chart === null) return null;
  const { fitted } = chart;
  const marks = chart.points.map((point) => ({
    key: point.record.stepId,
    x: point.x,
    y: point.y,
    inFit: point.inFit,
    cx: percent(point.x),
    cy: pixel(point.y),
    className: point.inFit ? "etch-fit-point" : "etch-fit-point etch-fit-left-out",
    title: factRun([point.record.chipName, point.record.day ?? "", `${point.durationS} s`, `${point.depthNm} nm`]),
  }));

  const drawing = (
    <svg
      height={PLOT_HEIGHT}
      role="img"
      aria-label={factRun([
        t("betaEquipmentEtchGraph"),
        fitText,
        chart.leftOut === 0 ? "" : `${t("betaEquipmentEtchLeftOut")} ${chart.leftOut}`,
      ])}
    >
      {chart.xTicks.map((tick) => (
        <g key={tick.value}>
          <line className="etch-fit-grid" x1={percent(tick.at)} x2={percent(tick.at)} y1={0} y2={PLOT_HEIGHT} />
          <text className="etch-fit-tick" x={percent(tick.at)} y={PLOT_HEIGHT} dy={16} textAnchor="middle">
            {tick.value}
          </text>
        </g>
      ))}
      {chart.yTicks.map((tick) => (
        <g key={tick.value}>
          <line className="etch-fit-grid" x1="0%" x2="100%" y1={pixel(tick.at)} y2={pixel(tick.at)} />
          <text className="etch-fit-tick" x={0} y={pixel(tick.at)} dx={-8} dy={4} textAnchor="end">
            {tick.value}
          </text>
        </g>
      ))}
      <line className="etch-fit-axis" x1="0%" x2="0%" y1={0} y2={PLOT_HEIGHT} />
      <line className="etch-fit-axis" x1="0%" x2="100%" y1={PLOT_HEIGHT} y2={PLOT_HEIGHT} />
      <text className="etch-fit-tick" x={0} y={0} dx={-8} dy={-14}>
        {t("betaEquipmentEtchGraphDepth")}
      </text>
      <text className="etch-fit-tick" x="100%" y={PLOT_HEIGHT} dy={34} textAnchor="end">
        {t("betaEquipmentEtchGraphTime")}
      </text>
      {fitted === null ? null : (
        <line
          className="etch-fit-line"
          x1={percent(fitted.line.from.x)}
          y1={pixel(fitted.line.from.y)}
          x2={percent(fitted.line.to.x)}
          y2={pixel(fitted.line.to.y)}
        />
      )}
      {marks.map(({ key, cx, cy, title }) => (
        <circle key={key} className="etch-fit-hit" cx={cx} cy={cy} r={HIT_RADIUS}>
          <title>{title}</title>
        </circle>
      ))}
      {marks.map(({ key, cx, cy, className, title }) => (
        <circle key={key} className={className} cx={cx} cy={cy} r={MARK_RADIUS}>
          <title>{title}</title>
        </circle>
      ))}
      {fitted === null ? null : (
        <text className="etch-fit-label" y={pixel(fitted.label.y)} textAnchor={fitted.label.anchor}>
          {lineText.map((said, at) => (
            <tspan
              key={said}
              x={percent(fitted.label.x)}
              dx={fitted.label.dx}
              dy={at === 0 ? fitted.label.dy : LABEL_LINE}
            >
              {said}
            </tspan>
          ))}
        </text>
      )}
    </svg>
  );

  return (
    <div className="etch-fit-graph">
      {chart.leftOut === 0 ? null : (
        <p className="etch-fit-legend">
          {fitted === null ? null : <Key inFit caption={t("betaEquipmentEtchInFit")} />}
          <Key inFit={false} caption={t("betaEquipmentEtchLeftOut")} />
        </p>
      )}
      {editable ? (
        <EtchFitPicker
          points={marks
            .map(({ key, x, y, inFit, title }) => ({ stepId: key, x, y, inFit, caption: title }))
            .sort((left, right) => left.x - right.x || left.stepId - right.stepId)}
        >
          {drawing}
        </EtchFitPicker>
      ) : (
        <div className="etch-fit-plot">{drawing}</div>
      )}
      {group.rate === null ? null : (
        <EtchTimeForDepth
          rate={group.rate}
          fittedTimesS={chart.points.flatMap((point) => (point.inFit ? [point.durationS] : []))}
        />
      )}
    </div>
  );
}
