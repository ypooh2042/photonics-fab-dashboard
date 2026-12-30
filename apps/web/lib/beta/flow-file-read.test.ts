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
      { id: 11, name: "보기.gds", analysis: "ready", layers: ["1/0"] },
      { id: 12, name: "분석중.gds", analysis: "analyzing", layers: [] },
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

  it("names the independent faults of one step together, and not one that waits on another's answer", () => {
    expect(problems(file([{ type: "photolitho", params: { developS: "90", pebC: 90 } }]))).toEqual([
      expect.stringContaining("현상 시간 (s): 정수여야"),
      expect.stringContaining('PEB (°C): "peb": "yes"일 때만'),
    ]);
    // A `peb` nobody can read yet may well turn out to be "yes".
    expect(problems(file([{ type: "photolitho", params: { peb: true, pebC: 90 } }]))).toEqual([
      expect.stringContaining("PEB 여부: 다음 중 하나여야"),
    ]);
    // So may the answer a recipe with a misspelled name would have filled in.
    expect(
      problems(file([{ type: "photolitho", materials: { photo_recipe: "없는 레시피" }, params: { pebC: 90 } }])),
    ).toEqual([expect.stringContaining("포토리소그래피 레시피: ")]);
    expect(
      problems(file([{ type: "custom", params: { quantities: [{ name: "온도", value: "x" }, { name: "온도", prefix: "k" }] } }])),
    ).toEqual([
      expect.stringContaining("숫자여야"),
      expect.stringContaining("같은 파라미터 이름이 두 번"),
      expect.stringContaining("단위를 적을 때만"),
    ]);
  });

  it("refuses a figure in a stage whose box the method or the material does not draw", () => {
    const stage = { metal: "금", thicknessNm: 5 };
    const deposit = (params: object) => file([{ type: "metal_deposition", params }]);
    expect(problems(deposit({ stages: [stage] }))).toEqual([
      '1번째 스텝(금속 증착)\u00a0· 증착 단계 1\u00a0· 목표 두께 (nm): "method": "ebeam" 또는 "sputter"일 때만 적습니다',
    ]);
    expect(problems(deposit({ method: "ebeam", stages: [{ metal: "금", powerW: 100 }] }))[0]).toContain(
      '"method": "sputter"일 때만',
    );
    expect(made(deposit({ method: "ebeam", stages: [stage] })).plan.blocks[0].steps[0].params).toMatchObject({
      stages: [{ thicknessNm: 5 }],
    });
    const lists = listsOf([
      entry("substrate", 1, "보기 기판"),
      entry("resist", 2, "보기 보호제", { details: { coatClass: "protectant" } }),
    ]);
    const coat = file([{ type: "resist_coating", params: { stages: [{ resist: "보기 보호제", thicknessNm: 300 }] } }]);
    expect(problems(coat, lists)).toEqual([expect.stringContaining("보호제를 올리는 단계에는 적지 않는")]);
  });

  it("refuses a number that is another one once read, and half a letter, with what was written", () => {
    const step = (figure: string) =>
      file([{ type: "cleaning", params: { stages: [{ cleaning_chemistry: "보기 용액", temperatureC: "@" }] } }]).replace(
        '"@"',
        figure,
      );
    for (const figure of ["90.00000000000000001", "1.2345678901234567890123", "1e-400", "1e400"]) {
      const read = checkFlowFile(step(figure), LISTS, "ko");
      expect(read).toMatchObject({ ok: false, problems: [{ says: expect.stringContaining("그대로 담을 수 없는"), value: figure }] });
    }
    for (const figure of ["90", "90.0", "90.10", "9e1", "-0", "0.1", "1e-7"]) {
      expect(checkFlowFile(step(figure), LISTS, "ko").ok, figure).toBe(true);
    }
    const half = checkFlowFile(file([{ type: "dicing", note: "A@B" }]).replace("@", "\\ud800"), LISTS, "ko");
    expect(half).toMatchObject({ ok: false, problems: [{ says: expect.stringContaining("깨진 글자"), value: '"A\\ud800B"' }] });
    expect(checkFlowFile(file([{ type: "dicing", note: "😀" }]), LISTS, "ko").ok).toBe(true);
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

  /** The recipe was written while its resist still was one: a box asks what it offers now, whoever filled it. */
  it.each([
    ["photolitho", "photo_recipe", { coatClass: "protectant" }],
    ["photolitho", "photo_recipe", { ebeamResist: true }],
    ["ebeam_litho", "ebeam_recipe", { coatClass: "protectant" }],
    ["ebeam_litho", "ebeam_recipe", { photoResist: true }],
  ] as const)("refuses a material a recipe fills in that a %s would not offer, by both their names", (type, catalog, now) => {
    const lists = (details: Readonly<Record<string, unknown>>) =>
      listsOf([
        entry("resist", 1, "보기 감광제", { labelEn: "Sample resist", details }),
        entry("resist", 2, "다른 감광제"),
        entry(catalog, 3, "보기 노광", { labelEn: "Sample exposure", details: { resist: listedChoice(1), developS: 60 } }),
      ]);
    const named = (materials: object = {}) => file([{ type, materials: { [catalog]: "보기 노광", ...materials } }], { substrate: { typed: "x" } });
    expect(made(named(), lists({})).plan.blocks[0].steps[0].materials.resist).toEqual(listedChoice(1));

    const refused = (lang: "ko" | "en") => checkFlowFile(named(), lists(now), lang);
    expect(refused("ko")).toMatchObject({ ok: false, problems: [{ path: `steps[0].materials.${catalog}`, value: '"보기 노광"' }] });
    const [korean, english] = [refused("ko"), refused("en")].map((read) => (read.ok ? "" : read.problems.map(({ says }) => says).join()));
    expect(korean).toMatch(/레시피 "보기 노광"에서 채우는 레지스트 이름\("보기 감광제"\).*고를 수 있는 이름: "다른 감광제"$/);
    expect(english).toMatch(/"Sample exposure".*"Sample resist"/);

    // One the file writes itself is asked as it always was, and one it empties is not asked.
    const own = (resist: unknown) => made(named({ resist }), lists(now)).plan.blocks[0].steps[0].materials.resist;
    expect(own("다른 감광제")).toEqual(listedChoice(2));
    expect(own({ typed: "새 감광제" })).toEqual(typedChoice("새 감광제"));
    expect(own(null)).toBeUndefined();
    expect(problems(named({ resist: "보기 감광제" }), lists(now))).toEqual([expect.stringContaining("이 스텝에서는 고를 수 없는 이름입니다")]);
  });

  it("takes a protectant off a coating recipe, whose own box offers one", () => {
    const lists = listsOf([
      entry("resist", 1, "보기 보호제", { details: { coatClass: "protectant" } }),
      entry("coating_recipe", 2, "보기 도포", { details: { stages: [{ resist: listedChoice(1), softBakeC: 90 }] } }),
    ]);
    const text = file([{ type: "resist_coating", materials: { coating_recipe: "보기 도포" } }], { substrate: { typed: "x" } });
    expect(made(text, lists).plan.blocks[0].steps[0].params.stages).toEqual([{ resist: listedChoice(1), softBakeC: 90 }]);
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

  it("reads null as empty wherever it is written, over a whole group as over one box", () => {
    const named = { type: "cleaning", materials: { cleaning_recipe: "보기 세정" } };
    expect(firstStep(file([{ ...named, params: null }])).params).toEqual({});
    expect(firstStep(file([{ type: "chip_prep", materials: null }])).materials).toEqual({});
    expect(firstStep(file([{ type: "etch", params: null, equipment: null }]))).toMatchObject({ params: {}, equipmentId: null });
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

  it("says a slot decides, a lone exposure and an unpaired developer, and the names no list has after them", () => {
    const { notices } = made(
      file(
        [
          { type: "chip_prep", params: { chipWidthMm: 20 } },
          { type: "ebeam_litho", materials: { resist: "전자빔 레지스트", developer: "포토 현상액" } },
          { type: "metal_deposition", params: { method: "sputter", stages: [{ metal: "금", powerW: 100 }] } },
        ],
        { ebeam: "commissioned" },
      ),
    );
    expect(notices).toEqual([
      expect.stringContaining("칩 가로 (mm): 전자빔을 의뢰한 플로우라"),
      expect.stringContaining("의뢰 묶음 밖에 있습니다"),
      expect.stringContaining("짝이 아닌 현상액"),
      expect.stringContaining("금속: 목록에 없는 이름이라"),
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

describe("a notice that a value goes in otherwise", () => {
  const solvents = Array.from({ length: 26 }, (_, step) => ({
    type: "cleaning",
    params: { stages: Array.from({ length: 8 }, (_, stage) => ({ cleaning_chemistry: `새 용액 ${step}-${stage}` })) },
  }));

  it("comes first and is never cut, and the names that are cut are counted", () => {
    const read = checkFlowFile(
      file([
        ...solvents,
        { type: "cvd", materials: { film: "두께 정한 박막" }, params: { thicknessNm: 31 } },
        { type: "cleaning", materials: { cleaning_recipe: "보기 세정" }, params: { stages: [{ cleaning_chemistry: "보기 용액" }] } },
      ]),
      LISTS,
      "ko",
    );
    if (!read.ok) throw new Error(JSON.stringify(read.problems));
    expect(read.notices.slice(0, 2).map((notice) => notice.says)).toEqual([
      expect.stringContaining("목록에 정해진 값(300)"),
      expect.stringContaining("레시피 이름 없이"),
    ]);
    expect([read.notices.length, read.more]).toEqual([202, 8]);
  });

  it("is given for every changed value of the longest flow", () => {
    const steps = Array.from({ length: 200 }, () => ({
      type: "cvd",
      materials: { film: "두께 정한 박막" },
      params: { thicknessNm: 31 },
    }));
    const { notices } = made(file([...steps.slice(0, 199), { type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 1 }, { doseUcCm2: 2 }] } }]));
    expect(notices).toHaveLength(201);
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

    const repeated = `{${Array.from({ length: 50 }, () => '"name":"a"').join(",")},"format":"fab-flow","version":1}`;
    // 20 of the 49 repeats are listed, and the rest are in the count.
    expect(checkFlowFile(repeated, LISTS, "ko")).toMatchObject({ ok: false, more: 29 });
  });
});
