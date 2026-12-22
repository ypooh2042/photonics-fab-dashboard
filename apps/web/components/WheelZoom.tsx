"use client";

import { useRef } from "react";
import { useTransformInit } from "react-zoom-pan-pinch";
import { wheelZoomFactor, zoomAbout } from "@/lib/preview-zoom";

/**
 * The wheel of a `TransformWrapper` whose own wheel is off, scaling by a factor
 * per event rather than adding to the scale. lib/preview-zoom.ts holds why and
 * the arithmetic; this is the listener.
 *
 * Render it anywhere under a `TransformWrapper` given `wheel={{ disabled: true }}`.
 * It draws nothing.
 *
 * WHAT THE LIBRARY'S OWN WHEEL DID THAT THIS KEEPS. It ignores the wheel while
 * the drawing is held by a drag, since a drag measures its travel from where it
 * was pressed. It stops a running glide first: the drift after a drag is
 * clamped to bounds it worked out at the old scale, and left running it would
 * pull the zoomed view back to them.
 *
 * ONE LISTENER, HOWEVER OFTEN THE LIBRARY SAYS IT IS READY. With `centerOnInit`
 * it calls its init callbacks once on mount and again when its resize observer
 * first sees the content, and a second listener would apply every notch twice.
 * So each call takes the previous listener off before it puts its own on.
 */
export default function WheelZoom(): null {
  const detach = useRef<(() => void) | null>(null);
  useTransformInit(({ instance }) => {
    detach.current?.();
    const wrapper = instance.wrapperComponent;
    const content = instance.contentComponent;
    if (wrapper === null || content === null) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (instance.isPanning) return;
      instance.animation = null;
      instance.isAnimating = false;
      instance.velocity = null;
      const box = wrapper.getBoundingClientRect();
      const { scale, positionX, positionY } = instance.state;
      const next = zoomAbout(
        { scale, x: positionX, y: positionY },
        { x: event.clientX - box.left, y: event.clientY - box.top },
        wheelZoomFactor(event),
        instance.setup,
        {
          width: wrapper.offsetWidth,
          height: wrapper.offsetHeight,
          contentWidth: content.offsetWidth,
          contentHeight: content.offsetHeight,
        },
      );
      if (next.scale === scale && next.x === positionX && next.y === positionY) return;
      instance.setState(next.scale, next.x, next.y);
    };

    wrapper.addEventListener("wheel", onWheel, { passive: false });
    detach.current = () => wrapper.removeEventListener("wheel", onWheel);
    return () => {
      detach.current?.();
      detach.current = null;
    };
  });
  return null;
}
