import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import LayoutGridPreview from "@/components/LayoutGridPreview";
import { LanguageProvider } from "@/components/LanguageContext";
import AlignMarksDialog from "@/app/(beta)/layouts/AlignMarksDialog";
import LayoutInfoDialog from "@/app/(beta)/layouts/LayoutInfoDialog";
import LayoutRecord from "@/app/(beta)/layouts/LayoutRecord";
import { formatBytes } from "./bytes";
import { NBSP } from "./fact-run";
import { extentMillimetres } from "./layout-extent";
import type { UserId } from "./ids";
import type { LayoutLayer } from "./layout-analysis";
import type { Layout, LayoutEntry, LayoutId } from "./layouts";

/**
 * What a 내 레이아웃 record offers now that its file's facts and its three
 * layout tools are one ⁝, what 파일 정보 states, and what 정렬 마크 추가 opens
 * holding.
 *
 * Static markup, so no effect has run and no popover is open: what this reads
 * is what is in the document, which for a popover is the whole menu, shown or
 * not. The keys and the opening are the harness's.
 */

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function layer(id: readonly [number, number], extentUm: number): LayoutLayer {
  const half = extentUm / 2;
  return { layer: id[0], datatype: id[1], area_um2: 1000, bbox: { xmin: -half, ymin: -half, xmax: half, ymax: half } };
}

const PATTERN = layer([1, 0], 4000);
const OLD_MARKS = layer([99, 0], 20000);

const READY: Layout = {
  id: 7 as LayoutId,
  ownerUserId: 1 as UserId,
  originalFilename: "ring.gds",
  gdsByteSize: 1024,
  tone: null,
  createdAt: "2026-01-02 03:04:05",
  analysis: "ready",
  gdsFileId: 12,
  layers: [PATTERN],
  bbox: { xmin: -2000, ymin: -2000, xmax: 2000, ymax: 2000 },
  previewFileId: null,
  patternSvgFileId: null,
  alignMarks: [],
};

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function record(entry: LayoutEntry, view: "cards" | "list"): Document {
  return documentOf(
    view === "cards" ? (
      <LayoutRecord
        record={{ layout: entry, usedBy: [], rowName: "ring", rowTail: null }}
        view="cards"
        reorder={{ index: 0, dragging: false, drop: undefined, hold: {} }}
      />
    ) : (
      <LayoutRecord
        record={{ layout: entry, usedBy: [], rowName: "ring", rowTail: null }}
        view="list"
        reorder={{ index: 0, dragging: false, drop: undefined, grip: null }}
      />
    ),
  );
}

/** The record's own controls, in the order they stand, leaving out what sits inside a menu or a dialog. */
function controls(document: Document): string[] {
  return [...document.querySelectorAll("button, a")]
    .filter((control) => control.closest("[role=menu], dialog") === null)
    .map((control) => control.getAttribute("aria-label") ?? control.textContent ?? "");
}

describe("a ready layout's record", () => {
  for (const view of ["cards", "list"] as const) {
    it(`in ${view} offers the ⁝, the download and the can, and no pen beside the name`, () => {
      expect(controls(record(READY, view))).toEqual(["ring · 레이아웃 도구", "ring · GDS 내려받기", "ring · 삭제"]);
    });

    it(`in ${view} states the pattern region and none of the file's own facts`, () => {
      const facts = record({ ...READY, tone: "positive" }, view).querySelector(".record-facts")!.textContent!;

      expect(facts.replace(/\s+/g, " ")).toContain("패턴 영역 (-2000, -2000) ~ (2000, 2000) µm");
      for (const gone of ["파일 크기", "패턴 크기", "P형", "N형"]) expect(facts).not.toContain(gone);
    });
  }

  it("opens a menu whose rows are 파일 정보 and then the three tools, by their own names", () => {
    const document = record(READY, "cards");
    const trigger = document.querySelector('button[aria-label="ring · 레이아웃 도구"]')!;
    const menu = document.getElementById(trigger.getAttribute("popovertarget")!)!;

    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.getAttribute("popover")).toBe("auto");
    expect(menuRows(document)).toEqual(["파일 정보", "노광 시간 계산", "레지스트 타입 변환", "정렬 마크 추가"]);
  });
});

