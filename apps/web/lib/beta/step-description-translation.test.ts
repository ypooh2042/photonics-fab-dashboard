import { describe, expect, it } from "vitest";
import { parseStepDescription, type DescribedStepType } from "./step-description-markup";
import { typesetTex } from "./step-description-math";
import {
  danglingEnglishAnchors,
  outlineMismatches,
  strayHangul,
  type TranslatedDocument,
} from "./step-description-translation";

const KOREAN = `# 칩 준비 — 상세 설명 초안

> 공통 머리말과 표시 규약은 \`docs/step-descriptions.md\`에 있습니다.

## 이 공정이 하는 일

웨이퍼를 자릅니다. 자세한 것은 [세정](ref:cleaning#아세톤) 을 보세요.

### 기판

[[발주서_양식.xlsx|양식 내려받기]]

## 참고: 22 mm인 이유

$$t_{\\text{dwell}} = 1$$

## 구현 메모 — 독자에게 안 갑니다

### 남는 것
`;

const ENGLISH = `# Chip preparation in detail

> 공통 머리말과 표시 규약은 \`docs/step-descriptions.md\`에 있습니다.

## What this process does

You cut the wafer. See [cleaning](ref:cleaning#Acetone) for more.

### Substrates

[[발주서_양식.xlsx|Download the form]]

## Note: why 22 mm

$$t_{\\text{dwell}} = 1$$

## 구현 메모 — 독자에게 안 갑니다

### 남는 것
`;

const CLEANING_EN = `# Cleaning

## Acetone

Rinse with acetone.
`;

const KO_FILE = "docs/chip_prep/step-descriptions.md";
const EN_FILE = "docs/chip_prep/step-descriptions.en.md";

function translated(stepType: DescribedStepType, file: string, markdown: string): TranslatedDocument {
  return { file, markdown, description: parseStepDescription(markdown, stepType, typesetTex, "en") };
}

const korean = { file: KO_FILE, markdown: KOREAN };

describe("a clean translation", () => {
  it("passes all three checks", () => {
    const english = translated("chip_prep", EN_FILE, ENGLISH);
    expect(outlineMismatches(english, korean)).toEqual([]);
    expect(strayHangul(english)).toEqual([]);
    expect(
      danglingEnglishAnchors(
        new Map([
          ["chip_prep", english],
          ["cleaning", translated("cleaning", "docs/cleaning/step-descriptions.en.md", CLEANING_EN)],
        ]),
        new Map(),
      ),
    ).toEqual([]);
  });
});

describe("what a translation can get wrong", () => {
  it("names the file and line of an anchor that lands on no English heading", () => {
    const english = translated("chip_prep", EN_FILE, ENGLISH.replace("#Acetone", "#Acetone rinse"));
    const cleaning = translated("cleaning", "docs/cleaning/step-descriptions.en.md", CLEANING_EN);
    const found = danglingEnglishAnchors(new Map([["chip_prep", english], ["cleaning", cleaning]]), new Map());
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${EN_FILE}:7:`);
    expect(found[0]).toContain("/steps/cleaning#Acetone-rinse");
  });

  it("resolves an anchor into a type with no translation against its Korean document", () => {
    const english = translated("chip_prep", EN_FILE, ENGLISH.replace("#Acetone", "#아세톤"));
    const cleaningKo = parseStepDescription("# 세정\n\n## 아세톤\n\n씻습니다.\n", "cleaning", typesetTex);
    expect(danglingEnglishAnchors(new Map([["chip_prep", english]]), new Map([["cleaning", cleaningKo]]))).toEqual(
      [],
    );
  });

  it("names the file and line where the outline leaves the Korean", () => {
    const dropped = ENGLISH.replace("### Substrates\n", "");
    const found = outlineMismatches(translated("chip_prep", EN_FILE, dropped), korean);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${EN_FILE}:12:`);
    expect(found[0]).toContain(`${KO_FILE}:9`);
  });

  it("names a heading the translation adds past the end of the Korean", () => {
    const added = ENGLISH.replace("## 구현 메모", "### An extra one\n\n## 구현 메모");
    const found = outlineMismatches(translated("chip_prep", EN_FILE, added), korean);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${EN_FILE}:17:`);
  });

  it("names the file and line of a paragraph left in Korean", () => {
    const stray = ENGLISH.replace("You cut the wafer.", "웨이퍼를 자릅니다.");
    const found = strayHangul(translated("chip_prep", EN_FILE, stray));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(`${EN_FILE}:7:`);
  });

  it("leaves the Korean authoring marks and a file name alone", () => {
    const markdown = [
      "# T",
      "",
      "> 공통 머리말과 표시 규약은 `docs/step-descriptions.md`에 있습니다.",
      "",
      "**[검수]** The tool reads the mark.",
      "",
      "### 사용 가능한 레지스트",
      "",
      "> 관리자가 등록한 레지스트 목록이 들어갑니다.",
      "",
      "⬜ 아직 못 채운 자리입니다.",
      "",
      "![[그림 1.png|600]]",
      "",
      "[[양식.xlsx]]",
      "",
      "Pick `Data외각기준` on the supplier's form.",
      "",
      "## 구현 메모 — 독자에게 안 갑니다",
      "",
      "한국어로 남습니다.",
    ].join("\n");
    expect(strayHangul({ file: EN_FILE, markdown })).toEqual([]);
  });

  it("reads Hangul inside a formula's text as untranslated", () => {
    const markdown = "# T\n\n$$d_{\\text{막}} = 1$$\n";
    expect(strayHangul({ file: EN_FILE, markdown })[0]).toContain(`${EN_FILE}:3:`);
  });

  it("reads Hangul in a download's label as untranslated", () => {
    const stray = ENGLISH.replace("Download the form", "양식 내려받기");
    expect(strayHangul(translated("chip_prep", EN_FILE, stray))[0]).toContain(`${EN_FILE}:11:`);
  });
});
