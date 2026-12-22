"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import {
  TransformComponent,
  TransformWrapper,
  useControls,
  useTransformContext,
  useTransformEffect,
} from "react-zoom-pan-pinch";
import { useLanguage } from "@/components/LanguageContext";
import WheelZoom from "@/components/WheelZoom";
import ZoomedSvg, { Pin } from "@/components/ZoomedSvg";
import { actionClass } from "@/lib/beta/action-weight";
import { chipRect, placementRect } from "@/lib/beta/loading-canvas";
import { cursorText } from "@/lib/cursor-readout";
import {
  patternTransform,
  previewLayout,
  previewMaxScale,
  previewScaleBar,
  windowCursorReading,
  type DocumentFrame,
  type PlacedPane,
  type PreviewLayout,
  type PreviewPane,
  type PreviewPattern,
  type PreviewViewport,
  type WindowCursorReading,
} from "@/lib/beta/loading-preview";
import PreviewMarkDots from "./PreviewMarkDots";

/**
 * THE SHAPES THE BEAM WILL WRITE, WHERE IT WILL WRITE THEM.
 *
 * One panel per window, stacked at one scale by `previewLayout`, each holding
 * its chips and every pattern its Jobs expose. The arithmetic is all in
 * lib/beta/loading-preview.ts and lib/beta/loading-canvas.ts, for the reason the
 * second of those gives about itself: a rule that can be read without a browser
 * is a rule a test can hold, and what is left here is the spelling of elements.
 *
 * IT IS THE BUILDER'S OWN FRAME AND RECTANGLES. `canvasFrame`, `chipRect` and
 * `placementRect` are the same functions `WindowCanvas` draws with, so a reader
 * comparing this popup against the drawing behind it is comparing two renderings
 * of one arrangement rather than two arrangements.
 *
 * AND IT DRAWS NO RULER, WHICH IS STILL TRUE AND IS NOT THE SAME AS DRAWING NO
 * SCALE. A coordinate is read off the canvas behind the popup or off the
 * cursor line under this drawing, and never off a ruler here; `실제
 * 노광될 패턴이 어떻게 생겼는지` asks what the shapes look like, and a millimetre
 * ruler down the side of three stacked panels of polygons is a second visual
 * language competing with the answer. A scale BAR is one length on a line under
 * the drawing, it touches no polygon, and the magnification below is what makes
 * it unavoidable: a drawing a reader has pulled to an unknown magnification
 * cannot answer "does this 40mm layout overrun this 18mm window".
 *
 * IT MAGNIFIES, AND THE WHEEL IS OVER THE WHOLE COMPOSITE RATHER THAN ONE
 * PANEL. `previewLayout` opens by saying that one scale across the whole figure
 * is the point of the overview, so a per-panel zoom would put two panels at two
 * magnifications and destroy the one comparison a whole-cassette view is for.
 * Zooming a single window is a gesture this popup already has and spells as the
 * select, which hands that window the entire frame rather than a quarter of it.
 *
 * `LayoutGridPreview` IS WHERE THIS CAME FROM AND IS NOT WHAT IT USES.
 * `react-zoom-pan-pinch` is in this repository because that component zooms a
 * layer figure with it, and reaching for it again is the cheap half. Sharing the
 * component itself is not available: it is shared with four other
 * screens, it is styled in Tailwind where
 * everything here is styled in design-system tokens, and its own scale bar is
 * solving a harder arithmetic than this one -- see `PreviewViewport` in
 * lib/beta/loading-preview.ts, which records which term of it this figure's box
 * makes dead. What the two do share is lib/preview-zoom.ts: the ceiling, the
 * bar's lengths and the wheel, so both stop where the bar reads 100 nm and both
 * take a notch the same way. And they share lib/drawing-camera.ts, which paints
 * both drawings past the depth a CSS transform can carry.
 *
 * NOTHING HERE WIDENS A STROKE, AND THE ZOOM IS WHY THAT IS NOW A COMPLETE
 * ANSWER. `revealRules` below records the measurement that killed the other
 * cure: a 0.75px `non-scaling-stroke` closed every gap of a grating and drew a
 * sparse layer as a solid slab. The defect it was aimed at is coverage, a 0.5um
 * line covering a few per cent of a screen pixel, and coverage is what
 * magnification buys.
 *
 * THE RECTANGLE IS THE FLOOR AND THE POLYGONS ARE THE UPGRADE. Nothing here
 * waits for a document: a pattern draws the box its frame gives it on the frame
 * the popup opens on, and its real shapes replace the box when the bytes land.
 * Measured on the live store, the per-layer documents run 10 KB to 2.37 MB with
 * a median of 41 KB, so a Batch drawing several of the large ones would hold a
 * popup open on nothing for as long as they took. This way a slow or refused
 * fetch costs the reader the shapes and never the figure, which is
 * `ExposureLayerFigure`'s own rule on the chip page and is true here for the same
 * reason.
 *
 * THE GROUPS ARE REVEALED BY A STYLESHEET RULE, SCOPED PER PLACEMENT. The
 * analyzer's document carries every layer the layout draws and a pattern exposes
 * some of them, so the figure has to hide the rest; two placements of two
 * patterns in one window expose different sets, which is why the selector names
 * the placement and not only the layer. A rule rather than a DOM edit because
 * `dangerouslySetInnerHTML` re-applies on unrelated parent re-renders, which
 * `LayoutGridPreview` measured and records.
 *
 * THE DOCUMENT GOES IN INLINE, which `ExposureLayerFigure` argues for the same
 * bytes: what makes it safe is the producer, since
 * `services/gds-analyzer/app/gds.py` writes the document out of integers and path
 * data with no uploaded string anywhere in it.
 *
 * NO MARKER SHAPES, AND A DOT AT EACH MARK'S CENTRE. lib/beta/loading-preview.ts
 * holds why the shapes stay out; `PreviewMarkDots` draws the centres.
 */
