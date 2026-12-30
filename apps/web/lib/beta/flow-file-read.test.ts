import { describe, expect, it } from "vitest";
import { listedChoice, typedChoice } from "./choice";
import { MAX_FLOW_FILE_BYTES } from "./flow-file-format";
import { checkFlowFile, type FlowFilePlan } from "./flow-file-read";
import { entry, listsOf } from "./flow-file-testing";
import type { FlowFileLists } from "./flow-file-names";

const LISTS = listsOf(
  [
    entry("substrate", 1, "보기 기판", { labelEn: "Sample substrate" }),
    entry("cleaning_chemistry", 2, "보기 용액", { labelEn: "Sample solvent" }),
    entry("cleaning_recipe", 3, "보기 세정", {
      details: { stages: [{ cleaning_chemistry: listedChoice(2), temperatureC: 80 }] },
    }),
    entry("cleaning_recipe", 4, "거둔 용액 세정", { details: { stages: [{ cleaning_chemistry: listedChoice(999) }] } }),
    entry("resist", 5, "전자빔 레지스트", { details: { ebeamResist: true } }),
    entry("resist", 6, "포토 레지스트", { details: { photoResist: true } }),
    entry("film", 7, "두께 정한 박막", { details: { fixedThicknessNm: 300 } }),
    entry("developer", 8, "포토 현상액", { pairedResistIds: [6 as never] }),
  ],
  {
    machines: {
      etch: [
        { id: 1, name: "식각기", institution: "가 기관", capabilities: { links: {}, method: null, etchable: [] } },
        { id: 2, name: "식각기", institution: "나 기관", capabilities: { links: {}, method: null, etchable: [] } },
      ],
    },
    targetMaterials: ["Si3N4"],
    layouts: [
      { id: 11, name: "보기.gds", ready: true },
      { id: 12, name: "분석중.gds", ready: false },
    ],
    tags: ["Photon"],
  },
);

function file(steps: readonly unknown[], more: Readonly<Record<string, unknown>> = {}): string {
  return JSON.stringify({ format: "fab-flow", version: 1, name: "보기", ebeam: "self_run", substrate: "보기 기판", steps, ...more });
}

function made(text: string, lists: FlowFileLists = LISTS): { plan: FlowFilePlan; notices: readonly string[] } {
  const read = checkFlowFile(text, lists, "ko");
  if (!read.ok) throw new Error(JSON.stringify(read.problems, null, 1));
  return { plan: read.plan, notices: read.notices.map(({ where, says }) => `${where}: ${says}`) };
}

function problems(text: string, lists: FlowFileLists = LISTS): readonly string[] {
  const read = checkFlowFile(text, lists, "ko");
  expect(read.ok).toBe(false);
  return read.ok ? [] : read.problems.map(({ where, says }) => `${where}: ${says}`);
}

const firstStep = (text: string) => made(text).plan.blocks[0].steps[0];

