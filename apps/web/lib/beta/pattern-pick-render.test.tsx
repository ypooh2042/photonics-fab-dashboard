import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import PatternImportDialog from "@/app/(beta)/loadings/PatternImportDialog";
import PatternPickDialog from "@/app/(beta)/loadings/PatternPickDialog";
import { defaultWindowOf, windowsOf } from "./cassette";
import type { BatchId, Loading, PatternCandidate } from "./ebeam-jobs";
import { chipIdSchema, type FlowStepId } from "./flows";
import type { LayoutId } from "./layouts";

/**
 * WHAT THE TWO POPUPS OFFER, AS DOCUMENTS.
 *
 * The `+` popup lists what this Batch came to shoot, and the 내 패턴 가져오기 popup
 * behind it lists this person's uploads. Which list reaches which popup is the
 * whole of what these cases are about, because the rows themselves are one
 * component.
 *
 * `내가 지적하고 싶었던 건 왜 굳이 + 버튼을 눌렀을 때 gds 파일이 여러개 뜨냐는거였어.`
 * The question is about what a reader sees in this list, so the cases are about
 * the rows: how many, what each says, and whether any two of them are the same
 * control.
 *
 * THE RADIO'S `value` IS WHY THIS FILE CAN ASSERT THE LAST OF THOSE. A radio
 * group whose members share an identity cannot hold a choice -- React asks for
 * two to be checked, the group allows one, and whichever came first in the
 * document lights -- and React's own `key` never reaches the document. A
 * production bundle strips the duplicate-key warning too, so there is no console
 * signal anywhere. The `value` carries the same expression the key does, which
 * makes the defect readable here rather than only by a person pressing rows.
 *
 * STATIC MARKUP, SO NO EFFECT AND NO PRESS HAS RUN. Which row lights after a
 * press is state this cannot reach and is measured in the browser.
 *
 * Nothing here carries a figure or a name off the lab's own rows; this
 * repository is public.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function loadingOf(
  candidates: readonly PatternCandidate[],
  uploads: readonly PatternCandidate[] = [],
  unanalyzedUploads: Loading["unanalyzedUploads"] = [],
): Loading {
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
    patterns: [],
    candidates,
    uploads,
    unanalyzedUploads,
    unresolvedPlacementCount: 0,
  };
}

function stepCandidate(stepId: number, chipName: string, position: number): PatternCandidate {
  return {
    kind: "step",
    stepId: stepId as FlowStepId,
    // `chipIdSchema` and not a cast, which is loading-view.test.ts's rule for
    // the same brand: it exists so that only a parse can make one.
    chipId: chipIdSchema.parse(1),
    chipName,
    position,
    layoutId: null,
    layoutName: null,
    layoutLayers: [],
    patternSvgFileId: null,
    chosen: false,
  };
}

function uploadCandidate(
  layoutId: number,
  layoutName: string,
  gdsByteSize: number,
  chosen = false,
): PatternCandidate {
  return {
    kind: "layout",
    layoutId: layoutId as LayoutId,
    layoutName,
    gdsByteSize,
    layoutLayers: [],
    patternSvgFileId: null,
    chosen,
  };
}

function dialogOf(loading: Loading): Document {
  return documentOf(
    <PatternPickDialog
      open
      loading={loading}
      busy={false}
      onClose={() => undefined}
      run={async () => true}
    />,
  );
}

/**
 * The second popup, rendered on its own.
 *
 * IT IS A COMPONENT RATHER THAN A PRESS AWAY, which is what makes its rows
 * readable here at all. `BuilderDialog` mounts its contents only while open, so
 * reaching the import list through the picker needs a press, and a press needs
 * a browser. Rendered directly the list is a document, and whether the press in
 * the picker opens THIS popup is what the browser probe measures.
 */
function importDialogOf(loading: Loading): Document {
  return documentOf(
    <PatternImportDialog
      open
      loading={loading}
      busy={false}
      onClose={() => undefined}
      onImport={() => undefined}
    />,
  );
}

