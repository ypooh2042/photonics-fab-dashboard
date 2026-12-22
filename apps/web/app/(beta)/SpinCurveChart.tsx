import { translate, type DictKey, type Lang } from "@/lib/i18n";
import type { SpinCurve } from "@/lib/beta/step-registry";

/**
 * A resist's measured rpm-to-thickness points, drawn.
 *
 * A caller renders this only for a resist that has a curve. There is no empty
 * state here on purpose: axes with nothing between them tell a reader less than
 * a sentence saying the curve was never measured, so that sentence is the
 * caller's job and this component always draws something.
 *
 * The prop is SpinCurve, which is a two-or-more tuple, so the spreads into
 * Math.min and Math.max below have no empty case to answer for.
 *
 * Inline SVG with no charting library. The whole drawing is two scales and a
 * polyline over at most 32 points, and recharts is client-only while this
 * renders inside a server component.
 */

const WIDTH = 320;
const HEIGHT = 176;
const PAD_LEFT = 46;
const PAD_RIGHT = 10;
/** Room above the plot for the y-axis caption, which sits on its own line so it cannot collide with the top tick. */
const PAD_TOP = 26;
const PAD_BOTTOM = 30;

const PLOT_WIDTH = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = HEIGHT - PAD_TOP - PAD_BOTTOM;

/** A curve with one thickness at every rpm has no vertical range to scale against, so it is drawn down the middle. */
function scale(value: number, min: number, max: number, from: number, span: number): number {
  return max === min ? from + span / 2 : from + ((value - min) / (max - min)) * span;
}

/** Six characters at most, so a tick cannot run off the left edge of the plot. */
function tick(value: number): string {
  const rounded = Math.round(value);
  if (rounded === value && Math.abs(value) < 1_000_000) return String(rounded);
  return value.toPrecision(3);
}

export default function SpinCurveChart({ points, lang }: { points: SpinCurve; lang: Lang }) {
  const t = (key: DictKey) => translate(key, lang);
  const rpms = points.map((point) => point.rpm);
  const thicknesses = points.map((point) => point.thicknessNm);
  const rpmMin = Math.min(...rpms);
  const rpmMax = Math.max(...rpms);
  const thickMin = Math.min(...thicknesses);
  const thickMax = Math.max(...thicknesses);

  const placed = points.map((point) => ({
    ...point,
    x: scale(point.rpm, rpmMin, rpmMax, PAD_LEFT, PLOT_WIDTH),
    // Inverted, because thicker belongs higher up and SVG counts y downwards.
    y: PAD_TOP + PLOT_HEIGHT - scale(point.thicknessNm, thickMin, thickMax, 0, PLOT_HEIGHT),
  }));

  return (
    <svg
      className="spin-curve"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`${t("betaCatalogSpinCurveHeading")}, ${tick(rpmMin)}-${tick(rpmMax)} ${t("betaCatalogColRpm")}`}
    >
      <polyline
        className="spin-curve-axis"
        points={`${PAD_LEFT},${PAD_TOP} ${PAD_LEFT},${PAD_TOP + PLOT_HEIGHT} ${PAD_LEFT + PLOT_WIDTH},${PAD_TOP + PLOT_HEIGHT}`}
      />
      <polyline className="spin-curve-line" points={placed.map((point) => `${point.x},${point.y}`).join(" ")} />
      {placed.map((point) => (
        <circle key={point.rpm} className="spin-curve-point" cx={point.x} cy={point.y} r={3} />
      ))}

      <text className="spin-curve-tick" x={0} y={12} textAnchor="start">
        {t("betaCatalogColThickness")} ({t("betaCatalogUnitNm")})
      </text>
      <text className="spin-curve-tick" x={PAD_LEFT - 6} y={PAD_TOP + 4} textAnchor="end">
        {tick(thickMax)}
      </text>
      <text className="spin-curve-tick" x={PAD_LEFT - 6} y={PAD_TOP + PLOT_HEIGHT} textAnchor="end">
        {tick(thickMin)}
      </text>
      <text className="spin-curve-tick" x={PAD_LEFT} y={HEIGHT - 14} textAnchor="start">
        {tick(rpmMin)}
      </text>
      <text className="spin-curve-tick" x={WIDTH - PAD_RIGHT} y={HEIGHT - 14} textAnchor="end">
        {tick(rpmMax)}
      </text>
      <text className="spin-curve-tick" x={WIDTH - PAD_RIGHT} y={HEIGHT - 2} textAnchor="end">
        {t("betaCatalogColRpm")}
      </text>
    </svg>
  );
}