function menuRows(document: Document): string[] {
  return [...document.querySelectorAll("[role=menu] [role=menuitem]")].map((item) => item.textContent ?? "");
}

describe("a layout whose analysis has not landed", () => {
  const states: readonly LayoutEntry[] = [
    { ...READY, analysis: "waiting" },
    { ...READY, analysis: "analyzing" },
    { ...READY, analysis: "failed", failure: "layout_unreadable" },
  ];

  it("offers the ⁝ holding 파일 정보 alone, since the other tools read the layers the analysis measures", () => {
    for (const entry of states) {
      for (const view of ["cards", "list"] as const) {
        const document = record(entry, view);
        expect(controls(document)).toContain("ring · 레이아웃 도구");
        expect(menuRows(document)).toEqual(["파일 정보"]);
      }
    }
  });

  it("states no pattern region before there is a measured box", () => {
    for (const entry of states) {
      expect(record(entry, "cards").querySelector(".record-facts")!.textContent).not.toContain("패턴 영역");
    }
  });
});

function info(entry: LayoutEntry): Document {
  return documentOf(<LayoutInfoDialog open layout={entry} rowName="ring" onClose={() => {}} />);
}

/** The dialog's facts as label and value, in the order they stand. */
function infoFacts(document: Document): [string, string][] {
  return [...document.querySelectorAll("dl dt")].map((term) => [
    term.textContent ?? "",
    term.nextElementSibling?.textContent ?? "",
  ]);
}

describe("파일 정보", () => {
  const MERGED: Layout = {
    ...READY,
    layers: [layer([100, 0], 16000), layer([2, 0], 2000), PATTERN, OLD_MARKS, layer([3, 0], 1000)],
  };

  it("is titled with the layout's name, with the pen right beside it", () => {
    const heading = info(MERGED).querySelector("h2")!;

    expect(heading.textContent).toBe("ring");
    expect(heading.nextElementSibling?.getAttribute("aria-label")).toBe("ring · 이름 바꾸기");
  });

  it("states the file size, the pattern size without layers 99 and 100, every layer sorted and the marks", () => {
    expect(infoFacts(info(MERGED))).toEqual([
      ["파일 크기", formatBytes(1024)],
      ["패턴 크기 (99, 100 레이어 제외)", extentMillimetres({ xmin: -2000, ymin: -2000, xmax: 2000, ymax: 2000 })],
      ["레이어 목록", "1/0, 2/0, 3/0, 99/0, 100/0"],
      ["정렬 마크", "없음"],
    ]);
  });

  function marksFact(alignMarks: Layout["alignMarks"]): string {
    return infoFacts(info({ ...MERGED, alignMarks }))[3][1].replaceAll(NBSP, " ");
  }

  it("letters marks one to a quadrant the way the exposure step's fields are lettered", () => {
    expect(
      marksFact([
        { xUm: -9000, yUm: 6000 },
        { xUm: 9000, yUm: 6000 },
        { xUm: -9000, yUm: -6000 },
        { xUm: 9000, yUm: -6000 },
      ]),
    ).toBe("P (-9000, 6000) · Q (9000, 6000) · R (-9000, -6000) · S (9000, -6000)");
  });

  it("lists marks bare when one sits on an axis", () => {
    expect(
      marksFact([
        { xUm: 0, yUm: 6000 },
        { xUm: 9000, yUm: -6000.25 },
      ]),
    ).toBe("(0, 6000) · (9000, -6000.25)");
  });

  it("lists marks bare when two share a quadrant, whatever letters they were typed under", () => {
    // 정렬 마크 추가 with P typed at (100, 100) and Q at (9000, 6000): both (+, +).
    expect(
      marksFact([
        { xUm: 9000, yUm: 6000 },
        { xUm: 100, yUm: 100 },
      ]),
    ).toBe("(9000, 6000) · (100, 100)");
  });

  it("says the marks are unmeasured for a layout analysed before they were read", () => {
    expect(marksFact(null)).toBe("분석 중...");
  });

  it("says the analysis is running or failed where a measured fact would stand", () => {
    expect(infoFacts(info({ ...READY, analysis: "waiting" }))).toEqual([
      ["파일 크기", formatBytes(1024)],
      ["패턴 크기 (99, 100 레이어 제외)", "분석 중..."],
      ["레이어 목록", "분석 중..."],
      ["정렬 마크", "분석 중..."],
    ]);
    expect(infoFacts(info({ ...READY, analysis: "failed", failure: "analyzer_unreachable" })).slice(1)).toEqual([
      ["패턴 크기 (99, 100 레이어 제외)", "분석 실패"],
      ["레이어 목록", "분석 실패"],
      ["정렬 마크", "분석 실패"],
    ]);
  });
});