export default function PatternPreviewFigure({
  panes,
  documents,
  label,
}: {
  readonly panes: readonly PreviewPane[];
  /** The documents that have arrived, parsed, keyed by file id. A pattern missing from it stays on its rectangle. */
  readonly documents: ReadonlyMap<number, DocumentFrame>;
  /** The whole figure's own name, since nothing inside it is a control a reader could be told about instead. */
  readonly label: string;
}) {
  const laid = previewLayout(panes);
  const frame = useRef<HTMLDivElement>(null);
  const viewport: PreviewViewport = { widthMm: laid.widthMm, widthPx: useBoxWidth(frame) };
  const [cursor] = useState(cursorChannel);

  return (
    <div
      className="pattern-preview-figure"
      /* THE FIGURE'S OWN RATIO, HANDED TO THE STYLESHEET, WHICH IS HOW THIS IS
         SIZED BY ITS HEIGHT WITHOUT LETTERBOXING. A popup is as tall as the
         viewport allows and no taller, and seeing every window at once is the
         whole of what this is for, so the binding constraint is the height. Two
         earlier attempts are recorded because each looked right in the CSS and
         was measured wrong on the page.

         `width`/`height` ATTRIBUTES, WHICH `WindowCanvas` CARRIES, GIVE AN SVG
         AN INTRINSIC SIZE IN CSS PIXELS. The overview's box is a count of
         MILLIMETRES, so 57 by 103 became 57px by 103px of intrinsic size: with
         `inline-size: 100%` the element took the dialog's full width and stood
         1.8 times as tall, and the capture showed window A filling the popup
         with the other two below the fold.

         `max-block-size` ALONE THEN CLAMPED THE BOX AND NOT THE DRAWING. An SVG
         with no width or height attribute has no intrinsic size at all, so the
         box stayed at the full 988px and `preserveAspectRatio` letterboxed a
         667px drawing inside it: measured on window A, 988 by 480 against a
         viewBox of 57 by 41, which is 160px of white down each side.

         So the ratio goes out as a custom property and the stylesheet derives
         the width from the height cap. The ratio is the figure's and changes
         with the view, which is why it cannot be a constant in the stylesheet.

         THE PROPERTY IS ON THIS BOX AND IT WAS ON THE `<svg>`, WHICH THE ZOOM IS
         WHAT MOVED. `TransformComponent` put two `<div>`s of its own between
         the viewport and the drawing, and both of them are `fit-content`: an
         `<svg>` sized `min(100%, …)` inside a `fit-content` parent resolves its
         own percentage against a box that is resolving itself against the
         drawing. So the sized element is out here, the viewport takes the width
         and the ratio gives it the height, and the drawing fills it. The drawing
         now sits beside those `<div>`s rather than in them, laid over the frame,
         and the frame sizes it the same way.

         THE DRAWING'S PIXELS DID NOT MOVE AND THE BOX AROUND THEM DID. Measured
         on the harness at 1440 either side of the change: the overview's drawing
         is 760 by 480 before and after and window D's is 882.58 by 479.98, while
         the box goes from the column's full 988 to the drawing's own width,
         because `margin-inline: auto` used to centre a narrower drawing inside a
         wider frame and now centres the frame itself. At 400 the two were
         already equal, 324 by 204.63 on the overview, and neither moved. */
      style={{ ["--preview-ratio" as string]: laid.widthMm / laid.heightMm }}
    >
      {/* `minScale` IS 1 BECAUSE THE RESTING VIEW ALREADY HOLDS EVERYTHING.
          `.pattern-preview-frame` is built at the drawing's own ratio, so at
          scale 1 the drawing exactly fills it and the only product of zooming
          out is white. `LayoutGridPreview` offers 0.1 because its box is a flat
          420px that its document does not fit.

          `maxScale` IS DERIVED, and lib/beta/loading-preview.ts holds the whole
          argument: a flat ceiling is only right for the frame it was chosen on,
          so it is stated as the length the scale bar reads there, 100 nm.

          THE LIBRARY'S WHEEL IS OFF AND `WheelZoom` IS THE WHEEL. The library
          adds 1.5 to the scale per notch whatever the scale is, so at 100x a
          notch is 1.5% and a ceiling in the tens of thousands is tens of
          thousands of notches away; `WheelZoom` multiplies.

          IT RENDERS NO ELEMENT OF ITS OWN, which is what lets the cursor line
          and the gauge below sit outside the viewport and still read the
          magnification: `TransformWrapper` is a context provider, so the
          frame, the line and the gauge are the three rows of the grid this
          `<div>` is. */}
      <TransformWrapper
        minScale={1}
        maxScale={previewMaxScale(viewport)}
        wheel={{ disabled: true }}
      >
        <WheelZoom />
        <CursorTracker area={frame} laid={laid} onCursor={cursor.publish} />
        {/* THE LIBRARY'S CONTENT IS EMPTY AND THE DRAWING IS LAID OVER IT.
            components/ZoomedSvg.tsx holds why: past the depth a CSS
            transform can carry, the drawing is not where the library's own
            transform would put it, and the library aims a double-click and a
            pinch by its content's rect. */}
        <div ref={frame} className="pattern-preview-frame">
          <TransformComponent
            wrapperStyle={{ width: "100%", height: "100%" }}
            contentStyle={{ width: "100%", height: "100%" }}
          >
            {null}
          </TransformComponent>
          <PreviewDrawing laid={laid} panes={panes} documents={documents} label={label} />
        </div>
        {/* NOTHING OVERLAYS THE DRAWING, which is a decision and was measured
            twice before it was made. Both of these sat in the drawing's corners
            first, which is where `LayoutGridPreview` puts them and where a
            microscope burns its scale bar: at 1440 the corners are empty
            cassette and it read well, and at 400 the whole overview is 324 by
            205 and the `20 mm` plate covered the bottom-left corner of panel D's
            own rectangle. There is no corner that is free in every view, because
            a seat grid fills its corners and a single window fills all four.

            So the figure is the drawing and this is its caption line. It also
            costs the stylesheet three rules it no longer needs -- a plate under
            the label, `pointer-events: none`, and the `z-index` argument -- and
            a reader at 400 gets the whole drawing. */}
        <CursorLine channel={cursor} named={laid.placed.length > 1} />
        <div className="pattern-preview-gauge">
          <PreviewScale viewport={viewport} />
          <PreviewReset />
        </div>
      </TransformWrapper>
    </div>
  );
}

