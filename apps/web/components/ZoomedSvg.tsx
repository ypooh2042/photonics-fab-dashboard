"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type SVGProps,
} from "react";
import {
  getTransformStyles,
  useTransformContext,
  useTransformEffect,
  useTransformInit,
  type ReactZoomPanPinchState,
} from "react-zoom-pan-pinch";
import {
  aimDrawing,
  outlineEdges,
  pinAt,
  type DrawingAim,
  type PinPlace,
  type ViewBox,
} from "@/lib/drawing-camera";
import type { ZoomView } from "@/lib/preview-zoom";

/**
 * A layout drawing's `<svg>`, painted where its `TransformWrapper` says it is
 * through the camera in lib/drawing-camera.ts, which holds why.
 *
 * Render it under the `TransformWrapper`, beside a `TransformComponent` that
 * holds nothing, in a positioned box that clips: it is laid over that box with
 * `position: absolute` and `pointer-events: none`, so the caller's stylesheet
 * or classes say where and the box says what is cut. `rest` is the viewBox it
 * is drawn in at scale 1; everything else is the `<svg>`'s own.
 *
 * THE LIBRARY MOVES AN EMPTY BOX AND THIS MOVES THE DRAWING. Past the cap the
 * drawing's element is not where the library's transform would put it, and the
 * library reads its content's on-screen rect to aim a double-click and a
 * two-finger pinch. So the library's content keeps the library's own transform
 * and holds nothing, and every press, drag and wheel lands on its wrapper.
 *
 * THE BOX IS MEASURED BY A RESIZE OBSERVER, which reports the layout size in
 * fractions of a pixel. `offsetWidth` rounds, and past the cap the camera
 * multiplies the box's error by the zoom: measured on the harness with the cap
 * at 256, a 882.58px box read as 883 put an edge 8.7px out at 1,000x and off the
 * screen at the ceiling.
 *
 * TEXT IS NOT DRAWN IN THE ZOOMED ELEMENT, it is pinned: `pinned` is laid over
 * the drawing in an `<svg>` of its own that is never zoomed, and every `Pin` in
 * it is moved to the pixel its point of the drawing is painted at, in the same
 * callback that moves the drawing. Measured on the harness: with text inside
 * the zoomed element, Chromium moved the text and the drawing painted around it
 * out of the drawing's compositor layer, into one carrying the whole
 * magnification, 15,483 px to the mm at 1,000x on a window and 900,000 on the
 * overview's ceiling, and that layer painted nothing. A window lost its Job's
 * letter and the outline beside it from 1,000x, in GPU and software raster
 * alike; with the text counter-scaled by a transform instead of by its size the
 * window kept them, and the overview at 135,000x still lost a whole window's
 * frame, chips and pattern. With the text removed there was no such layer and
 * the frame drew, and pinned, every label and letter drew on both figures at
 * every scale from 1 to the ceiling. Why Chromium splits the layer is inferred
 * rather than measured: it does not with LCD text turned off, and
 * `pending_layer.cc` refuses a merge that would cost LCD text.
 *
 * THE ELEMENT DOES NOT CLIP, ITS BOX DOES. Below the cap the element's own
 * viewport is its rest box scaled, and past it the element is larger than the
 * box, so a clip of its own cut a drawing that reaches past its rest viewBox
 * below the cap and not above it. Measured on the old submit page: the area's
 * red outline sits 2.5px outside the layout's viewBox at rest, and from 300x
 * Blink recorded none of the drawing, because the view was off the element,
 * while at 10,000x the outline drew. So the element is `overflow: visible`
 * whatever its caller passes.
 *
 * A PAN PAST THE CAP WRITES ONLY THE TRANSFORM, which is what lets the
 * compositor move the drawing without repainting it. The viewBox and the shift
 * are compared with what the element holds before they are written, rather
 * than with what this last wrote, because React writes the rest viewBox back
 * whenever the drawing it renders changes.
 */