/**
 * The radios and what each is called, with every run of whitespace flattened.
 *
 * `factRun` joins a row's facts with no-break spaces on purpose, for the reason
 * layout-extent.ts gives: a fact and its unit may not be split across a line.
 * Those are U+00A0 and indistinguishable in source from the spaces a reader
 * reads them as, so a case asserting on the raw text would be asserting on a
 * character nobody can see.
 */
function rowsOf(doc: Document): { value: string; text: string }[] {
  return [...doc.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => ({
    value: radio.getAttribute("value") ?? "",
    text: (radio.closest("label")?.textContent ?? "").replace(/\s+/gu, " ").trim(),
  }));
}

describe("the rows the pattern picker offers", () => {
  /* The commissioned path: the operator is shooting other people's chips, so the
     row says whose chip and which of its exposures. */
  it("draws the chip and the step's place in its flow on a booked step", () => {
    const rows = rowsOf(dialogOf(loadingOf([stepCandidate(4, "chip one", 2)])));

    expect(rows.map((row) => row.value)).toEqual(["step:4"]);
    expect(rows[0].text).toContain("chip one");
    expect(rows[0].text).toContain("2");
  });

  /* THE UPLOADS ARE NOT IN THIS LIST, which is the owner's own correction:
     `일단은 공정 의뢰/내 공정에 해당하는 패턴만 팝업에서 우선 띄워주고`. A reader
     handed every GDS they have uploaded is looking at a file browser rather than
     at the run in front of them. */
  it("offers the Batch's own patterns and not the uploads behind the import press", () => {
    const rows = rowsOf(
      dialogOf(
        loadingOf([stepCandidate(4, "chip one", 2)], [uploadCandidate(1, "one.gds", 1024)]),
      ),
    );

    expect(rows.map((row) => row.value)).toEqual(["step:4"]);
  });

  /* An upload the list holds is offered here too, because 확인 on it is how a
     second line of it, with other layers, is added. */
  it("draws an imported upload the list already holds, marked", () => {
    const rows = rowsOf(
      dialogOf(
        loadingOf(
          [stepCandidate(4, "chip one", 2), uploadCandidate(1, "one.gds", 1024, true)],
          [uploadCandidate(1, "one.gds", 1024, true)],
        ),
      ),
    );

    expect(rows.map((row) => row.value)).toEqual(["step:4", "layout:1"]);
    expect(rows[1].text).toContain("(선택됨)");
  });

  /* A step and an upload of the same number are two patterns, and this is the
     document where a bare id would make them one control. */
  it("keeps a step and an upload of one number as two controls", () => {
    const rows = rowsOf(
      dialogOf(loadingOf([stepCandidate(1, "chip one", 1), uploadCandidate(1, "one.gds", 1024)])),
    );

    expect(rows.map((row) => row.value)).toEqual(["step:1", "layout:1"]);
  });

  /* The trip to the uploads is a press on this popup, and it is there whether or
     not the Batch's own list has anything in it: a Batch offering nothing is
     exactly the Batch whose reader needs an import.

     `"패턴 가져오기" 버튼을 "내 패턴 가져오기"로 바꾸고, "패턴 불러오기" 오른쪽에
     두기.` 패턴 불러오기 is the popup's own heading, so the press is the next
     thing after it on the heading's line. */
  it("carries 내 패턴 가져오기 right of the heading, beside an empty list and a full one", () => {
    for (const doc of [
      dialogOf(loadingOf([])),
      dialogOf(loadingOf([stepCandidate(4, "chip one", 2)])),
    ]) {
      const heading = doc.querySelector("h2");
      expect(heading?.textContent).toBe("패턴 불러오기");
      const next = heading?.nextElementSibling;
      expect(next?.tagName).toBe("BUTTON");
      expect(next?.textContent).toBe("내 패턴 가져오기");
      const labels = [...doc.querySelectorAll("button")].map((button) => button.textContent);
      expect(labels.filter((label) => label?.includes("패턴 가져오기"))).toHaveLength(1);
    }
  });
});

/**
 * WHAT THE IMPORT POPUP OFFERS, WHICH IS THIS PERSON'S UPLOADS AND NOTHING ELSE.
 *
 * `내가 업로드한 패턴만 따로 가져올 수 있는 별도 팝업`. The rows are the same row
 * the picker draws, from `PatternRadioList`, so these cases are about which list
 * reaches it and how an upload is told from its namesake.
 */
