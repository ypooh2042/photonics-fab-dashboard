"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  TransformWrapper,
  TransformComponent,
  useTransformContext,
  useTransformEffect,
} from "react-zoom-pan-pinch";
import type { GridBounds } from "@/lib/geometry";
import { cursorReading, type CursorReading } from "@/lib/cursor-readout";
import { heldView, sameViewBox, type ViewBox } from "@/lib/drawing-camera";
import { deepestScale, scaleBar } from "@/lib/preview-zoom";
import { useLanguage } from "@/components/LanguageContext";
import WheelZoom from "@/components/WheelZoom";
import ZoomedSvg, { Pin, PinnedOutline } from "@/components/ZoomedSvg";
import { FRAME_PAD_RATIO } from "@/lib/beta/exposure-layer-pick";
import type { PatternRegion } from "@/lib/beta/loading-pattern-list";
import { chunkPatternPaths } from "@/lib/beta/pattern-chunks";

export type { GridBounds };

const FIELD_SIZE_UM = 1000;

function computeGridBounds(bbox: { xmin: number; ymin: number; xmax: number; ymax: number }): GridBounds {
  return {
    leftUm: Math.floor(bbox.xmin / FIELD_SIZE_UM) * FIELD_SIZE_UM,
    bottomUm: Math.floor(bbox.ymin / FIELD_SIZE_UM) * FIELD_SIZE_UM,
    rightUm: Math.ceil(bbox.xmax / FIELD_SIZE_UM) * FIELD_SIZE_UM,
    topUm: Math.ceil(bbox.ymax / FIELD_SIZE_UM) * FIELD_SIZE_UM,
  };
}

export { computeGridBounds };

/**
 * Reads the live zoom scale from react-zoom-pan-pinch's context (must render
 * inside TransformWrapper), so a zoom re-renders this leaf and nothing else.
 * The lengths and their labels are lib/preview-zoom.ts's, which the JobMaker's
 * pattern preview reads too.
 */
function ScaleBar({ restUmPerPx }: { restUmPerPx: number }) {
  const bar = scaleBar(restUmPerPx, useZoomScale());
  if (bar === null) return null;

  return (
    <div className="absolute bottom-2 left-2 z-10 flex flex-col items-start gap-0.5 pointer-events-none select-none">
      <div style={{ width: bar.px, height: 4 }} className="relative">
        <div className="absolute inset-x-0 top-1/2 h-px bg-black/70 dark:bg-white/80" />
        <div className="absolute left-0 top-0 bottom-0 w-px bg-black/70 dark:bg-white/80" />
        <div className="absolute right-0 top-0 bottom-0 w-px bg-black/70 dark:bg-white/80" />
      </div>
      <span
        data-testid="scale-bar-label"
        className="text-[10px] font-medium text-black/80 dark:text-white/80 bg-white/80 dark:bg-neutral-900/80 rounded px-1"
      >
        {bar.label}
      </span>
    </div>
  );
}

/** The live zoom scale, for a leaf that renders under `TransformWrapper`. */
function useZoomScale(): number {
  const [scale, setScale] = useState(1);
  useTransformEffect(({ state }) => {
    setScale(state.scale);
  });
  return scale;
}

type Segment = { x1: number; y1: number; x2: number; y2: number };
type Area = { x: number; y: number; width: number; height: number };

/**
 * The field grid and the outline of the area a submission covers, drawn at the
 * width they have at rest whatever the zoom.
 *
 * THEIR STROKES DIVIDE BY THE ZOOM, and the dashes with them. They were drawn
 * in the layout's own units, so they grew with it: measured on the old submit
 * page at 50x, the old ceiling, the area's dashed outline stood as a red block
 * 84px thick over the corner it marks. Divided, it is the rest width at every
 * scale measured from 1 to 40,000x. From 10,000x it draws solid rather than
 * dashed, with about two million dashes on its perimeter there against 207,000
 * at 1,000x; Skia's cap of a million dashes a path is the inferred reason. A
 * leaf, so a zoom re-renders these lines and never the document beside them.
 */