export default function ZoomedSvg({
  rest,
  children,
  pinned,
  pinnedClassName,
  ...attributes
}: {
  readonly rest: ViewBox;
  readonly children: ReactNode;
  /** Marks read at screen size, each a `Pin` at a point of the drawing or a `PinnedOutline` around a rectangle of it. */
  readonly pinned?: ReactNode;
  readonly pinnedClassName?: string;
} & Omit<SVGProps<SVGSVGElement>, "viewBox" | "ref" | "children">) {
  const instance = useTransformContext();
  const svg = useRef<SVGSVGElement>(null);
  const shift = useRef<SVGGElement>(null);
  const aim = useRef<DrawingAim | null>(null);
  const written = useRef("");
  const box = useRef<{ width: number; height: number } | null>(null);
  const detach = useRef<(() => void) | null>(null);
  const latest = useRef<(view: ZoomView) => void>(() => {});
  const pins = useRef(new Set<PinnedMark>());
  const lastView = useRef<ZoomView | null>(null);
  const { x, y, width, height } = rest;

  const place = useCallback(
    (mark: PinnedMark, view: ZoomView) => {
      const frame = box.current;
      if (!frame) return;
      mark((point) => pinAt(view, frame, { x, y, width, height }, point), frame);
    },
    [x, y, width, height],
  );
  const register = useCallback(
    (mark: PinnedMark) => {
      pins.current.add(mark);
      if (lastView.current) place(mark, lastView.current);
      return () => {
        pins.current.delete(mark);
      };
    },
    [place],
  );

  const apply = useCallback(
    (view: ZoomView) => {
      lastView.current = view;
      for (const pin of pins.current) place(pin, view);
      if (!svg.current || !shift.current || !box.current) return;
      const next = aimDrawing(view, box.current, { x, y, width, height }, aim.current);
      aim.current = next;
      const transform = getTransformStyles(next.x, next.y, next.scale);
      if (transform !== written.current || svg.current.style.transform === "") {
        svg.current.style.transform = transform;
        written.current = transform;
      }
      const { viewBox, origin } = next;
      writeAttribute(
        svg.current,
        "viewBox",
        `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`,
      );
      writeAttribute(
        shift.current,
        "transform",
        origin.x === 0 && origin.y === 0 ? null : `translate(${-origin.x} ${-origin.y})`,
      );
    },
    [x, y, width, height, place],
  );

  // Every render, so a mount and a new drawing are aimed before paint.
  useLayoutEffect(() => {
    latest.current = apply;
    apply(viewOf(instance.state));
  });
  // One observer however often the library says it is ready, which with
  // `centerOnInit` is twice: `WheelZoom` records the same.
  useTransformInit(({ instance: ready }) => {
    detach.current?.();
    const wrapper = ready.wrapperComponent;
    if (!wrapper) return;
    const observer = new ResizeObserver(([entry]) => {
      const [size] = entry.contentBoxSize;
      box.current = { width: size.inlineSize, height: size.blockSize };
      latest.current(viewOf(ready.state));
    });
    observer.observe(wrapper);
    detach.current = () => observer.disconnect();
    return () => {
      detach.current?.();
      detach.current = null;
    };
  });
  useTransformEffect(useCallback(({ state }) => apply(viewOf(state)), [apply]));

  return (
    <>
      <svg
        ref={svg}
        viewBox={`${x} ${y} ${width} ${height}`}
        {...attributes}
        style={{ ...attributes.style, overflow: "visible" }}
      >
        <g ref={shift}>{children}</g>
      </svg>
      {pinned === undefined ? null : (
        <svg className={pinnedClassName} aria-hidden="true">
          <PinContext.Provider value={register}>{pinned}</PinContext.Provider>
        </svg>
      )}
    </>
  );
}

/**
 * A mark in `pinned`, which draws itself for each view: `locate` gives the box
 * pixel a point of the drawing is painted at, and `box` is the box it is drawn
 * over.
 */
type PinnedMark = (
  locate: (point: { readonly x: number; readonly y: number }) => PinPlace,
  box: { readonly width: number; readonly height: number },
) => void;

const PinContext = createContext<((mark: PinnedMark) => () => void) | null>(null);

/**
 * A mark pinned to drawing point `(x, y)`, in `ZoomedSvg`'s `pinned`. Its
 * children are drawn in the drawing's own units at the size they have at scale
 * 1, whatever the magnification, with `(0, 0)` on the point.
 *
 * `screen` draws them in CSS pixels instead, which is one size on every view and
 * every box as well as at every magnification. A label sized to its drawing
 * reads smaller on an overview than on one window; a mark the owner asked to be
 * the same size whatever the zoom -- `일정한 um 크기를 갖도록 하지 말고, 사용자가
 * 화면에서 보았을 때 확대/축소 여부와 상관없이 같은 크기를 갖도록` -- does not.
 */
export function Pin({
  x,
  y,
  screen = false,
  children,
}: {
  readonly x: number;
  readonly y: number;
  readonly screen?: boolean;
  readonly children: ReactNode;
}) {
  const register = useContext(PinContext);
  const group = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const element = group.current;
    if (!register || !element) return;
    return register((locate) => {
      const at = locate({ x, y });
      writeAttribute(element, "transform", `translate(${at.x} ${at.y}) scale(${screen ? 1 : at.k})`);
    });
  }, [register, x, y, screen]);
  return <g ref={group}>{children}</g>;
}

/**
 * Rectangle `x, y, width, height` of the drawing, outlined with a dashed line in
 * `ZoomedSvg`'s `pinned`.
 *
 * THE LINE AND ITS DASHES ARE CSS PIXELS, which is `Pin`'s `screen` arm for a
 * shape that spans the drawing: the owner's rule for a mark over a layout is
 * that it is one size on screen whatever the zoom. The stroke's colour and width
 * are the caller's stylesheet's; the dash is here, because `outlineEdges` starts
 * each cut edge on a whole dash and has to know how long one is.
 */
export function PinnedOutline({
  x,
  y,
  width,
  height,
  ...attributes
}: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} & Omit<SVGProps<SVGPathElement>, "d" | "ref" | "x" | "y" | "width" | "height">) {
  const register = useContext(PinContext);
  const path = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    const element = path.current;
    if (!register || !element) return;
    return register((locate, box) => {
      const edges = outlineEdges(
        locate({ x, y }),
        locate({ x: x + width, y: y + height }),
        box,
        OUTLINE_DASH_PX + OUTLINE_GAP_PX,
      );
      const d = edges.map((edge) => `M${edge.x1} ${edge.y1}L${edge.x2} ${edge.y2}`).join("");
      writeAttribute(element, "d", d === "" ? null : d);
    });
  }, [register, x, y, width, height]);
  return (
    <path ref={path} strokeDasharray={`${OUTLINE_DASH_PX} ${OUTLINE_GAP_PX}`} {...attributes} />
  );
}

const OUTLINE_DASH_PX = 6;
const OUTLINE_GAP_PX = 4;

function viewOf(state: ReactZoomPanPinchState): ZoomView {
  return { scale: state.scale, x: state.positionX, y: state.positionY };
}

function writeAttribute(element: Element, name: string, value: string | null) {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}