describe("what is said about a file that is wrong", () => {
  it("names the step, the box and the rule, all of them at once", () => {
    const said = problems(
      file([
        { type: "cleaning", params: { stages: [{ temperatureC: "90 °C" }] } },
        { type: "dicing" },
        { type: "ebeam_litho", params: { exposures: [{ doseUcCm2: "이백" }, { doseUcCm2: 20000 }], developS: 1.5 } },
      ]),
    );
    expect(said).toEqual([
      "1번째 스텝(표면 세정)\u00a0· 세정 단계 1\u00a0· 세정 용액: 꼭 적어야 합니다",
      "1번째 스텝(표면 세정)\u00a0· 세정 단계 1\u00a0· 온도 (°C): 숫자여야 합니다 (-200 이상, 1500 이하)",
      "3번째 스텝(전자빔리소그래피)\u00a0· 노광 도즈 1\u00a0· 도즈 (µC/cm²): 숫자여야 합니다 (0보다 큼, 10000 이하)",
      "3번째 스텝(전자빔리소그래피)\u00a0· 노광 도즈 2\u00a0· 도즈 (µC/cm²): 숫자여야 합니다 (0보다 큼, 10000 이하)",
      "3번째 스텝(전자빔리소그래피)\u00a0· 현상 시간 (s): 정수여야 합니다 (0보다 큼, 3600 이하)",
    ]);
  });

  it("carries the path and the value for whoever fixes it", () => {
    const read = checkFlowFile(file([{ type: "cvd", params: { thicknessNm: "두껍게" } }]), LISTS, "ko");
    expect(read).toMatchObject({ ok: false, problems: [{ path: "steps[0].params.thicknessNm", value: '"두껍게"' }] });
  });

  it("counts a commission's steps the way the rail does", () => {
    const body = [{ type: "resist_coating" }, { type: "ebeam_litho" }, { type: "etch", params: { durationS: 0 } }];
    const read = checkFlowFile(file([{ type: "dicing" }, { type: "commission", steps: body }], { ebeam: "commissioned" }), LISTS, "ko");
    expect(read).toMatchObject({
      ok: false,
      problems: [{ where: "4번째 스텝(식각)\u00a0· 식각 시간 (s)", path: "steps[1].steps[2].params.durationS" }],
    });
  });

  it("gives a commission its three numbers while its steps are still wrong", () => {
    const text = file([{ type: "commission", steps: [] }, { type: "polish" }], { ebeam: "commissioned" });
    expect(checkFlowFile(text, LISTS, "ko")).toMatchObject({
      ok: false,
      problems: [
        { where: "1번째 스텝\u00a0· 의뢰 묶음", path: "steps[0].steps", value: "[]" },
        { where: "4번째 스텝\u00a0· 스텝 종류", path: "steps[1].type" },
      ],
    });
  });

  it.each([
    ["[]", "파일 전체: { } 묶음이어야 합니다"],
    ['{"format":"other"}', '형식 이름: "fab-flow"여야 합니다. 이 사이트의 플로우 파일이 아닙니다'],
    ['{"format":"fab-flow","version":2}', "형식 판 번호: 이 사이트는 판 번호 1만 읽습니다"],
    ['{\n"format": "fab-flow",\n}', "2번째 줄: 마지막 항목 뒤에는 쉼표를 쓰지 않습니다"],
    ["", "1번째 줄: 내용이 비어 있습니다"],
  ])("says one thing about a text that is another kind of thing: %s", (text, says) => {
    expect(problems(text)).toEqual([says]);
  });

  it("says what is missing at the top", () => {
    expect(problems('{"format":"fab-flow","version":1}')).toEqual([
      "플로우 이름: 꼭 적어야 합니다",
      "전자빔 노광 방식: 꼭 적어야 합니다",
      "기판: 꼭 적어야 합니다",
      "스텝: 꼭 적어야 합니다",
    ]);
  });

  it("refuses a key it does not know and says where one belongs", () => {
    expect(problems(file([{ type: "cvd", params: { thickness: 300 } }]))[0]).toContain('쓸 수 있는 열쇠: "thicknessNm"');
    expect(problems(file([{ type: "cleaning", params: { temperatureC: 90 } }]))[0]).toContain(
      '이 열쇠는 여기가 아니라 "params.stages[].temperatureC"에 적습니다',
    );
    expect(problems(file([], { id: 3 }))[0]).toContain("여기에 쓸 수 없는 열쇠입니다");
    expect(problems('{"format":"fab-flow","version":1,"name":"a","name":"b"}')[0]).toContain('"name" 열쇠가');
  });

  it("refuses a value whose question was answered the other way", () => {
    expect(problems(file([{ type: "photolitho", params: { pebC: 110 } }]))).toEqual([
      '1번째 스텝(포토리소그래피)\u00a0· PEB (°C): "peb": "yes"일 때만 적습니다',
    ]);
    expect(made(file([{ type: "photolitho", params: { peb: "yes", pebC: 110 } }])).notices).toEqual([]);
  });

  it("refuses a recipe, a machine or a resist that this step's box would not offer, with the ones it does", () => {
    expect(problems(file([{ type: "cleaning", materials: { cleaning_recipe: "지어낸 세정" } }]))[0]).toContain('"보기 세정"');
    expect(problems(file([{ type: "ebeam_litho", materials: { resist: "포토 레지스트" } }]))).toEqual([
      expect.stringMatching(/이 스텝에서는 고를 수 없는 이름입니다. 고를 수 있는 이름: "전자빔 레지스트"$/),
    ]);
    expect(problems(file([{ type: "cleaning", equipment: "세정기" }]))[0]).toContain("장비를 적지 않습니다");
    expect(problems(file([{ type: "etch", equipment: "식각기" }]))[0]).toContain('"식각기 · 가 기관", "식각기 · 나 기관"');
    expect(firstStep(file([{ type: "etch", equipment: "식각기 · 나 기관" }])).equipmentId).toBe(2);
  });

  it("refuses a recipe whose own stage names a withdrawn material", () => {
    expect(problems(file([{ type: "cleaning", materials: { cleaning_recipe: "거둔 용액 세정" } }]))[0]).toContain('"stages"를 직접');
  });

  it.each([
    [[{ type: "resist_coating" }, { type: "etch" }, { type: "ebeam_litho" }]],
    [[{ type: "resist_coating" }, { type: "ebeam_litho" }]],
    [[]],
    ["세 스텝"],
  ])("refuses a commission that is not its three steps in order", (steps) => {
    expect(problems(file([{ type: "commission", steps }], { ebeam: "commissioned" }))).toEqual([
      expect.stringContaining('"resist_coating", "ebeam_litho", "etch" 세 스텝이 이 순서로'),
    ]);
  });

  it("holds a quantity to the rules of its own box", () => {
    const step = (quantities: unknown) => file([{ type: "custom", params: { name: "어닐링", quantities } }]);
    expect(problems(step([{ name: "온도" }, { name: "온도" }]))[0]).toContain("같은 파라미터 이름이 두 번");
    expect(problems(step([{ name: "온도", prefix: "k" }]))[0]).toContain("단위를 적을 때만");
    const micro = made(step([{ name: "깊이", value: 1, unit: "m", prefix: "μ" }])).plan.blocks[0].steps[0];
    expect(micro.params.quantities).toEqual([{ name: "깊이", value: 1, unit: "m", prefix: "µ" }]);
  });
});

