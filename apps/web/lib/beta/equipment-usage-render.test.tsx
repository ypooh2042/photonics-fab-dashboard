import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import FlowCompletionDialog from "@/app/(beta)/chips/FlowCompletionDialog";
import MeasuringEquipmentField from "@/app/(beta)/chips/[id]/MeasuringEquipmentField";
import EquipmentUsage from "@/app/(beta)/equipment/[id]/EquipmentUsage";
import type { FillAsk } from "./completion-fill";
import type { CompletionReview, OwedStep } from "./completion-review";
import type { UsageRecord } from "./equipment-usage";
import type { MachineView } from "./equipment-pick";

/** Slice 3's three surfaces, rendered, with jsdom as a library for field-render.test.tsx's reason. */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function textOf(node: Element | null | undefined): string {
  return node?.textContent?.replaceAll(" ", " ") ?? "";
}

function optionsOf(document: Document, name: string): readonly string[] {
  return [...document.querySelectorAll(`select[name="${name}"] option`)].map(
    (option) => `${option.getAttribute("value") ?? ""}=${textOf(option)}`,
  );
}

const OPEN = { links: {}, method: null, etchable: [] } as const;
const RIE: MachineView = { id: 2, name: "RIE 1", institution: "Fab A", unavailableReason: null, capabilities: OPEN };
const RIE2: MachineView = { id: 3, name: "RIE 2", institution: null, unavailableReason: "RF 매칭 불량", capabilities: OPEN };
const SAW: MachineView = { id: 4, name: "Saw 1", institution: null, unavailableReason: null, capabilities: OPEN };
const SEM: MachineView = { id: 7, name: "SEM 1", institution: null, unavailableReason: null, capabilities: OPEN };
const SEM_DOWN: MachineView = { id: 8, name: "SEM 2", institution: null, unavailableReason: "필라멘트 교체", capabilities: OPEN };

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const NOTHING: CompletionReview = { owed: [], fills: [], instruments: [] };

function dialog(review: Partial<CompletionReview>): Document {
  return documentOf(
    <FlowCompletionDialog open chipId={1} subject="run A3" review={{ ...NOTHING, ...review }} onClose={() => {}} />,
  );
}

function pressesOf(document: Document): readonly string[] {
  return [...document.querySelectorAll(".record-actions button")].map(textOf);
}

describe("the closing popup", () => {
  const ETCH: FillAsk = {
    stepId: 12,
    position: 2,
    stepType: "etch",
    names: ["SiN_DH"],
    machine: { machines: [RIE, RIE2], prefill: null },
    measure: {
      kind: "figures",
      stored: {},
      asksInstrument: true,
      boxes: [
        { box: { key: "stepHeightAfterStripNm", label: "betaFlowMeasuredAfterStripNm", kind: "decimal" }, planned: undefined },
      ],
    },
  };
  const DICE: FillAsk = {
    stepId: 13,
    position: 3,
    stepType: "dicing",
    names: [],
    machine: { machines: [SAW], prefill: 4 },
    measure: null,
  };
  const COAT: FillAsk = {
    stepId: 14,
    position: 4,
    stepType: "resist_coating",
    names: [],
    machine: null,
    measure: {
      kind: "coats",
      stored: {},
      asksInstrument: false,
      rows: [{ stage: 1, resist: { kind: "typed", text: "PMMA" }, rpm: 4000, targetNm: 400 }],
      open: [{ at: 0, resist: "PMMA" }],
    },
  };
  const OWED: readonly OwedStep[] = [
    {
      stepId: 12,
      position: 2,
      stepType: "etch",
      names: ["SiN_DH"],
      boxes: [
        { key: "durationS", label: "betaFlowFieldEtchDurationS", need: "required", place: { kind: "step" } },
        { key: "resist", label: "betaCatalogResistOnly", need: "required", place: { kind: "stage", at: 1 } },
      ],
    },
  ];

  it("asks about the empty parameters first, as a list and nothing to type into", () => {
    const document = dialog({ owed: OWED, fills: [ETCH] });
    expect(textOf(document.querySelector("h2"))).toBe("미입력 항목 확인");
    expect([...document.querySelectorAll(".completion-owed > li > p")].map(textOf)).toEqual([
      "2. 식각 · SiN_DH",
      "식각 시간 (s) · 레지스트 (단계 2)",
    ]);
    expect(document.querySelector("input, select")).toBeNull();
    expect(pressesOf(document)).toEqual(["실측값 입력으로", "나중에 하기"]);
    expect(textOf(document.body)).toContain("스텝 완료 표시는 유지됩니다.");
    expect(pressesOf(dialog({ owed: OWED, fills: [DICE] }))).toEqual(["다음 단계로", "나중에 하기"]);
  });

  it("closes from the first question where nothing is left to fill in", () => {
    expect(pressesOf(dialog({ owed: OWED }))).toEqual(["공정 최종 완료", "나중에 하기"]);
  });

  it("opens at the 실측값 where no parameter is empty, one fieldset per step", () => {
    const document = dialog({ fills: [ETCH, DICE, COAT], instruments: [SEM] });
    expect(textOf(document.querySelector("h2"))).toBe("측정한 실측값이 있으면 입력해 주세요.");
    expect([...document.querySelectorAll("fieldset > legend")].map(textOf)).toEqual([
      "2. 식각 · SiN_DH",
      "3. 칩 다이싱",
      "4. 레지스트 도포",
    ]);
    expect(document.querySelector('input[name="stepHeightAfterStripNmMeasured"]')?.getAttribute("value")).toBe("");
    expect(optionsOf(document, "measuredEquipment")).toEqual(["=선택 안 함", "7=SEM 1"]);
    const coat = document.querySelectorAll("fieldset")[2];
    expect(textOf(coat.querySelector("p"))).toBe("PMMA · 4000 rpm");
    expect(coat.querySelector("input")?.getAttribute("placeholder")).toBe("400");
    expect(coat.querySelector("select")).toBeNull();
    expect(pressesOf(document)).toEqual(["공정 최종 완료", "나중에 하기"]);
  });

  it("lists each step with no 장비 with a select, 사용 불가 marked, the sole fit picked", () => {
    const document = dialog({ fills: [ETCH, DICE] });
    expect(optionsOf(document, "equipment_12")).toEqual(["=선택 안 함", "2=RIE 1 · Fab A", "3=RIE 2 · 사용 불가"]);
    expect(document.querySelector('select[name="equipment_12"]')?.getAttribute("aria-label")).toBe("장비");
    expect(document.querySelector<HTMLSelectElement>('select[name="equipment_12"]')?.value).toBe("");
    expect(document.querySelector<HTMLSelectElement>('select[name="equipment_13"]')?.value).toBe("4");
  });

  it("is the plain question where nothing is empty", () => {
    const document = dialog({});
    expect(document.querySelector("select, input, fieldset, ol")).toBeNull();
    expect(textOf(document.querySelector("h2"))).toBe("공정을 최종 완료 처리할까요?");
  });
});

