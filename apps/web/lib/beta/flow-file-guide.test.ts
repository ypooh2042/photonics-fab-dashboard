import { describe, expect, it } from "vitest";
import { translate } from "@/lib/i18n";
import { exampleFlowFile } from "./flow-file-example";
import { conditionsOf, paramEntriesOf, placedEntriesOf } from "./flow-file-format";
import { flowFileGuide } from "./flow-file-guide";
import { checkFlowFile } from "./flow-file-read";
import { entry, listsOf } from "./flow-file-testing";
import { CATALOG_KEYS, STEP_TYPES, catalogsOf, paramKeysOf } from "./step-registry";

const LANGS = ["ko", "en"] as const;

describe("the table the reader, the writer and the guide share", () => {
  it("has every parameter of every step type, each with a name in both languages", () => {
    for (const stepType of STEP_TYPES) {
      expect(paramEntriesOf(stepType).map((one) => one.key)).toEqual(paramKeysOf(stepType));
      for (const { path, entry: held } of placedEntriesOf(stepType)) {
        for (const lang of LANGS) expect(translate(held.label, lang), path).toMatch(/\S/);
      }
    }
  });

  it("finds what each gated box waits for", () => {
    expect(conditionsOf("photolitho", { param: "pebC" })).toEqual([{ key: "peb", values: ["yes"] }]);
    expect(conditionsOf("etch", { param: "hardBakeC" })).toEqual([
      { key: "maskType", values: ["resist"] },
      { key: "hardBake", values: ["yes"] },
    ]);
    expect(conditionsOf("etch", { material: "film" })).toEqual([{ key: "maskType", values: ["hardmask"] }]);
    expect(conditionsOf("etch", { param: "durationS" })).toEqual([]);
  });
});

describe("the guide", () => {
  const every = CATALOG_KEYS.map((key, index) =>
    entry(key, index + 1, `보기 ${key}`, { labelEn: `Sample ${key}`, details: key === "film" ? { hardMask: true } : {} }),
  );
  const lists = listsOf(every, {
    machines: {
      cvd: [{ id: 1, name: "보기 증착기", institution: null, capabilities: { links: {}, method: null, etchable: [] } }],
    },
    targetMaterials: ["Si3N4"],
  });

  it.each(LANGS)("documents every key and lists every name on offer (%s)", (lang) => {
    const guide = flowFileGuide(lists, lang, "2026-01-01");
    for (const stepType of STEP_TYPES) {
      expect(guide).toContain(`### \`${stepType}\``);
      for (const { path } of placedEntriesOf(stepType)) expect(guide).toContain(`| \`${path}\` |`);
      for (const catalog of catalogsOf(stepType)) {
        expect(guide).toContain(`\`materials.${catalog}\``);
        expect(guide).toContain(`"${lang === "ko" ? "보기" : "Sample"} ${catalog}"`);
      }
    }
    expect(guide).toContain('"보기 증착기"');
    expect(guide).toContain('"Si3N4"');
    expect(guide).toContain("2026-01-01");
    expect(guide).not.toMatch(/\{(max|date|version|letters|names)\}|undefined|NaN/);
  });

  it("holds the example whole, which reads as it stands in the document", () => {
    const guide = flowFileGuide(lists, "ko", "2026-01-01");
    const blocks = [...guide.matchAll(/```json\n[\s\S]*?\n```/g)].map(([block]) => block);
    expect(checkFlowFile(blocks.at(-1) ?? "", lists, "ko").ok).toBe(true);
  });
});

describe("the example", () => {
  /** A catalog that holds every name the example uses, each on an entry its step would not offer. */
  const awkward = listsOf([
    entry("substrate", 1, "다른 기판"),
    entry("film", 2, "예시 막", { details: { fixedThicknessNm: 10 } }),
    entry("etch_chemistry", 3, "다른 조건", { details: { etches: "Si" } }),
    entry("cleaning_recipe", 4, "다른 세정"),
  ]);

  it.each([
    ["ko", "nothing on any list", listsOf()],
    ["en", "nothing on any list", listsOf()],
    ["ko", "other names on the lists", awkward],
    ["en", "other names on the lists", awkward],
  ] as const)("goes in without a problem in %s with %s", (lang, _what, lists) => {
    const read = checkFlowFile(exampleFlowFile(lang), lists, lang);
    expect(read).toMatchObject({ ok: true });
    expect(read.ok && read.plan.blocks.some((block) => block.commission)).toBe(true);
  });
});
