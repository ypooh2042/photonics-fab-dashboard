import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import PatternEditDialog from "@/app/(beta)/loadings/PatternEditDialog";
import PatternList from "@/app/(beta)/loadings/PatternList";
import {
  pickDraftOf,
  pickFormOf,
  sentSettings,
  withTick,
  type PickDraft,
} from "@/app/(beta)/loadings/PatternPickFields";
import { defaultWindowOf, windowsOf } from "./cassette";
import type { BatchId, Loading, PatternSlot } from "./ebeam-jobs";
import type { LayoutId } from "./layouts";
import type { PatternRegion } from "./loading-pattern-list";

/**
 * THE PATTERN ROW'S PEN AND THE POPUP IT OPENS, AS DOCUMENTS AND AS COMMANDS.
 *
 * `불러올 패턴 영역을 지정할 수 있도록 해줘`, and the region is edited later from
 * the pattern's own row in 패턴 목록. The popup is the picker's layer ticks and
 * corner boxes for that one pattern, opened on what the list stores for it.
 *
 * Static markup, so no press has run: what a reader sees when the popup opens,
 * and what 확인 would send for a given draft.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const LAYER_ONE = { layer: 1, datatype: 0, area_um2: 1, bbox: { xmin: -100, ymin: -50, xmax: 300, ymax: 150 } };
const LAYER_TWO = { layer: 2, datatype: 0, area_um2: 1, bbox: { xmin: 500, ymin: 400, xmax: 700, ymax: 600 } };
const STORED_REGION: PatternRegion = { xminUm: -300, yminUm: -50, xmaxUm: 300, ymaxUm: 550 };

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

function loadingOf(pattern: PatternSlot): Loading {
  return {
    id: 1 as BatchId,
    name: "Batch1",
    cassetteType: "piece2",
    slotId: null,
    flowStepId: null,
    mine: true,
    windows: windowsOf("piece2"),
    defaultWindow: defaultWindowOf("piece2"),
    chips: [],
    jobs: [],
    patterns: [pattern],
    candidates: [],
    uploads: [],
    unanalyzedUploads: [],
    unresolvedPlacementCount: 0,
  };
}

const editDialogOf = (pattern: PatternSlot) =>
  documentOf(
    <PatternEditDialog
      batchId={1 as BatchId}
      pattern={pattern}
      name="two-layers"
      busy={false}
      onClose={() => undefined}
      run={async () => true}
    />,
  );

const ticksOf = (doc: Document) =>
  Object.fromEntries(
    [...doc.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((box) => [
      box.getAttribute("name"),
      box.hasAttribute("checked"),
    ]),
  );

const cornersOf = (doc: Document) =>
  Object.fromEntries(
    [...doc.querySelectorAll<HTMLInputElement>("input:not([type=checkbox])")].map((box) => [
      box.getAttribute("aria-label"),
      box.getAttribute("value"),
    ]),
  );

describe("the pattern row's pen", () => {
  /* Handle, pen, can. The crosshair the Job row has is not here: a chip mark is
     a placement's, set in the popup a placed pattern's double click opens. */
  it("sits between the row's handle and its can", () => {
    const doc = documentOf(
      <PatternList
        loading={loadingOf(slotOf(null))}
        selectedJobId={null}
        busy={false}
        onDragPattern={() => undefined}
        run={async () => true}
      />,
    );

    const names = [...doc.querySelectorAll(".loading-pattern > button")].map((button) =>
      button.getAttribute("aria-label"),
    );
    expect(names.slice(1)).toEqual([
      "패턴 순서 a",
      "a · 패턴 수정",
      "a · 목록에서 빼기 · 삭제",
    ]);
  });
});

describe("the popup the row's pen opens", () => {
  it("names the row's letter and pattern", () => {
    expect(editDialogOf(slotOf(STORED_REGION)).querySelector("h2")?.textContent).toBe(
      "a · two-layers · 패턴 수정",
    );
  });

  it("edits that pattern alone, with no list to pick from and no import", () => {
    const doc = editDialogOf(slotOf(STORED_REGION));

    expect(doc.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    expect([...doc.querySelectorAll("button")].map((button) => button.textContent)).not.toContain(
      "내 패턴 가져오기",
    );
  });

  it("opens holding the layers and the region the list stores", () => {
    const doc = editDialogOf(slotOf(STORED_REGION));

    expect(ticksOf(doc)).toEqual({ "exposeLayer1/0": true, "exposeLayer2/0": false });
    expect(cornersOf(doc)).toEqual({
      "왼쪽 아래 꼭짓점 x(µm)": "-300",
      "왼쪽 아래 꼭짓점 y(µm)": "-50",
      "오른쪽 위 꼭짓점 x(µm)": "300",
      "오른쪽 위 꼭짓점 y(µm)": "550",
    });
    expect(doc.querySelector(".notice-error")).toBeNull();
  });

  it("opens on the ticked layers' own box when the list stores no region", () => {
    expect(cornersOf(editDialogOf(slotOf(null)))).toEqual({
      "왼쪽 아래 꼭짓점 x(µm)": "-100",
      "왼쪽 아래 꼭짓점 y(µm)": "-50",
      "오른쪽 위 꼭짓점 x(µm)": "300",
      "오른쪽 위 꼭짓점 y(µm)": "150",
    });
  });

  it("offers 확인 on what the list already holds", () => {
    const confirm = [...editDialogOf(slotOf(STORED_REGION)).querySelectorAll("button")].find(
      (button) => button.textContent === "확인",
    );

    expect(confirm?.getAttribute("aria-disabled")).toBeNull();
  });
});

describe("what 확인 sends for one pattern's draft", () => {
  const pattern = slotOf(STORED_REGION);
  const sent = (draft: PickDraft) => sentSettings(pickFormOf(pattern, pattern, draft));
  const opened = pickDraftOf(pattern);

  it("sends the stored pick back unchanged when nothing was touched", () => {
    expect(sent(opened)).toEqual({
      layers: [{ layer: 1, datatype: 0 }],
      region: STORED_REGION,
    });
  });

  it("sends the corners a reader typed", () => {
    expect(
      sent({ ...opened, typedRegion: { x1: "-400", y1: "-60", x2: "320", y2: "550" } })?.region,
    ).toEqual({ xminUm: -400, yminUm: -60, xmaxUm: 320, ymaxUm: 550 });
  });

  it("sends nothing while the corners cut a ticked layer", () => {
    expect(sent({ ...opened, typedRegion: { x1: "0", y1: "-50", x2: "300", y2: "550" } })).toBeNull();
  });

  /* Layer 2 reaches 700 µm across, past the stored region's right edge, so
     ticking it puts the corners back on the two layers' own box. */
  it("puts the corners back on the ticked layers' box when a tick takes them past an edge", () => {
    const ticked = withTick(pickFormOf(pattern, pattern, opened), "2/0");

    expect(sent(ticked)).toMatchObject({
      layers: [
        { layer: 1, datatype: 0 },
        { layer: 2, datatype: 0 },
      ],
      region: null,
    });
  });

  it("keeps typed corners that still hold every ticked layer", () => {
    const wide = { x1: "-300", y1: "-100", x2: "800", y2: "700" };
    const ticked = withTick(pickFormOf(pattern, pattern, { ...opened, typedRegion: wide }), "2/0");

    expect(sent(ticked)?.region).toEqual({ xminUm: -300, yminUm: -100, xmaxUm: 800, ymaxUm: 700 });
  });
});
