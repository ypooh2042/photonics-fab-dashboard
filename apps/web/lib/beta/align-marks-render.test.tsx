import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import AlignMarksField, {
  withoutExtraMarks,
  type MarksDraft,
} from "@/app/(beta)/chips/[id]/AlignMarksField";
import ArmedChip from "@/app/(beta)/chips/ArmedChip";
import ChipRowControls from "@/app/(beta)/chips/ChipRowControls";
import { DuplicateChipDialog, duplicateNameOf } from "@/app/(beta)/chips/DuplicateChip";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">{element}</LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function marksField(marks: MarksDraft): Document {
  return documentOf(<AlignMarksField marks={marks} busy={false} onChange={() => {}} />);
}

function boxNames(doc: Document): string[] {
  return [...doc.querySelectorAll<HTMLInputElement>("input[type=number]")].map((box) => box.name);
}

function extraToggle(doc: Document): HTMLInputElement {
  const toggle = [...doc.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].find(
    (box) => box.closest("label")?.textContent === "R, S 마크 사용",
  );
  if (toggle === undefined) throw new Error("no R, S toggle");
  return toggle;
}

describe("an aligned exposure's mark boxes", () => {
  it("say they take layout coordinates", () => {
    expect(marksField({}).body.textContent).toContain("정렬 마크 좌표 (레이아웃 상 좌표)");
  });

  it("offer P and Q alone while R and S are off", () => {
    const doc = marksField({ P: { xUm: 1, yUm: 2 }, Q: { xUm: 3 } });
    expect(boxNames(doc)).toEqual(["alignMarkPX", "alignMarkPY", "alignMarkQX", "alignMarkQY"]);
    expect(extraToggle(doc).checked).toBe(false);
  });

  it("open with R and S on when the draft already holds one of them", () => {
    const doc = marksField({ P: { xUm: 1, yUm: 2 }, S: { yUm: 4 } });
    expect(extraToggle(doc).checked).toBe(true);
    expect(boxNames(doc)).toEqual([
      "alignMarkPX",
      "alignMarkPY",
      "alignMarkQX",
      "alignMarkQY",
      "alignMarkRX",
      "alignMarkRY",
      "alignMarkSX",
      "alignMarkSY",
    ]);
  });

  it("drop R and S from the draft when they are turned off, keeping P and Q", () => {
    expect(
      withoutExtraMarks({
        P: { xUm: 1, yUm: 2 },
        Q: { xUm: 3, yUm: 4 },
        R: { xUm: 5, yUm: 6 },
        S: { xUm: 7 },
      }),
    ).toEqual({ P: { xUm: 1, yUm: 2 }, Q: { xUm: 3, yUm: 4 } });
  });
});

describe("a flow's row on the listing", () => {
  it("offers 공정 복제 as a named icon", () => {
    const doc = documentOf(
      <ArmedChip>
        <ChipRowControls chipId={7} chipName="run A3" rowName="run A3" openHref="/chips/7" jobInfo={[]} readout={[]} layouts={[]} />
      </ArmedChip>,
    );
    const press = doc.querySelector<HTMLButtonElement>('button[aria-label="run A3 · 공정 복제"]');
    expect(press).not.toBeNull();
    expect(press?.querySelector("svg")).not.toBeNull();
    expect(press?.textContent).toBe("");
  });

  it("names the copy after its source, within the name's limit", () => {
    expect(duplicateNameOf("run A3", "복제")).toBe("run A3 복제");
    expect(duplicateNameOf("a".repeat(120), "복제")).toHaveLength(120);
  });
});

describe("the 공정 복제 popup", () => {
  function popup(): Document {
    return documentOf(
      <DuplicateChipDialog
        open
        chipId={7}
        name="run A3"
        rowName="run A3"
        layouts={[
          { id: 11, name: "ring.gds", analysis: "ready" },
          { id: 12, name: "mesa.gds", analysis: "analyzing" },
        ]}
        onClose={() => {}}
      />,
    );
  }

  function rows(doc: Document) {
    return [...doc.querySelectorAll<HTMLButtonElement>("dialog li button")].map((row) => ({
      label: row.textContent,
      pressed: row.getAttribute("aria-pressed"),
      blocked: row.getAttribute("aria-disabled") === "true",
    }));
  }

  it("offers the layout picker's rows, 레이아웃 없음 first and chosen", () => {
    const listed = rows(popup());
    expect(listed[0]).toEqual({ label: "레이아웃 없음", pressed: "true", blocked: false });
    expect(listed[1]).toEqual({ label: "ring.gds", pressed: "false", blocked: false });
    expect(listed[2].label).toContain("mesa.gds");
    expect(listed[2]).toMatchObject({ pressed: "false", blocked: true });
    expect(listed).toHaveLength(3);
  });

  it("says the steps are copied and asks for the copy's layout", () => {
    expect(popup().body.textContent).toContain(
      "스텝과 조건은 그대로 복사됩니다. 복사본에 쓸 레이아웃을 고르세요.",
    );
  });
});