describe("what goes in differently from how it was written", () => {
  it("takes either language's name, in any case and spacing", () => {
    expect(made(file([], { substrate: " sample  SUBSTRATE " })).plan.substrate).toEqual(listedChoice(1));
  });

  it("types in a material no list has and says so", () => {
    const { plan, notices } = made(file([{ type: "cleaning", params: { stages: [{ cleaning_chemistry: "새 용액" }] } }]));
    expect(plan.blocks[0].steps[0].params).toEqual({ stages: [{ cleaning_chemistry: typedChoice("새 용액") }] });
    expect(notices).toEqual(["1번째 스텝(표면 세정)\u00a0· 세정 단계 1\u00a0· 세정 용액: 목록에 없는 이름이라 직접 입력으로 들어갑니다"]);
  });

  it("drops the name of a recipe whose values the file changed, and keeps it when they are the same", () => {
    const step = (temperatureC: number) =>
      made(
        file([
          {
            type: "cleaning",
            materials: { cleaning_recipe: "보기 세정" },
            params: { stages: [{ cleaning_chemistry: "Sample solvent", temperatureC }] },
          },
        ]),
      );
    expect(step(80).plan.blocks[0].steps[0].materials).toEqual({ cleaning_recipe: listedChoice(3) });
    expect(step(80).notices).toEqual([]);
    expect(step(95).plan.blocks[0].steps[0].materials).toEqual({});
    expect(step(95).notices[0]).toContain("레시피 이름 없이 값만 들어갑니다: 세정 단계");
  });

  it("leaves a box empty where the file says null, and fills it where it says nothing", () => {
    const named = { type: "cleaning", materials: { cleaning_recipe: "보기 세정" } };
    expect(firstStep(file([named])).params).toEqual({ stages: [{ cleaning_chemistry: listedChoice(2), temperatureC: 80 }] });
    expect(firstStep(file([{ ...named, params: { stages: null } }])).params).toEqual({});
  });

  it("puts a film's fixed thickness in over another", () => {
    const step = (params: object) => made(file([{ type: "cvd", materials: { film: "두께 정한 박막" }, params }]));
    expect(step({}).plan.blocks[0].steps[0].params).toEqual({ thicknessNm: 300 });
    expect(step({ thicknessNm: 500 }).plan.blocks[0].steps[0].params).toEqual({ thicknessNm: 300 });
    expect(step({ thicknessNm: 500 }).notices[0]).toContain("목록에 정해진 값(300)");
  });

  it("gives a prep step the flow's substrate, as adding one does", () => {
    expect(firstStep(file([{ type: "chip_prep" }])).materials).toEqual({ substrate: listedChoice(1) });
  });

  it("says a slot decides, a lone exposure, an unpaired developer and a box the method hides", () => {
    const { notices } = made(
      file(
        [
          { type: "chip_prep", params: { chipWidthMm: 20 } },
          { type: "ebeam_litho", materials: { resist: "전자빔 레지스트", developer: "포토 현상액" } },
          { type: "metal_deposition", params: { method: "ebeam", stages: [{ metal: "금", powerW: 100 }] } },
        ],
        { ebeam: "commissioned" },
      ),
    );
    expect(notices).toEqual([
      expect.stringContaining("칩 가로 (mm): 전자빔을 의뢰한 플로우라"),
      expect.stringContaining("의뢰 묶음 밖에 있습니다"),
      expect.stringContaining("금속: 목록에 없는 이름이라"),
      expect.stringContaining("파워 (W): 이 스텝에서 고른 답으로는"),
      expect.stringContaining("짝이 아닌 현상액"),
    ]);
  });

  it("finds the layout the file names among this designer's, and only says so when it cannot", () => {
    expect(made(file([], { layout: "보기.GDS" })).plan.layoutId).toBe(11);
    for (const layout of ["남의것.gds", "분석중.gds"]) {
      const { plan, notices } = made(file([], { layout }));
      expect([plan.layoutId, notices.length]).toEqual([null, 1]);
    }
  });

  it("spells a tag as this designer already does", () => {
    expect(made(file([], { tags: ["photon", " photon ", "새 과제"] })).plan.tags).toEqual(["Photon", "새 과제"]);
  });
});