/**
 * Hands `onCursor` the window point under the pointer, or null off every window
 * and off the drawing. `LayoutGridPreview`'s tracker is the pattern: pointer
 * events on the drawing's box, mapped against the library's wrapper, and read
 * again on every zoom and pan because a wheel notch moves the drawing under a
 * pointer that has not moved.
 */
function CursorTracker({
  area,
  laid,
  onCursor,
}: {
  readonly area: RefObject<HTMLDivElement | null>;
  readonly laid: PreviewLayout;
  readonly onCursor: (reading: WindowCursorReading | null) => void;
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
      onCursor(windowCursorReading(laid, { scale, x: positionX, y: positionY }, box, screen));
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

/**
 * The pointer's reading, held outside React state so that a move re-renders the
 * one line that prints it. This is the heaviest drawing on the site, and in the
 * figure's state a move would render all of it.
 */
interface CursorChannel {
  readonly publish: (reading: WindowCursorReading | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly current: () => WindowCursorReading | null;
}

function cursorChannel(): CursorChannel {
  let reading: WindowCursorReading | null = null;
  const listeners = new Set<() => void>();
  return {
    publish: (next) => {
      reading = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    current: () => reading,
  };
}

const NO_READING = () => null;

/**
 * `커서 위치 (x, y) µm` in the window's own coordinates, between the drawing and
 * the gauge, as the layout figure has it over its caption. The overview names
 * the window, because there the select does not. Off every window it keeps its
 * line with the no-value mark, so the gauge under it does not jump.
 */
function CursorLine({ channel, named }: { readonly channel: CursorChannel; readonly named: boolean }) {
  const { t } = useLanguage();
  const reading = useSyncExternalStore(channel.subscribe, channel.current, NO_READING);
  if (reading === null) return <p className="step-sum">{t("betaFigureCursorNone")}</p>;
  const { x, y } = cursorText(reading);
  const line = named
    ? t("betaLoadingPreviewCursorInWindow").replace("{window}", reading.letter)
    : t("betaFigureCursorAt");
  return <p className="step-sum">{line.replace("{x}", x).replace("{y}", y)}</p>;
}

/**
 * The drawing itself, which is every millimetre of the cassette and nothing
 * about the reader's window.
 *
 * SEPARATE FROM THE FIGURE BECAUSE IT READS THE LIVE MAGNIFICATION, and the
 * magnification only exists under `TransformWrapper`. What it spends that
 * number on is below, in `PanePanel` and `PatternShapes`: everything this figure
 * draws of its OWN -- an outline, a label, a Job's letter, a dashed extent --
 * is an annotation sized to be read on a screen, and a CSS transform scales an
 * annotation exactly as hard as it scales the content. The outlines divide by
 * the zoom; the text is not in the zoomed drawing at all, and `PaneMarks` says
 * where it is.
 *
 * MEASURED, BECAUSE IT WAS NOT OBVIOUS UNTIL IT WAS CAPTURED. At 31x on window
 * D the 1.2mm Job letter stood 576 CSS px tall and covered the pattern it
 * names: the first ink reading of that frame reported the layer's own green at
 * 13.5% of the pixels and most of that green was the letter. The polygons are
 * the content and they scale; everything else divides by the zoom and holds its
 * size in screen pixels.
 */
function PreviewDrawing({
  laid,
  panes,
  documents,
  label,
}: {
  readonly laid: PreviewLayout;
  readonly panes: readonly PreviewPane[];
  readonly documents: ReadonlyMap<number, DocumentFrame>;
  readonly label: string;
}) {
  const zoom = useZoom();
  // Unique per instance, because a clip path is referenced by id and an id is
  // document-wide. Nothing on this surface mounts two of these at once today,
  // which is exactly the assumption that stops being true without warning.
  const figureId = useId().replace(/:/g, "");

  return (
    <ZoomedSvg
      rest={{ x: 0, y: 0, width: laid.widthMm, height: laid.heightMm }}
      className="pattern-preview"
      role="img"
      aria-label={label}
      pinned={laid.placed.map((placed) => (
        <g key={placed.pane.win.letter}>
          <PaneMarks placed={placed} />
          <PreviewMarkDots placed={placed} />
        </g>
      ))}
      pinnedClassName="pattern-preview-pins"
    >
      <style>{revealRules(panes, documents)}</style>
      {/* ONE CLIP PER PANEL, which is what keeps a pattern bigger than its window
          inside the seat it was placed in. A 40 mm layout in an 18 mm window is
          an ordinary thing to have put there by mistake, and the figure's job is
          to show it being cut off just past the window rather than to draw it
          over the seat next door.

          THE BOX IS `placed.boxMm` AND NOT THE PANEL'S CELL, and the difference
          is the whole of what this clip does. lib/beta/loading-preview.ts holds
          why: a single-window view is one cell, so a clip at the cell is a clip
          at the drawing's own edge.

          A CLIP IS RESOLVED IN THE ELEMENT'S OWN TRANSFORMED SPACE, which is
          why the rectangle below is in the window's millimetres and carries no
          offset. `clipPathUnits` defaults to `userSpaceOnUse`, and the user
          space in question is the one this `<g>`'s own `translate` establishes.
          Measured on the harness: with `translate(28.5 15.5)` and a rect at
          `-28.5 -15.5`, the clip landed on the figure's own origin. Reading that
          the other way round puts the offset in twice.

          AND THE MAGNIFICATION DOES NOT REACH IT, WHICH IS THE WANTED BEHAVIOUR.
          The zoom is this `<svg>`'s own CSS transform and, past the cap in
          lib/drawing-camera.ts, its viewBox, and both act on everything inside
          it, so the clip and its contents scale together and the cut stays
          locked to the window plus `PANE_BLEED_MM` whatever the reader has
          pulled to. A clip
          that held its screen size instead would open as the drawing grew and
          let a 40 mm pattern paint over the seat next door. */}
      <defs>
        {laid.placed.map((placed) => (
          <clipPath key={placed.pane.win.letter} id={`${figureId}-${placed.pane.win.letter}`}>
            <rect
              x={placed.boxMm.x}
              y={placed.boxMm.y}
              width={placed.boxMm.width}
              height={placed.boxMm.height}
            />
          </clipPath>
        ))}
      </defs>
      {laid.placed.map((placed) => (
        <PanePanel
          key={placed.pane.win.letter}
          placed={placed}
          documents={documents}
          clipId={`${figureId}-${placed.pane.win.letter}`}
          zoom={zoom}
        />
      ))}
    </ZoomedSvg>
  );
}

/**
 * The frame's own on-screen width, which both the scale bar and the zoom ceiling
 * are read off.
 *
 * MEASURED RATHER THAN DERIVED, because the stylesheet computes it from `58vh`,
 * `30rem` and the dialog's column, and reproducing that arithmetic here would be
 * a second copy of a rule that is going to change. A `ResizeObserver` rather
 * than one read on mount, because the popup stays open across a window resize
 * and across a move of the select, and the second of those changes the drawing's
 * ratio and with it this box's width.
 *
 * NO READ BESIDE THE `observe`, which `LayoutGridPreview` does carry and does
 * not need. A `ResizeObserver` delivers an observation for every element at the
 * moment it starts observing it, so the first value arrives from the callback
 * either way and a synchronous `setState` in the effect body is a second path to
 * the same number.
 *
 * Nought until that first callback, which `previewMaxScale` and
 * `previewScaleBar` both read as "nothing to offer yet". No wheel event can
 * arrive before the effect that installs the observer has run.
 */
function useBoxWidth(box: RefObject<HTMLDivElement | null>): number {
  const [widthPx, setWidthPx] = useState(0);

  useEffect(() => {
    const element = box.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => setWidthPx(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [box]);

  return widthPx;
}

/** How far in the reader has pulled, 1 at rest. Only callable under `TransformWrapper`. */
function useZoom(): number {
  const [zoom, setZoom] = useState(1);
  useTransformEffect(({ state }) => setZoom(state.scale));
  return zoom;
}

/**
 * One length, under the drawing, at whatever magnification the reader has
 * pulled to.
 *
 * INSIDE `TransformWrapper` AND OUTSIDE `TransformComponent`, which is the only
 * place it can be. The live scale is in the wrapper's context, so this has to be
 * under it; and a bar that is 90 screen pixels long must not be scaled by the
 * gesture it is reporting, so it must not be under the transform.
 *
 * `aria-hidden` BECAUSE THE DRAWING IS ALREADY ONE LABEL. The `<svg>` is
 * `role="img"` with a single `aria-label`, which collapses every panel letter,
 * every Job letter and every outline in it to that one sentence. An annotation
 * OF that drawing belongs inside the same collapse, and a bare `10 mm` read out
 * between the figure and the legend below it would be a number with nothing
 * saying what it measures.
 *
 * SO NOTHING NAMES THE BAR TO A SCREEN READER, AND THAT IS NOW THE WHOLE STORY
 * RATHER THAN HALF OF IT. A sentence under the figure used to say what the line
 * holds; the owner had it taken out as clutter -- `그 미리보기에 이 설명 문구
 * 그냥 빼줘` -- so the collapse above is the only account of the bar there is.
 * The argument for the collapse stands on its own, because a number with no
 * referent is worse than a number inside a labelled picture. What is gone is the
 * one place it was spelled out.
 */
function PreviewScale({ viewport }: { readonly viewport: PreviewViewport }) {
  const bar = previewScaleBar(viewport, useZoom());
  if (bar === null) return null;

  return (
    <div className="pattern-preview-scale" aria-hidden>
      <span className="pattern-preview-scale-bar" style={{ inlineSize: bar.px }} />
      <span className="pattern-preview-scale-label" data-testid="preview-scale-label">
        {bar.label}
      </span>
    </div>
  );
}

/**
 * The way back, once there is somewhere to come back from.
 *
 * IT IS NOT THERE AT REST, AND THAT IS THE WHOLE OF THE DECISION. A reader who
 * has not moved the view is offered a control whose press changes nothing;
 * `action-weight.ts` opens by saying that appearance is a consequence of what an
 * action is for, and at rest this one is for nothing. Its arrival is also the
 * only thing on the figure that says the view HAS moved, which a reader who
 * overshot the wheel needs more than a reader who has not touched it.
 *
 * WHAT IT COSTS IS ONE SHIFT OF ABOUT 17px, ONCE, BELOW THE DRAWING. The gauge
 * row grows from the scale bar's height to the capsule's the first time the
 * view moves. The drawing is above it and does not move; what moves is the
 * legend under it.
 *
 * WHAT MAKES THAT SAFE IS THAT IT IS NOT THE ONLY WAY BACK. The select reloads
 * the view and closing and reopening the popup starts at rest.
 *
 * NOTHING ANNOUNCES IT IN ADVANCE ANY MORE, AND THAT IS A KNOWN LOSS. A sentence
 * under the figure used to say this button appears once the view has moved; the
 * owner had it removed as clutter. So the only thing that tells a reader the way
 * back exists is the button arriving, which is why its arrival being the signal
 * that the view HAS moved now carries both jobs instead of one.
 */
function PreviewReset() {
  const { t } = useLanguage();
  const { resetTransform } = useControls();
  const [moved, setMoved] = useState(false);
  useTransformEffect(({ state }) => {
    setMoved(state.scale !== 1 || state.positionX !== 0 || state.positionY !== 0);
  });

  if (!moved) return null;

  return (
    <button
      type="button"
      className={`pattern-preview-reset ${actionClass({
        form: "labelled",
        prominence: "quiet",
        tone: "neutral",
      })}`}
      onClick={() => resetTransform()}
    >
      {t("resetPositionLabel")}
    </button>
  );
}

/**
 * Which group of which placement is visible.
 *
 * ONE DECLARATION HIDES EVERYTHING AND THE REST REVEAL, which is the only
 * ordering that is safe while documents are still arriving: a group nobody has
 * named is hidden, so a document landing mid-render can never flash the layers
 * its pattern does not expose.
 *
 * SCOPED TO THIS FIGURE'S OWN CLASS. An SVG `<style>` is a document stylesheet
 * rather than a scoped one, so an unqualified `g.gds-layer` rule would reach
 * every other per-layer figure on the page.
 */
function revealRules(
  panes: readonly PreviewPane[],
  documents: ReadonlyMap<number, DocumentFrame>,
): string {
  const selectors = panes.flatMap((pane) =>
    pane.patterns.flatMap((pattern) =>
      pattern.patternFileId !== null && documents.has(pattern.patternFileId)
        ? pattern.exposedKeys.map(
            (key) => `.pattern-preview [data-exposure="${pattern.id}"] g.gds-layer[data-layer="${key}"]`,
          )
        : [],
    ),
  );
  // NOTHING WIDENS THE ANALYZER'S OWN STROKES, AND A FLOOR WAS MEASURED BEFORE
  // THAT SENTENCE WAS WRITTEN. `gds.py` writes `stroke-width="0"` and fills, so
  // a feature thinner than a screen pixel at this scale is faint, and
  // `layerExtentSvg` solves the same problem for its rectangles by adding a
  // stroke. Here that cure is worse: a grating's pitch is about a pixel at a
  // 50mm frame, so `vector-effect: non-scaling-stroke` at 0.75px closed every
  // gap and drew a sparse line pattern as a solid blue slab covering the window
  // and both chips. Captured on window B at 1440. A smaller figure cannot help,
  // because any stroke at or above the gap closes it. Faint and true beats bold
  // and wrong, and the single-window view is where a shape is actually read.
  //
  // AND THE MAGNIFICATION IS THE CURE THAT WORKED, which is what makes the
  // paragraph above a closed question rather than an open one. The defect is
  // coverage: a 0.5um line at a 50mm frame paints about 3% of a screen pixel,
  // so the layer arrives as a tint of its own colour instead of as its colour.
  // A stroke cannot add coverage without closing the gap beside it; pulling the
  // drawing in adds coverage to the line and to the gap at the same rate.
  return (
    ".pattern-preview g.gds-layer { display: none; }" +
    (selectors.length === 0 ? "" : ` ${selectors.join(", ")} { display: inline; }`)
  );
}

/**
 * One window's panel: its rectangle, its chips and its patterns. Its label and
 * its Jobs' letters are `PaneMarks`.
 *
 * `zoom` DIVIDES EVERY ANNOTATION AND NO GEOMETRY. The rectangle is where the
 * window is and scales; the hairline that draws it is a screen thing and does
 * not.
 */
function PanePanel({
  placed,
  documents,
  clipId,
  zoom,
}: {
  readonly placed: PlacedPane;
  readonly documents: ReadonlyMap<number, DocumentFrame>;
  readonly clipId: string;
  readonly zoom: number;
}) {
  const { pane, frame, offsetXMm, offsetYMm } = placed;

  return (
    <g transform={`translate(${offsetXMm} ${offsetYMm})`} clipPath={`url(#${clipId})`}>
      <rect
        x={frame.leftMm}
        y={frame.topMm}
        width={frame.widthMm}
        height={frame.heightMm}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.15 / zoom}
      />
      {pane.chips.map((chip) => {
        const box = chipRect(pane.win, chip);
        return (
          <rect
            key={`chip-${chip.id}`}
            x={box.x}
            y={box.y}
            width={box.width}
            height={box.height}
            fill={chip.fill}
          />
        );
      })}
      {pane.patterns.map((pattern) => (
        <PatternShapes
          key={`pattern-${pattern.id}`}
          pattern={pattern}
          document={
            pattern.patternFileId === null ? undefined : documents.get(pattern.patternFileId)
          }
          zoom={zoom}
        />
      ))}
    </g>
  );
}

/**
 * One placed pattern, as its polygons or as the box they will fill. Its letter
 * is in `PaneMarks`.
 *
 * THE POLYGONS ARE THE ONLY THING HERE THE MAGNIFICATION IS FOR. They are what
 * the beam writes, they are what a reader pulls in to see, and they carry no
 * stroke of this figure's: `gds.py` writes them filled at `stroke-width="0"`.
 * Everything else in this group describes them, so everything else divides by
 * `zoom` and holds its size in screen pixels. The dashes divide too, or a dashed
 * box at 40x would be a dashed box whose gaps are 20mm of cassette.
 */
function PatternShapes({
  pattern,
  document,
  zoom,
}: {
  readonly pattern: PreviewPattern;
  readonly document: DocumentFrame | undefined;
  readonly zoom: number;
}) {
  const { frame } = pattern;
  const drawn = document !== undefined && frame !== null && pattern.exposedKeys.length > 0;
  /**
   * THE OBJECT HAS TO OUTLIVE THE RENDER OR EVERY ZOOM FRAME RE-PARSES THE WHOLE
   * DOCUMENT. React's `setProp` has no arm that compares the html it is handed
   * against what the element already holds: reaching the `dangerouslySetInnerHTML`
   * case at all writes `element.innerHTML = <the whole string>`. The only thing
   * standing between a re-render and that write is `updateProperties` skipping a
   * prop whose value is `===` the last one, and the value it compares is this
   * wrapper object rather than the string inside it. Written inline, JSX rebuilt
   * it every render and the guard never held.
   *
   * This component re-renders on every frame of a zoom, because `useZoom()` sits
   * in `PreviewDrawing` above it rather than in a leaf. So the browser destroyed
   * and rebuilt every polygon group sixty times a second, from the full `d`
   * string, and the frame cost became linear in document bytes.
   *
   * MEASURED 2026-12-16 through the real dialog, Chromium at 1440x900, a wheel
   * dispatched one tick per animation frame, three runs each. The live worst case
   * today is 150,000 points in three paths, which is file 65 at 2,864,392 bytes:
   * 23.5 ms a frame and 44 fps, of which 21 ms is script. A single
   * `g.innerHTML = g.innerHTML` on that document costs 14.0 to 18.7 ms, which is
   * the frame inside the run spread. A `MutationObserver` over a gesture counted
   * one destroy-and-rebuild per layer group per frame, 250 per frame on a
   * 250-group document, and zero during a pan. With the object hoisted the same
   * frame is about 3.3 ms and 60 fps.
   *
   * What limits the old number is single-threaded path parsing at a constant
   * 155 MB/s, which held across a 3.6x range of document size and is why the cost
   * tracks bytes rather than path count: a 1M-point document in 250 paths zooms
   * about 20% CHEAPER than the same points in three.
   *
   * `LayoutGridPreview` never had this, and not by luck. Its `useTransformEffect`
   * lives inside `ScaleBar`, a leaf that renders nothing but the bar, so a zoom
   * there never reaches its innerHTML. The comment above its layer `<style>`
   * records the same hazard from the other direction, a `useEffect` whose manual
   * style writes this re-application kept wiping. Hoisting `useZoom()` into leaves here is the
   * other shape of this fix and a larger one; it moves the zoom plumbing, and this
   * does not.
   */
  const html = useMemo(
    () => (document === undefined ? undefined : { __html: document.inner }),
    [document],
  );
  const box = frame === null ? null : placementRect(pattern, frame);

  return (
    <g aria-label={`${pattern.letter} · ${pattern.jobName}`}>
      {drawn ? (
        <g
          data-exposure={pattern.id}
          transform={patternTransform(frame, pattern)}
          dangerouslySetInnerHTML={html}
        />
      ) : null}
      {/* The box stays under the polygons rather than being replaced by them. It
          is the region the pick loads, so a reader can still see the footprint
          around the shapes it holds. For a layout with no document it is the
          only figure there is. */}
      {box === null ? null : (
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill="none"
          stroke={pattern.accent}
          strokeWidth={(drawn ? 0.06 : 0.1) / zoom}
          strokeDasharray={drawn ? undefined : `${0.5 / zoom} ${0.4 / zoom}`}
        />
      )}
    </g>
  );
}

/**
 * The text of one window's panel: its label, and each of its Jobs' letters.
 *
 * IT IS PINNED AND NOT DRAWN, which is to say it is laid over the drawing in
 * `ZoomedSvg`'s unzoomed layer, at the pixel its point of the drawing is painted
 * at, and at its rest size whatever the magnification. components/ZoomedSvg.tsx
 * holds why: a text inside the zoomed drawing took the window's own frame with
 * it on the overview's ceiling. So a point is the panel's offset plus the
 * panel's own millimetres, which is the `translate` `PanePanel` puts on its
 * group.
 *
 * THE PANEL'S CLIP DOES NOT REACH THIS LAYER, so a letter whose pattern's
 * centre is outside the panel's clip box is not drawn, which is what the clip
 * used to do to it.
 *
 * THE LETTER IS DRAWN EITHER WAY AND IN THE JOB'S OWN INK, which is how this
 * figure says whose pattern a shape is now that several Jobs' patterns are on
 * one drawing. It is the same vocabulary `PlacementMark` uses on the canvas: the
 * accent is the Job's position in the loading, so the two drawings agree about
 * which colour is which Job without either reading the other.
 *
 * AND THERE IS NO SELECTED-JOB WEIGHT HERE, which the canvas does have. The
 * weight there answers "which Job does the radio hold", and this popup has no
 * radio: it is opened from the Batch row to check a whole cassette, so bolding
 * one Job would be an answer to a question nobody asked. The legend beside the
 * figure is what names the colours instead.
 *
 */
function PaneMarks({ placed }: { readonly placed: PlacedPane }) {
  const { t } = useLanguage();
  const { pane, frame, offsetXMm, offsetYMm, boxMm } = placed;
  const letters = pane.patterns
    .map((pattern) => ({ pattern, x: pattern.centerXUm / 1000, y: -pattern.centerYUm / 1000 }))
    .filter(
      ({ x, y }) =>
        x >= boxMm.x && x <= boxMm.x + boxMm.width && y >= boxMm.y && y <= boxMm.y + boxMm.height,
    );

  return (
    <>
      {/* Over the window's own top-left corner, which is where the builder puts a
          chip's name inside the rectangle. On an overview it is the only thing
          saying which of three panels a reader is looking at, and on a single
          window it repeats what the select says, which is the cheaper of the two
          mistakes.

          The 0.8mm that lifts the baseline off the edge is part of the type
          rather than part of the window, so it holds its size with the type. */}
      <Pin x={offsetXMm + frame.leftMm} y={offsetYMm + frame.topMm}>
        <text y={-0.8} fontSize={1.4} fill="currentColor" opacity={0.75}>
          {`${pane.win.letter} · ${pane.win.heightUm / 1000}mm`}
        </text>
      </Pin>
      {letters.map(({ pattern, x, y }) => (
        <Pin key={`letter-${pattern.id}`} x={offsetXMm + x} y={offsetYMm + y}>
          <text fontSize={1.2} textAnchor="middle" dominantBaseline="middle" fill={pattern.accent}>
            {pattern.letter}
          </text>
          {/* A pattern in the list that writes no layer at all. Said on the
              figure, because an empty place on the drawing is otherwise
              indistinguishable from a pattern whose document has not arrived,
              and those are opposite facts. */}
          {pattern.exposedKeys.length === 0 ? (
            <text
              y={1.6}
              fontSize={0.9}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={pattern.accent}
              opacity={0.8}
            >
              {t("betaLoadingPreviewNothingExposed")}
            </text>
          ) : null}
        </Pin>
      ))}
    </>
  );
}
