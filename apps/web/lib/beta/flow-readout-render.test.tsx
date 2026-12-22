import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import ArmedChip from "@/app/(beta)/chips/ArmedChip";
import ChipRowControls from "@/app/(beta)/chips/ChipRowControls";
import FlowReadoutButton, { FlowReadout } from "@/app/(beta)/chips/FlowReadoutButton";
import type { StepReadout } from "./flow-readout";

/** The eye on a listing row and the flow it opens, read off rendered markup. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function textOf(node: Element | null | undefined): string {
  return node?.textContent?.replaceAll("\u00a0", " ").trim() ?? "";
}

function step(overrides: Partial<StepReadout>): StepReadout {
  return {
    stepId: 1,
    position: 1,
    process: "식각",
    done: false,
    planned: [],
    measured: [],
    etchLine: null,
    note: null,
    ...overrides,
  };
}

function linesOf(steps: readonly StepReadout[]): readonly (readonly string[])[] {
  return [...documentOf(<FlowReadout steps={steps} />).querySelectorAll("li")].map((item) =>
    [...item.querySelectorAll("p")].map(textOf),
  );
}

describe("the eye on a flow's row", () => {
  it("is an icon button named for its row and what it shows", () => {
    const button = documentOf(<FlowReadoutButton rowName="run A3" chipName="run A3" steps={[]} />).querySelector("button");
    expect(button?.getAttribute("aria-label")).toBe("run A3 · 공정 정보 보기");
    expect(button?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button?.classList.contains("icon-btn")).toBe(true);
    expect(button?.querySelector("svg")).not.toBeNull();
  });

  it("stands right after the pen, before the copy and the can", () => {
    const document = documentOf(
      <ArmedChip>
        <ChipRowControls
          chipId={7}
          chipName="run A3"
          rowName="run A3"
          openHref="/chips/7"
          jobInfo={[]}
          readout={[]}
          layouts={[]}
        />
      </ArmedChip>,
    );
    expect([...document.querySelectorAll(".icon-btn")].map((control) => control.getAttribute("aria-label"))).toEqual([
      "run A3 · 공정 편집",
      "run A3 · 공정 정보 보기",
      "run A3 · 공정 복제",
      "run A3 · 칩 삭제",
    ]);
  });
});

describe("the flow it opens", () => {
  it("prints each step's number and process, 완료 on a done one, then its values, its 실측, its etch result and its 메모", () => {
    expect(
      linesOf([
        step({
          done: true,
          planned: ["RIE 1 · CF4 etch", "단계 1: 60 s"],
          measured: ["SEM 1", "단차 182 nm"],
          etchLine: "식각률 91 nm/min",
          note: "첫 장은 조심해서",
        }),
        step({ stepId: 2, position: 2, process: "칩 다이싱", planned: ["10 mm"] }),
      ]),
    ).toEqual([
      [
        "1. 식각 · 완료",
        "RIE 1 · CF4 etch",
        "단계 1: 60 s",
        "실측: SEM 1 · 단차 182 nm",
        "식각률 91 nm/min",
        "메모 · 첫 장은 조심해서",
      ],
      ["2. 칩 다이싱", "10 mm"],
    ]);
  });

  it("says so under a step nobody has filled in, and not under one that holds only a 메모", () => {
    expect(linesOf([step({}), step({ stepId: 2, position: 2, note: "나중에" })])).toEqual([
      ["1. 식각", "아직 적은 내용이 없습니다."],
      ["2. 식각", "메모 · 나중에"],
    ]);
  });

  it("says 스텝 없음 for a flow with no steps", () => {
    const document = documentOf(<FlowReadout steps={[]} />);
    expect(document.querySelector("li")).toBeNull();
    expect(textOf(document.body)).toBe("스텝 없음");
  });
});
