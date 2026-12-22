import type { GlyphName } from "@/lib/beta/step-glyph";
import "./step-glyph.css";

/**
 * The eleven drawings, keyed on the name `lib/beta/step-glyph.ts` gives each
 * step type. No display label or dictionary string reaches this file, so
 * renaming a step type cannot move a line of art.
 *
 * TRANSCRIBED FROM `new_site_sources/pictogram-motion-approved.html`, variant C
 * of each section, which is what the owner picked. That file is the source, so
 * a change to a drawing belongs there first. Three things are deliberately not
 * transcribed:
 *
 * - The `aria-label` and `role="img"` each sample carried. There, eleven
 *   unlabelled motion samples needed naming. Here the drawing sits inside a
 *   link whose accessible name is already the step's name and sentence.
 * - The particle offsets, which were inline `style`. They are motion parameters
 *   rather than drawing, so they live with the keyframes that read them.
 * - 기타's typeface. The sample page loads IBM Plex Mono, which this site does
 *   not serve.
 *
 * Every `clipPath` id names its glyph, because an SVG id is document-global and
 * the index renders all eleven into one document. `step-glyph-art.test.ts`
 * fails if a fourth clip arrives with a name already taken. 공정 장비 draws one
 * glyph several times over, where a repeated id names an identical clip and any
 * of them gives the same drawing.
 */