describe("a text built to be a nuisance", () => {
  it("does not reach a prototype through a key", () => {
    const text = file([]).replace('"steps":[]', '"steps":[{"type":"cvd","params":{"__proto__":{"thicknessNm":5},"constructor":1}}]');
    const said = problems(text);
    expect(said).toHaveLength(2);
    expect(({} as Record<string, unknown>).thicknessNm).toBeUndefined();
  });

  it("refuses brackets nested past any flow", () => {
    expect(problems(`${"[".repeat(100_000)}${"]".repeat(100_000)}`)).toHaveLength(1);
    expect(problems(file([]).replace('"steps":[]', `"steps":${"[".repeat(50_000)}`))[0]).toContain("너무 깊게");
  });

  it("refuses a text past the size limit before reading it", () => {
    expect(problems(" ".repeat(MAX_FLOW_FILE_BYTES + 1))).toEqual(["파일 전체: 파일은 1\u00a0MB까지 넣을 수 있습니다"]);
    // Counted in bytes: a Korean letter is three.
    expect(problems("가".repeat(MAX_FLOW_FILE_BYTES / 2))[0]).toContain("MB까지");
  });

  it("says how many problems there are and lists a readable number of them", () => {
    const keys = Object.fromEntries(Array.from({ length: 5_000 }, (_, index) => [`k${index}`, "x".repeat(150)]));
    const started = performance.now();
    const read = checkFlowFile(file([], keys), LISTS, "ko");
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(read).toMatchObject({ ok: false, more: 4_800 });
    expect(read.ok ? [] : read.problems).toHaveLength(200);
    expect(JSON.stringify(read).length).toBeLessThan(200_000);
  });
});
