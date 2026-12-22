import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import EquipmentField from "@/app/(beta)/chips/[id]/EquipmentField";
import type { StepChoices } from "./equipment-fit";
import type { MachineView } from "./equipment-pick";
import type { StepType } from "./step-registry";

/** The 장비 box on a flow step's pane, rendered, with jsdom as a library for field-render.test.tsx's reason. */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const OPEN = { links: {}, method: null, etchable: [] } as const;
const RIE: MachineView = { id: 1, name: "RIE 1", institution: "Fab A", unavailableReason: null, capabilities: OPEN };
const DOWN: MachineView = { id: 2, name: "RIE 2", institution: null, unavailableReason: "RF 매칭 불량", capabilities: OPEN };

const NOTHING: StepChoices = { picks: [], method: null, target: null };

function paneFor(
  stepType: StepType,
  picked: number | null,
  machines: readonly MachineView[] = [RIE, DOWN],
  choices: StepChoices = NOTHING,
): Document {
  return documentOf(
    <EquipmentField
      stepType={stepType}
      machines={machines}
      picked={picked}
      stored={null}
      choices={choices}
      optionNames={new Map([
        [11, "SiN"],
        [12, "SiO2"],
        [21, "CF4 etch"],
        [31, "Ti"],
      ])}
      editable
      busy={false}
      onPick={() => {}}
    />,
  );
}

function warningsOf(document: Document): readonly string[] {
  return [...document.querySelectorAll(".fact-warn")].map((line) => line.textContent?.replaceAll("\u00a0", " ") ?? "");
}

function optionsOf(document: Document): readonly string[] {
  return [...document.querySelectorAll('select[name="equipment"] option')].map(
    (option) => `${option.getAttribute("value") ?? ""}=${option.textContent?.replaceAll("\u00a0", " ")}`,
  );
}

describe("the 장비 box", () => {
  it("is drawn on an etch, with 선택 안 함 and every machine of the group", () => {
    const document = paneFor("etch", null);
    expect(document.querySelector('select[name="equipment"]')?.getAttribute("aria-label")).toBe("장비");
    expect(optionsOf(document)).toEqual(["=선택 안 함", "1=RIE 1 · Fab A", "2=RIE 2 · 사용 불가"]);
  });

  it("is not drawn on a cleaning step, a coat or a chip prep", () => {
    for (const stepType of ["cleaning", "resist_coating", "chip_prep"] as const) {
      expect(paneFor(stepType, null).body.innerHTML).toBe("");
    }
  });

  it("warns with the reason when the picked machine is 사용 불가, and says nothing otherwise", () => {
    expect(paneFor("etch", 2).querySelector(".fact-warn")?.textContent?.replaceAll("\u00a0", " ")).toBe("사용 불가 · RF 매칭 불량");
    expect(paneFor("etch", 1).querySelector(".fact-warn")).toBeNull();
  });

  it("warns under the box when the step's recipe is 전용 to another machine, and marks the misfit options", () => {
    const pinning: MachineView = { ...RIE, capabilities: { links: { etch_chemistry: [21] }, method: null, etchable: [] } };
    const open: MachineView = { ...DOWN, unavailableReason: null };
    const choices: StepChoices = {
      picks: [
        { catalogKey: "etch_chemistry", optionId: 21 },
        { catalogKey: "film", optionId: 12 },
      ],
      method: null,
      target: null,
    };

    expect(warningsOf(paneFor("etch", 2, [pinning, open], choices))).toEqual(["이 장비 전용 레시피가 아닙니다"]);
    expect(optionsOf(paneFor("etch", 2, [pinning, open], choices))).toEqual([
      "=선택 안 함",
      "1=RIE 1 · Fab A",
      "2=RIE 2 · 맞지 않음",
    ]);
  });

  it("warns when a CVD step's film is one the machine does not list", () => {
    const listing: MachineView = { ...RIE, capabilities: { links: { film: [11] }, method: null, etchable: [] } };
    const choices: StepChoices = { picks: [{ catalogKey: "film", optionId: 12 }], method: null, target: null };

    expect(warningsOf(paneFor("cvd", 1, [listing], choices))).toEqual(["이 장비가 지원하지 않는 박막: SiO2"]);
  });

  it("warns when the step's method is not the machine's", () => {
    const sputter: MachineView = { ...RIE, capabilities: { links: {}, method: "sputter", etchable: [] } };
    const choices: StepChoices = { picks: [{ catalogKey: "metal", optionId: 31 }], method: "ebeam", target: null };

    expect(warningsOf(paneFor("metal_deposition", 1, [sputter], choices))).toEqual([
      "증착 방식이 다릅니다: 장비 스퍼터 · 레시피 증발 증착 (전자빔·열)",
    ]);
  });

  it("says nothing when the choices fit the picked machine", () => {
    const choices: StepChoices = { picks: [{ catalogKey: "film", optionId: 12 }], method: null, target: null };
    expect(warningsOf(paneFor("etch", 1, [RIE], choices))).toEqual([]);
  });
});