describe("the rows the import popup offers", () => {
  it("draws one row per upload, each a control of its own", () => {
    const rows = rowsOf(
      importDialogOf(
        loadingOf(
          [stepCandidate(4, "chip one", 2)],
          [
            uploadCandidate(1, "one.gds", 1024),
            uploadCandidate(2, "two.gds", 2048),
            uploadCandidate(3, "three.gds", 4096),
          ],
        ),
      ),
    );

    expect(rows.map((row) => row.value)).toEqual(["layout:1", "layout:2", "layout:3"]);
    expect(new Set(rows.map((row) => row.value)).size).toBe(rows.length);
  });

  /* `unique-names.ts` records that two uploads of one name is not an error, and
     D49 settled which fact separates them. A reader handed two rows reading one
     string is choosing blind, which is what the step arm's `공정 n` has always
     been for. */
  it("tells two uploads of the same name apart", () => {
    const rows = rowsOf(
      importDialogOf(
        loadingOf([], [uploadCandidate(1, "ring.gds", 1024), uploadCandidate(2, "ring.gds", 2_097_152)]),
      ),
    );

    expect(rows).toHaveLength(2);
    expect(rows[0].text).not.toBe(rows[1].text);
  });

  it("marks an upload the list already holds and leaves the others unmarked", () => {
    const rows = rowsOf(
      importDialogOf(
        loadingOf([], [uploadCandidate(1, "one.gds", 1024, true), uploadCandidate(2, "two.gds", 1024)]),
      ),
    );

    expect(rows[0].text).toContain("(선택됨)");
    expect(rows[1].text).not.toContain("(선택됨)");
  });

  /* 분석 중 or 분석 실패 rather than vanishing: an upload the analyzer has not
     finished with is listed after the choices, says why, and cannot be chosen. */
  it("lists an upload still in analysis, or failed, as a row that cannot be chosen", () => {
    const doc = importDialogOf(
      loadingOf(
        [],
        [uploadCandidate(1, "ready.gds", 1024)],
        [
          { layoutId: 2 as LayoutId, layoutName: "queued.gds", gdsByteSize: 1024, analysis: "waiting" },
          { layoutId: 3 as LayoutId, layoutName: "broken.gds", gdsByteSize: 1024, analysis: "failed" },
        ],
      ),
    );
    const radios = [...doc.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

    expect(rowsOf(doc).map((row) => row.value)).toEqual(["layout:1", "layout:2", "layout:3"]);
    expect(radios.map((radio) => radio.disabled)).toEqual([false, true, true]);
    expect(rowsOf(doc)[1].text).toContain("분석 중");
    expect(rowsOf(doc)[2].text).toContain("분석 실패");
  });

  it("does not say there are no uploads when every upload is still in analysis", () => {
    const text = importDialogOf(
      loadingOf([], [], [{ layoutId: 2 as LayoutId, layoutName: "queued.gds", gdsByteSize: 1024, analysis: "analyzing" }]),
    ).body.textContent;

    expect(text).toContain("분석 중");
    expect(text).not.toContain("GDS를 먼저 업로드해야 합니다");
  });
});

/**
 * Two different instructions, and a reader handed the wrong one goes to the
 * wrong page. Each popup now has one list, so each has one sentence; they used
 * to share a popup and a flag on the wire decided which showed.
 */
describe("what each popup says when it has nothing to offer", () => {
  /* A Batch from bare /loadings offers no flow step however many its
     reader has, so an instruction to add one would send them nowhere. */
  it("says there is nothing to load in the popup that offers the Batch's own patterns, and asks for nothing", () => {
    const text = dialogOf(loadingOf([])).body.textContent ?? "";

    expect(text).toContain("불러올 수 있는 패턴이 없습니다.");
    expect(text).not.toContain("전자빔 리소그래피 단계");
    expect(text).not.toContain("GDS");
  });

  it("asks for a GDS in the popup that offers the uploads", () => {
    const text = importDialogOf(loadingOf([])).body.textContent ?? "";

    expect(text).toContain("GDS");
    expect(text).not.toContain("전자빔 리소그래피 단계");
  });
});