function FieldMarks({ lines, area, unit }: { lines: Segment[]; area: Area | null; unit: number }) {
  const zoom = useZoomScale();
  return (
    <>
      <g stroke="currentColor" strokeOpacity={0.15} className="text-black dark:text-white">
        {lines.map((l, i) => (
          <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={unit / 4000 / zoom} />
        ))}
      </g>
      {area && (
        <rect
          x={area.x}
          y={area.y}
          width={area.width}
          height={area.height}
          fill="none"
          stroke="#dc2626"
          strokeWidth={unit / 400 / zoom}
          strokeDasharray={`${unit / 100 / zoom} ${unit / 200 / zoom}`}
        />
      )}
    </>
  );
}

/**
 * The fixed on-screen size of the viewport container, which zoom and pan never
 * change because only the content inside it transforms. Null until measured.
 */
function useBoxSize(box: React.RefObject<HTMLDivElement | null>): { width: number; height: number } | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [box]);

  return size;
}

/**
 * The view a figure rests on: the document's own frame, or, for an outline or
 * an overlay reaching past it, the smallest box holding both with the
 * analyzer's own 2% around what was added, so none of its edges lies on the
 * figure's border. An outline and an overlay together are held as one box.
 *
 * AN OUTLINE INSIDE THE FRAME LEAVES IT EXACTLY AS IT WAS, so typing a corner
 * inside the layout never moves the drawing under the reader, and the same holds
 * for a mark typed inside it.
 */
function framing(frame: ViewBox, outlined: ViewBox | null): ViewBox {
  const inside =
    outlined === null ||
    (outlined.x >= frame.x &&
      outlined.y >= frame.y &&
      outlined.x + outlined.width <= frame.x + frame.width &&
      outlined.y + outlined.height <= frame.y + frame.height);
  if (inside) return frame;
  const pad =
    FRAME_PAD_RATIO *
    Math.max(
      Math.max(frame.x + frame.width, outlined.x + outlined.width) - Math.min(frame.x, outlined.x),
      Math.max(frame.y + frame.height, outlined.y + outlined.height) - Math.min(frame.y, outlined.y),
    );
  const left = Math.min(frame.x, outlined.x - pad);
  const top = Math.min(frame.y, outlined.y - pad);
  const right = Math.max(frame.x + frame.width, outlined.x + outlined.width + pad);
  const bottom = Math.max(frame.y + frame.height, outlined.y + outlined.height + pad);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * A ZOOMED READER KEEPS THEIR PLACE WHEN AN OUTLINE REFRAMES THE FIGURE. The
 * library's state is in box pixels against the rest view, so the same state
 * over a grown frame shows a smaller, shifted drawing, and typing one corner past
 * the layout would throw the reader off the part they had zoomed to. So the view
 * moves to keep every point of the drawing on its pixel.
 *
 * NOT AT REST OR ZOOMED OUT, where the grown frame is the point: a reader who
 * has not zoomed in sees the whole outline. Nor when the document itself
 * changes, a different layout or the patterns arriving over their rectangles,
 * which keeps the library's state as it always has.
 */
function HoldPlace({ frame, rest }: { readonly frame: ViewBox; readonly rest: ViewBox }) {
  const instance = useTransformContext();
  const last = useRef({ frame, rest });
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { frame, rest };
    if (!sameViewBox(before.frame, frame) || sameViewBox(before.rest, rest)) return;
    const { scale, positionX, positionY } = instance.state;
    const wrapper = instance.wrapperComponent;
    if (wrapper === null || scale <= AT_REST_SCALE) return;
    const { width, height } = wrapper.getBoundingClientRect();
    const held = heldView({ scale, x: positionX, y: positionY }, { width, height }, before.rest, rest);
    instance.setState(held.scale, held.x, held.y);
  });
  return null;
}