describe("the 측정 장비 box", () => {
  function box(picked: number | null): Document {
    return documentOf(
      <MeasuringEquipmentField machines={[SEM, SEM_DOWN]} picked={picked} stored={null} editable busy={false} onPick={() => {}} />,
    );
  }

  it("offers 선택 안 함 and every measuring machine, opening at nothing", () => {
    const document = box(null);
    expect(document.querySelector('select[name="measuredEquipment"]')?.getAttribute("aria-label")).toBe("측정 장비");
    expect(optionsOf(document, "measuredEquipment")).toEqual(["=선택 안 함", "7=SEM 1", "8=SEM 2 · 사용 불가"]);
    expect(document.querySelector(".fact-warn")).toBeNull();
  });

  it("warns with the reason when the picked machine is 사용 불가", () => {
    expect(textOf(box(8).querySelector(".fact-warn"))).toBe("사용 불가 · 필라멘트 교체");
  });
});

describe("a machine's 사용 이력 section", () => {
  const USE: UsageRecord = {
    stepId: 31,
    day: "2026-03-04",
    chipName: "run A3",
    owner: "설계자",
    step: "식각",
    facts: ["CF4 etch"],
    measured: ["식각 시간 182 s"],
    note: null,
    etchLine: null,
  };

  it("says there is none yet when no closed flow names the machine", () => {
    const document = documentOf(<EquipmentUsage records={[]} lang="ko" />);
    expect(textOf(document.querySelector("h2"))).toBe("사용 이력");
    expect(textOf(document.querySelector(".notice"))).toBe("아직 사용 이력이 없습니다.");
    expect(document.querySelector(".record")).toBeNull();
  });

  it("draws one record per use: the day, chip · owner · step, the facts, then the 실측값, and no link", () => {
    const document = documentOf(<EquipmentUsage records={[USE, { ...USE, stepId: 32, facts: [], measured: [] }]} lang="ko" />);
    const records = [...document.querySelectorAll(".record")];
    expect(records).toHaveLength(2);
    expect(textOf(records[0].querySelector(".record-name"))).toBe("2026-03-04");
    expect(textOf(records[0].querySelector(".record-facts"))).toBe("run A3 · 설계자 · 식각");
    expect([...records[0].querySelectorAll(".step-sum")].map(textOf)).toEqual(["CF4 etch", "실측: 식각 시간 182 s"]);
    expect(records[1].querySelectorAll(".step-sum")).toHaveLength(0);
    expect(document.querySelector("a")).toBeNull();
  });

  it("puts the etch's derived line under the 실측값, and the step's 메모 last as quiet text kept whole", () => {
    const memo = "edge looked rough after the strip, re-measured twice on a different stage";
    const document = documentOf(
      <EquipmentUsage records={[{ ...USE, etchLine: "식각률 75 nm/min", note: memo }]} lang="ko" />,
    );
    const record = document.querySelector(".record");
    expect([...(record?.querySelectorAll(".step-sum") ?? [])].map(textOf)).toEqual([
      "CF4 etch",
      "실측: 식각 시간 182 s",
      "식각률 75 nm/min",
      `메모 · ${memo}`,
    ]);
    expect(record?.lastElementChild?.className).toContain("step-memo");
  });

  it("shows a measuring use's 메모 under what it measured", () => {
    const document = documentOf(
      <EquipmentUsage records={[{ ...USE, facts: [], note: "three points across the chip" }]} lang="ko" />,
    );
    expect(textOf(document.querySelector(".step-memo"))).toBe("메모 · three points across the chip");
  });
});