const GLYPH_ART = {
  /** `.cutv` and `.cuth` are the cut lines, `.ticks` the alignment marks they leave. */
  "wafer-cut": (
    <>
      <path className="cut cutv" d="M18 2 L18 62 M46 2 L46 62" strokeWidth="2" strokeDasharray="130" strokeDashoffset="130" />
      <path className="cut cuth" d="M2 18 L62 18 M2 46 L62 46" strokeWidth="2" strokeDasharray="130" strokeDashoffset="130" />
      <rect x="18" y="18" width="28" height="28" rx="1" />
      <g className="ticks">
        <path d="M18 6 L18 12 M46 6 L46 12 M18 52 L18 58 M46 52 L46 58" />
        <path d="M6 18 L12 18 M6 46 L12 46 M52 18 L58 18 M52 46 L58 46" />
      </g>
    </>
  ),
  /** `.wave` is the bath level, `.gloss` the shine that crosses the chip once it is clean. */
  beaker: (
    <>
      <clipPath id="step-glyph-beaker-chip">
        <rect x="25" y="33" width="14" height="14" rx="1" />
      </clipPath>
      <path d="M16 10 L16 48 Q16 54 22 54 L42 54 Q48 54 48 48 L48 10" />
      <rect x="25" y="33" width="14" height="14" rx="1" strokeWidth="2" />
      <g clipPath="url(#step-glyph-beaker-chip)">
        <path className="gloss" d="M16 56 L48 24 M10 50 L42 18" strokeWidth="2" strokeLinecap="butt" />
      </g>
      <path className="wave" d="M16 24 Q24 19 32 24 T48 24" />
    </>
  ),
  /**
   * `.drop` is the resist, `.hatch` the turning chuck. Seventeen strokes at a
   * pitch of ten spanning x −109 to 55, which is what a travel of 90 through a
   * 54-wide window needs. A shorter strip runs dry mid-sweep, and a travel that
   * is not a whole number of pitches jumps at the loop boundary.
   */
  spinner: (
    <>
      <clipPath id="step-glyph-spinner-chuck">
        <rect x="5" y="39" width="54" height="7" />
      </clipPath>
      <path className="drop" d="M10 30 C18 25 24 24 32 24 C40 24 46 25 54 30" strokeWidth="2" />
      <rect x="10" y="30" width="44" height="9" strokeWidth="2" />
      <rect x="5" y="39" width="54" height="7" />
      <g clipPath="url(#step-glyph-spinner-chuck)">
        <path
          className="hatch"
          d="M-109 46 L-105 39 M-99 46 L-95 39 M-89 46 L-85 39 M-79 46 L-75 39 M-69 46 L-65 39 M-59 46 L-55 39 M-49 46 L-45 39 M-39 46 L-35 39 M-29 46 L-25 39 M-19 46 L-15 39 M-9 46 L-5 39 M1 46 L5 39 M11 46 L15 39 M21 46 L25 39 M31 46 L35 39 M41 46 L45 39 M51 46 L55 39"
          strokeWidth="2"
        />
      </g>
      <path d="M32 46 L32 57" />
    </>
  ),
  /** `.beam` sweeps, `.whole` becomes `.parts` through `.e1` and `.e2`, `.bath` develops. */
  "beam-column": (
    <>
      <path className="beam" d="M24 4 L32 24 L40 4" />
      <path className="bath" d="M2 29 Q12 25 22 29 T42 29 T62 29" strokeWidth="2" />
      <g className="work">
        <rect x="8" y="40" width="48" height="12" />
        <rect className="whole" x="8" y="30" width="48" height="10" strokeWidth="2" />
        <g className="parts">
          <rect x="8" y="30" width="12" height="10" strokeWidth="2" />
          <rect x="30" y="30" width="8" height="10" strokeWidth="2" />
          <rect x="48" y="30" width="8" height="10" strokeWidth="2" />
        </g>
        <g className="exp e1">
          <rect x="20" y="30" width="10" height="10" strokeWidth="1.5" />
          <path d="M21 39 L25 31 M25 39 L29 31" strokeWidth="1.5" />
        </g>
        <g className="exp e2">
          <rect x="38" y="30" width="10" height="10" strokeWidth="1.5" />
          <path d="M39 39 L43 31 M43 39 L47 31" strokeWidth="1.5" />
        </g>
      </g>
    </>
  ),
  /** `.floors` sink, `.walls` follow them down, `.res` is the resist being consumed. */
  trench: (
    <>
      <path d="M8 34 L8 54 L56 54 L56 34" />
      <path d="M8 34 L18 34 M28 34 L38 34 M48 34 L56 34" />
      <g className="floors">
        <path d="M18 46 L28 46 M38 46 L48 46" />
      </g>
      <path className="walls" d="M18 34 L18 46 M28 34 L28 46 M38 34 L38 46 M48 34 L48 46" strokeDasharray="12" strokeDashoffset="0" />
      <rect className="res" x="8" y="22" width="10" height="12" strokeWidth="2" />
      <rect className="res" x="28" y="22" width="10" height="12" strokeWidth="2" />
      <rect className="res" x="48" y="22" width="8" height="12" strokeWidth="2" />
    </>
  ),
  /**
   * `.g1` to `.g4` are precursor particles, `.film` the layer they build. Its
   * top edge is what grows, so the rect is flipped through a group whose
   * determinant is 1 and `y` and `height` animate inside it. A `scaleY` would
   * have stretched the stroke with the shape.
   */
  "film-stack": (
    <>
      <rect x="6" y="8" width="52" height="48" rx="3" />
      <rect x="16" y="40" width="32" height="9" strokeWidth="2" />
      <g transform="translate(0,73) scale(1,-1)">
        <rect className="film" x="16" y="33" width="32" height="7" strokeWidth="2" />
      </g>
      <circle className="g1" cx="22" cy="20" r="1.6" fill="currentColor" stroke="none" />
      <circle className="g2" cx="34" cy="16" r="1.6" fill="currentColor" stroke="none" />
      <circle className="g3" cx="44" cy="22" r="1.6" fill="currentColor" stroke="none" />
      <circle className="g4" cx="29" cy="26" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  /** Like beam-column, except `.src` flashes once and `.e1` and `.e2` open together. */
  "mask-light": (
    <>
      <circle className="src" cx="32" cy="9" r="5" />
      <path className="rays" d="M26 15 L22 20 M32 17 L32 24 M38 15 L42 20" />
      <path className="bath" d="M2 30 Q12 26 22 30 T42 30 T62 30" strokeWidth="2" />
      <g className="work">
        <rect x="8" y="41" width="48" height="12" />
        <rect className="whole" x="8" y="32" width="48" height="9" strokeWidth="2" />
        <g className="parts">
          <rect x="8" y="32" width="10" height="9" strokeWidth="2" />
          <rect x="28" y="32" width="10" height="9" strokeWidth="2" />
          <rect x="48" y="32" width="8" height="9" strokeWidth="2" />
        </g>
        <g className="exp e1">
          <rect x="18" y="32" width="10" height="9" strokeWidth="1.5" />
          <path d="M19 40 L23 33 M23 40 L27 33" strokeWidth="1.5" />
        </g>
        <g className="exp e2">
          <rect x="38" y="32" width="10" height="9" strokeWidth="1.5" />
          <path d="M39 40 L43 33 M43 40 L47 33" strokeWidth="1.5" />
        </g>
      </g>
    </>
  ),
  /** `.m1` to `.m3` are vapour, `.film` the layer growing down off the hung chip. */
  "crucible-plume": (
    <>
      <rect x="14" y="8" width="36" height="9" strokeWidth="2" />
      <rect className="film" x="14" y="17" width="36" height="6" strokeWidth="2" />
      <path d="M22 50 L28 38 L36 38 L42 50 Z" />
      <circle className="m1" cx="26" cy="34" r="1.6" fill="currentColor" stroke="none" />
      <circle className="m2" cx="38" cy="34" r="1.6" fill="currentColor" stroke="none" />
      <circle className="m3" cx="32" cy="30" r="1.6" fill="currentColor" stroke="none" />
    </>
  ),
  /**
   * `.hatch` is the turning pad, `.layer` what it takes down, `.headgrp` the
   * chuck following. Seven strokes at a pitch of eleven span x −14 to 57
   * through a 60-wide window, and the travel is exactly one pitch.
   */
  "polish-pad": (
    <>
      <clipPath id="step-glyph-polish-pad-pad">
        <rect x="2" y="39" width="60" height="9" rx="2" />
      </clipPath>
      <g className="headgrp">
        <rect x="7" y="17" width="50" height="7" />
        <rect x="10" y="24" width="44" height="11" strokeWidth="2" />
      </g>
      <rect className="layer" x="10" y="35" width="44" height="4" strokeWidth="2" />
      <rect x="2" y="39" width="60" height="9" rx="2" />
      <g clipPath="url(#step-glyph-polish-pad-pad)">
        <path className="hatch" d="M-14 48 L-9 39 M-3 48 L2 39 M8 48 L13 39 M19 48 L24 39 M30 48 L35 39 M41 48 L46 39 M52 48 L57 39" strokeWidth="2" />
      </g>
    </>
  ),
  /** `.kerf` cuts, then `.pl` and `.pr` part. At rest the die is already in three. */
  blade: (
    <>
      <path className="kerf" d="M18 4 L18 60 M46 4 L46 60" strokeWidth="2" strokeDasharray="112" strokeDashoffset="112" />
      <g className="pl">
        <rect x="2" y="8" width="12" height="48" rx="2" />
        <path d="M11 10 L11 19 M11 45 L11 54" strokeWidth="1.5" />
      </g>
      <rect x="18" y="8" width="28" height="48" rx="2" />
      <path d="M21 10 L21 19 M43 10 L43 19 M21 45 L21 54 M43 45 L43 54" strokeWidth="1.5" />
      <g className="pr">
        <rect x="50" y="8" width="12" height="48" rx="2" />
        <path d="M53 10 L53 19 M53 45 L53 54" strokeWidth="1.5" />
      </g>
    </>
  ),
  /**
   * The one glyph that does not move, settled by the owner. 기타 is the step the
   * other ten do not name, and a drawing of it would have to be a drawing of
   * something.
   */
  "etc-letters": (
    <>
      <text className="letters" x="32" y="40" textAnchor="middle" fill="currentColor" stroke="none">
        ETC
      </text>
    </>
  ),
} as const satisfies Readonly<Record<GlyphName, React.ReactElement>>;

/**
 * One drawing, at the size its container gives it.
 *
 * `data-glyph` here is what every rule in step-glyph.css scopes on, so one
 * glyph's `.film` or `.hatch` cannot pick up another's animation. The card
 * carries the same attribute for a different reason, which StepTypeCard.tsx
 * gives.
 */
export default function StepGlyph({ glyph }: { glyph: GlyphName }) {
  return (
    <svg
      aria-hidden="true"
      className="step-glyph"
      data-glyph={glyph}
      fill="none"
      focusable="false"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="3"
      viewBox="0 0 64 64"
    >
      {GLYPH_ART[glyph]}
    </svg>
  );
}
