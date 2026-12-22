import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import ExposureLayerFigure from "@/app/(beta)/ExposureLayerFigure";
import PatternEditDialog from "@/app/(beta)/loadings/PatternEditDialog";
import PatternPickFields, {
  pickFormOf,
  type PickDraft,
} from "@/app/(beta)/loadings/PatternPickFields";
import type { RegionDraft } from "@/app/(beta)/loadings/RegionFields";
import type { BatchId, PatternSlot } from "./ebeam-jobs";
import type { LayoutId } from "./layouts";
import type { PatternRegion } from "./loading-pattern-list";

/**
 * THE REGION THE CORNER BOXES HOLD, OUTLINED ON THE LAYOUT BESIDE THEM.
 *
 * `그 내가 입력한 왼쪽아래/오른쪽위 꼭짓점 영역을 오른쪽 레이아웃에 점선으로 테두리
 * 표현을 해주면 좋겠는데. 패턴 불러오기 화면에서 말하는거임.` The `+` picker and
 * the pattern row's pen draw the same fields, so both are here.
 *
 * Static markup, so no layout effect has run: whether the outline is there, in
 * which ink, and the frame the figure rests on. Where the outline lands on screen
 * is the pinned layer's work at runtime and is held in
 * lib/drawing-camera-outline.test.ts and on the harness.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const LAYER_ONE = { layer: 1, datatype: 0, area_um2: 1, bbox: { xmin: -100, ymin: -50, xmax: 300, ymax: 150 } };
const LAYER_TWO = { layer: 2, datatype: 0, area_um2: 1, bbox: { xmin: 500, ymin: 400, xmax: 700, ymax: 600 } };

function slotOf(region: PatternRegion | null): PatternSlot {
  return {
    kind: "layout",
    layoutId: 7 as LayoutId,
    layoutName: "two-layers.gds",
    gdsByteSize: 2048,
    layoutLayers: [LAYER_ONE, LAYER_TWO],
    patternSvgFileId: null,
    exposedLayers: [{ layer: 1, datatype: 0 }],
    region,
    letter: "a",
  };
}

/** The `+` picker's fields with layer 1 ticked and the corners as typed. */
function pickerWith(typedRegion: RegionDraft | null): Document {
  const pattern = slotOf(null);
  const draft: PickDraft = { ticked: new Set(["1/0"]), typedRegion };
  return documentOf(
    <div className="layer-pick-body">
      <PatternPickFields
        form={pickFormOf(pattern, undefined, draft)}
        open
        busy={false}
        onDraft={() => undefined}
      />
    </div>,
  );
}

const outlinesOf = (doc: Document) => [...doc.querySelectorAll(".layout-region-outline")];

function frameOf(doc: Document): { x: number; y: number; width: number; height: number } {
  const viewBox = doc.querySelector(".layer-pick-figure svg[viewBox]")?.getAttribute("viewBox");
  const [x, y, width, height] = (viewBox ?? "").split(" ").map(Number);
  return { x, y, width, height };
}

describe("the outline over the layout", () => {
  it("is drawn in the pen's popup around the region the row stores", () => {
    const doc = documentOf(
      <PatternEditDialog
        batchId={1 as BatchId}
        pattern={slotOf({ xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 })}
        name="two-layers"
        busy={false}
        onClose={() => undefined}
        run={async () => true}
      />,
    );

    expect(outlinesOf(doc)).toHaveLength(1);
    expect(outlinesOf(doc)[0].getAttribute("data-cuts")).toBeNull();
  });

  it("is drawn in the picker before anything is typed, around the ticked layers' own box", () => {
    const outlines = outlinesOf(pickerWith(null));

    expect(outlines).toHaveLength(1);
    expect(outlines[0].getAttribute("data-cuts")).toBeNull();
  });

  /* The refusal under the boxes, said in the drawing too. */
  it("is marked as cutting while the corners cut a ticked layer", () => {
    const outlines = outlinesOf(pickerWith({ x1: "0", y1: "-50", x2: "300", y2: "150" }));

    expect(outlines).toHaveLength(1);
    expect(outlines[0].getAttribute("data-cuts")).toBe("true");
  });

  it("is not drawn while the corners make no box", () => {
    expect(outlinesOf(pickerWith({ x1: "300", y1: "-50", x2: "-100", y2: "150" }))).toHaveLength(0);
    expect(outlinesOf(pickerWith({ x1: "", y1: "-50", x2: "300", y2: "150" }))).toHaveLength(0);
  });

  it("is not drawn by the figure the chip step's dose dialog opens, which has no region", () => {
    const doc = documentOf(
      <ExposureLayerFigure
        open
        measured={[LAYER_ONE, LAYER_TWO]}
        patternFileId={null}
        shown={new Set(["1:0"])}
      />,
    );

    expect(doc.querySelector(".layer-pick-figure svg[viewBox]")).not.toBeNull();
    expect(outlinesOf(doc)).toHaveLength(0);
  });
});

describe("the frame the layout rests on", () => {
  const layoutFrame = frameOf(pickerWith({ x1: "", y1: "", x2: "", y2: "" }));

  /* Typing inside the layout must not move the drawing under the reader. */
  it("stays the layout's own while the region is inside it", () => {
    expect(frameOf(pickerWith(null))).toEqual(layoutFrame);
    expect(frameOf(pickerWith({ x1: "-100", y1: "-50", x2: "650", y2: "580" }))).toEqual(layoutFrame);
  });

  /* The drawing is upside down against the layout, svg y = -layout y, so the
     region's top edge is the frame's smallest y. */
  it("grows to hold a region reaching past the layout, the right way up", () => {
    const frame = frameOf(pickerWith({ x1: "-2000", y1: "-50", x2: "300", y2: "3000" }));

    expect(frame.x).toBeLessThan(-2000);
    expect(frame.y).toBeLessThan(-3000);
    expect(frame.x + frame.width).toBeGreaterThanOrEqual(layoutFrame.x + layoutFrame.width);
    expect(frame.y + frame.height).toBeGreaterThanOrEqual(layoutFrame.y + layoutFrame.height);
  });
});