/**
 * Hands `onCursor` the layout point under the pointer, or null once it leaves
 * the figure.
 *
 * POINTER EVENTS, so a pen and a finger dragging the figure read too. They are
 * heard on the whole box, the 처음 위치로 button included, and mapped against the
 * library's wrapper, which is the box the drawing is fitted to.
 *
 * READ AGAIN ON EVERY ZOOM AND PAN, because a wheel notch moves the drawing
 * under a pointer that has not moved, and the line has to follow the drawing.
 */
function CursorTracker({
  area,
  rest,
  onCursor,
}: {
  readonly area: React.RefObject<HTMLDivElement | null>;
  readonly rest: ViewBox;
  readonly onCursor: (reading: CursorReading | null) => void;
}) {
  const instance = useTransformContext();
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const read = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    read.current = () => {
      const wrapper = instance.wrapperComponent;
      const at = pointer.current;
      if (wrapper === null || at === null) return onCursor(null);
      const box = wrapper.getBoundingClientRect();
      const screen = { x: at.x - box.left, y: at.y - box.top };
      if (screen.x < 0 || screen.y < 0 || screen.x > box.width || screen.y > box.height) return onCursor(null);
      const { scale, positionX, positionY } = instance.state;
      onCursor(cursorReading({ scale, x: positionX, y: positionY }, box, rest, screen));
    };
  });
  useEffect(() => {
    const element = area.current;
    if (element === null) return;
    const move = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
      read.current();
    };
    const leave = () => {
      pointer.current = null;
      read.current();
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerdown", move);
    element.addEventListener("pointerleave", leave);
    return () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerdown", move);
      element.removeEventListener("pointerleave", leave);
    };
  }, [area]);
  const follow = useCallback(() => read.current(), []);
  useTransformEffect(follow);
  return null;
}

/** A hair over 1, because an animated 처음 위치로 can land a rounding error above it. */
const AT_REST_SCALE = 1 + 1e-6;

/** A region of the layout outlined over the figure, in layout micrometres. */
export interface RegionOutline {
  readonly region: PatternRegion;
  /** Drawn in the refusal's ink, for a region that cuts what it has to hold. */
  readonly cuts: boolean;
}

/**
 * Shapes laid over the layout in its own coordinates, which is how 정렬 마크
 * 추가 shows where its marks land before they are written. The frame grows to
 * hold `region` as it does for an outline, so a mark placed off the pattern is
 * on screen at rest.
 */
export interface FigureOverlay {
  /** What the drawing covers, in layout micrometres. */
  readonly region: PatternRegion;
  /** Drawn under the zoom with the layout, in the drawing's own units, where `svg_y = -y`. */
  readonly drawing: React.ReactNode;
  /** Read at screen size, each a `Pin` from components/ZoomedSvg.tsx. */
  readonly pins?: React.ReactNode;
}

/** A region of the layout as a box of the drawing, whose y is flipped. */
function regionBox(region: PatternRegion): ViewBox {
  return {
    x: region.xminUm,
    y: -region.ymaxUm,
    width: region.xmaxUm - region.xminUm,
    height: region.ymaxUm - region.yminUm,
  };
}