function dialog(layers: readonly LayoutLayer[]): Document {
  return documentOf(
    <AlignMarksDialog open subject="ring" layoutId={7} layers={layers} patternFileId={null} onClose={() => {}} />,
  );
}

function box(document: Document, name: string): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);
}

function tick(document: Document, caption: string): HTMLInputElement | null {
  const label = [...document.querySelectorAll("label")].find((each) => each.textContent === caption);
  return label?.querySelector<HTMLInputElement>("input[type=checkbox]") ?? null;
}

describe("정렬 마크 추가 as it opens", () => {
  it("names the layout, leaves the four marks empty and holds the owner's defaults", () => {
    const document = dialog([PATTERN]);

    expect(document.querySelector("h2")?.textContent).toBe("ring · 정렬 마크 추가");
    for (const letter of ["P", "Q", "R", "S"]) {
      expect(box(document, `${letter} x(µm)`)?.value).toBe("");
      expect(box(document, `${letter} y(µm)`)?.value).toBe("");
    }
    expect(box(document, "길이(µm)")?.value).toBe("1500");
    expect(document.body.textContent).toContain("십자 하나가 3000µm × 3000µm 영역을 덮습니다.");
    expect(box(document, "십자 선 폭 (µm)")?.value).toBe("5");
    expect(tick(document, "꺾쇠 넣기")?.checked).toBe(true);
  });

  it("asks about the old marks only on a layout that draws some, ticked", () => {
    expect(tick(dialog([PATTERN]), "기존 99번 도형 지우기")).toBeNull();
    expect(tick(dialog([PATTERN, OLD_MARKS]), "기존 99번 도형 지우기")?.checked).toBe(true);
  });

  it("confirms and closes by the layout's name", () => {
    const names = [...dialog([PATTERN]).querySelectorAll("button")].map((each) => each.getAttribute("aria-label"));

    expect(names).toEqual(expect.arrayContaining(["ring · 확인", "ring · 닫기"]));
  });
});

describe("a figure with marks laid over it", () => {
  const SVG = '<svg viewBox="0 -100 100 100"><g class="gds-layer" data-layer="1:0"><path d="M0 0L100 0L100 -100Z"/></g></svg>';

  function restOf(region: { xminUm: number; yminUm: number; xmaxUm: number; ymaxUm: number }): number[] {
    const document = documentOf(
      <LayoutGridPreview
        svg={SVG}
        visibleLayerKeys={new Set(["1:0"])}
        gridBounds={null}
        showFieldGrid={false}
        overlay={{ region, drawing: <path className="overlaid" d="M0 0Z" /> }}
      />,
    );
    expect(document.querySelector("path.overlaid")).not.toBeNull();
    return document.querySelector("svg[viewBox]")!.getAttribute("viewBox")!.split(" ").map(Number);
  }

  it("leaves the frame alone for marks inside it", () => {
    expect(restOf({ xminUm: 10, yminUm: 10, xmaxUm: 20, ymaxUm: 20 })).toEqual([0, -100, 100, 100]);
  });

  it("grows the frame to hold marks placed off the pattern", () => {
    const [x, y, width, height] = restOf({ xminUm: -500, yminUm: 300, xmaxUm: -400, ymaxUm: 400 });

    expect(x).toBeLessThan(-500);
    expect(y).toBeLessThan(-400);
    expect(x + width).toBeGreaterThanOrEqual(100);
    expect(y + height).toBeGreaterThanOrEqual(0);
  });
});