/** The smallest box holding both, either of which may be absent. */
function unionBox(a: ViewBox | null, b: ViewBox | null): ViewBox | null {
  if (a === null || b === null) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

interface Props {
  svg: string;
  visibleLayerKeys: Set<string>;
  gridBounds: GridBounds | null;
  /** Set false to hide the e-beam field-grid explanation/overlay for previews that aren't GDS patterns (e.g. chip-layout mock placement). Defaults to true. */
  showFieldGrid?: boolean;
  /** Dashed over the drawing at one screen size, the frame growing to hold it. */
  outline?: RegionOutline | null;
  /** Shapes over the drawing, the frame growing to hold them too. */
  overlay?: FigureOverlay | null;
  /**
   * Told where the pointer is in layout µm, and null when it leaves. Called on
   * every move, so a caller holding the reading in state re-renders on every
   * move; keep that state in a leaf.
   */
  onCursor?: (reading: CursorReading | null) => void;
}

export default function LayoutGridPreview({
  svg,
  visibleLayerKeys,
  gridBounds,
  showFieldGrid = true,
  outline = null,
  overlay = null,
  onCursor,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { t } = useLanguage();
  const box = useBoxSize(containerRef);
  // The html wrapper object is built here, once per document, because React
  // compares that object and not the string inside it: built in the markup, it
  // is new every render and the whole document is parsed into the DOM again.
  // The box measurement above re-renders this component once on mount.
  const parsed = useMemo(() => {
    const m = svg.match(/^<svg[^>]*viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"[^>]*>([\s\S]*)<\/svg>$/);
    if (!m) return null;
    return {
      minX: parseFloat(m[1]),
      minY: parseFloat(m[2]),
      width: parseFloat(m[3]),
      height: parseFloat(m[4]),
      // The analyzer writes a layer as one path, and Chrome's GPU raster drops a
      // path that large without a word: the owner's 38 MB layer drew an empty
      // frame. `pattern-chunks.ts` has the measurements.
      html: { __html: chunkPatternPaths(m[5]) },
    };
  }, [svg]);

  // Layer visibility is driven by a <style> rule (declarative, recomputed every
  // render) rather than imperative DOM mutation — a previous version toggled
  // `g.style.display` in a useEffect keyed on [visibleLayerKeys, parsed], but
  // dangerouslySetInnerHTML re-applies innerHTML on unrelated parent re-renders
  // (e.g. typing in another field), wiping those manual style changes without
  // the effect re-running to restore them. CSS selectors keep applying
  // regardless of when/how the underlying DOM nodes get (re)created.
  const visibleSelector = [...visibleLayerKeys].map((k) => `g.gds-layer[data-layer="${k}"]`).join(", ");

  if (!parsed) return <p className="text-sm opacity-60">{t("previewUnavailable")}</p>;

  const fontSize = Math.max(parsed.width, parsed.height) / 55;

  const frame = { x: parsed.minX, y: parsed.minY, width: parsed.width, height: parsed.height };
  const outlined = outline === null ? null : regionBox(outline.region);
  const rest = framing(frame, unionBox(outlined, overlay === null ? null : regionBox(overlay.region)));
  const pinnedMarks =
    outlined === null && overlay?.pins === undefined ? null : (
      <>
        {outlined === null ? null : (
          <PinnedOutline
            {...outlined}
            className="layout-region-outline"
            data-cuts={outline?.cuts ? "true" : undefined}
          />
        )}
        {overlay?.pins}
      </>
    );

  // The SVG's default "meet" aspect-fit letterboxes the drawing in a box of
  // another ratio, so the limiting axis sets the scale for both.
  const restUmPerPx =
    box === null || box.width === 0 || box.height === 0
      ? Number.NaN
      : Math.max(rest.width / box.width, rest.height / box.height);

  // SVG y is flipped (svg_y = -real_y), for the grid rect as for the outline above:
  const gridRect = gridBounds
    ? {
        x: gridBounds.leftUm,
        y: -gridBounds.topUm,
        width: gridBounds.rightUm - gridBounds.leftUm,
        height: gridBounds.topUm - gridBounds.bottomUm,
      }
    : null;

  const gridLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (showFieldGrid) {
    const startX = Math.floor(parsed.minX / FIELD_SIZE_UM) * FIELD_SIZE_UM;
    const endX = parsed.minX + parsed.width;
    for (let x = startX; x <= endX; x += FIELD_SIZE_UM) {
      gridLines.push({ x1: x, y1: parsed.minY, x2: x, y2: parsed.minY + parsed.height });
    }
    const startY = Math.floor(parsed.minY / FIELD_SIZE_UM) * FIELD_SIZE_UM;
    const endY = parsed.minY + parsed.height;
    for (let y = startY; y <= endY; y += FIELD_SIZE_UM) {
      gridLines.push({ x1: parsed.minX, y1: y, x2: parsed.minX + parsed.width, y2: y });
    }
  }

  return (
    <div>
      {showFieldGrid && (
        <p className="text-sm font-bold text-black dark:text-white mb-2">{t("fieldGridHint")}</p>
      )}
      <div
        ref={containerRef}
        className="relative rounded-lg border border-black/10 dark:border-white/15 overflow-hidden bg-black/[.02] dark:bg-white/[.03]"
        style={{ height: 420 }}
      >
        {/* The ceiling is where the scale bar reads 100 nm, which
            lib/preview-zoom.ts holds for this figure and the JobMaker's alike.
            It was a flat 50, which on a 15 mm layout stopped at a 50 um bar. */}
        <TransformWrapper
          initialScale={1}
          minScale={0.1}
          maxScale={deepestScale(restUmPerPx)}
          wheel={{ disabled: true }}
          centerOnInit
        >
          {({ resetTransform }) => (
            <>
              <WheelZoom />
              <button
                type="button"
                onClick={() => resetTransform()}
                className="absolute top-2 right-2 z-10 rounded-md border border-black/15 dark:border-white/20 bg-white/90 dark:bg-neutral-900/90 px-2 py-1 text-xs hover:bg-white dark:hover:bg-neutral-900"
              >
                {t("resetPositionLabel")}
              </button>
              <ScaleBar restUmPerPx={restUmPerPx} />
              <HoldPlace frame={frame} rest={rest} />
              {onCursor === undefined ? null : <CursorTracker area={containerRef} rest={rest} onCursor={onCursor} />}
              {/* The library moves an empty box and the drawing is laid over it,
                  which components/ZoomedSvg.tsx argues. */}
              <TransformComponent
                wrapperStyle={{ width: "100%", height: "100%" }}
                contentStyle={{ width: "100%", height: "100%" }}
              >
                {null}
              </TransformComponent>
              <ZoomedSvg
                rest={rest}
                className="absolute inset-0 pointer-events-none"
                style={{ width: "100%", height: "100%", transformOrigin: "0 0" }}
                pinned={
                  gridRect && gridBounds ? (
                    <>
                      <Pin x={gridRect.x} y={gridRect.y + gridRect.height}>
                        <text y={fontSize * 1.2} fontSize={fontSize} fill="#dc2626">
                          ({gridBounds.leftUm.toFixed(0)}, {gridBounds.bottomUm.toFixed(0)})
                        </text>
                      </Pin>
                      <Pin x={gridRect.x + gridRect.width} y={gridRect.y}>
                        <text y={-fontSize * 0.5} fontSize={fontSize} fill="#dc2626" textAnchor="end">
                          ({gridBounds.rightUm.toFixed(0)}, {gridBounds.topUm.toFixed(0)})
                        </text>
                      </Pin>
                      {pinnedMarks}
                    </>
                  ) : (pinnedMarks ?? undefined)
                }
                pinnedClassName="absolute inset-0 w-full h-full pointer-events-none"
              >
                <style>{`g.gds-layer { display: none; } ${visibleSelector ? `${visibleSelector} { display: inline; }` : ""}`}</style>
                <g dangerouslySetInnerHTML={parsed.html} />
                {overlay?.drawing}
                <FieldMarks lines={gridLines} area={gridRect} unit={parsed.width} />
              </ZoomedSvg>
            </>
          )}
        </TransformWrapper>
      </div>
      {gridBounds && (
        <p className="text-xs opacity-60 mt-1">
          Grid size: ({gridBounds.leftUm.toFixed(0)}, {gridBounds.bottomUm.toFixed(0)}) ~ ({gridBounds.rightUm.toFixed(0)},{" "}
          {gridBounds.topUm.toFixed(0)})
        </p>
      )}
    </div>
  );
}
