import { describe, expect, it } from "vitest";
import { listedChoice, typedChoice, type Choice } from "./choice";
import { machineName, type FlowFileLists, type FlowFileMachine } from "./flow-file-names";
import { checkFlowFile } from "./flow-file-read";
import { entry, listsOf } from "./flow-file-testing";
import { writeFlowFile, type WrittenStep } from "./flow-file-write";
import type { CatalogOption, CatalogOptionId } from "./step-registry";

/** A name goes out only as a spelling that comes back as the same thing, and comes in only where it means one. */

function machine(id: number, name: string, institution: string | null): FlowFileMachine {
  return { id, name, institution, capabilities: { links: {}, method: null, etchable: [] } };
}

function file(steps: readonly unknown[], more: object = {}): string {
  return JSON.stringify({ format: "fab-flow", version: 1, name: "보기", ebeam: "self_run", substrate: "없는 기판", steps, ...more });
}

function read(text: string, lists: FlowFileLists) {
  const answer = checkFlowFile(text, lists, "ko");
  return {
    problems: answer.ok ? [] : answer.problems.map((problem) => problem.says),
    notices: answer.ok ? answer.notices.map((notice) => notice.says) : [],
    steps: answer.ok ? answer.plan.blocks.flatMap((block) => block.steps) : [],
    substrate: answer.ok ? answer.plan.substrate : null,
  };
}

function step(stepType: WrittenStep["stepType"], held: Partial<WrittenStep>): WrittenStep {
  return { stepType, commissionId: null, note: null, params: {}, materials: {}, equipmentId: null, ...held };
}

function written(
  steps: readonly WrittenStep[],
  lists: FlowFileLists,
  { lang = "ko", substrate = typedChoice("없는 기판"), gone = [] }: {
    lang?: "ko" | "en";
    substrate?: Choice | null;
    gone?: readonly CatalogOption[];
  } = {},
) {
  const flow = { name: "보기", ebeamMode: "self_run" as const, substrate, layoutName: null, tags: [], steps };
  return writeFlowFile(flow, lists, new Map(gone.map((option) => [option.id as CatalogOptionId, option])), lang);
}

describe("a machine", () => {
  /** The third one's own name is what the first is written as with its institution. */
  const machines = [machine(1, "Tool0", "Lab"), machine(2, "Tool0", "LabB"), machine(3, "Tool0 · Lab", "LabC")];
  const lists = listsOf([], { machines: { etch: machines } });

  it("goes out only as a spelling that is it alone", () => {
    expect(machines.map((one) => machineName(one, machines))).toEqual([null, "Tool0 · LabB", "Tool0 · Lab · LabC"]);
    const { text, notices } = written(machines.map(({ id }) => step("etch", { equipmentId: id })), lists);
    expect(read(text, lists).steps.map((one) => one.equipmentId)).toEqual([null, 2, 3]);
    expect(notices).toMatchObject([{ where: expect.stringContaining("1번째 스텝(식각)"), value: '"Tool0 · Lab"' }]);
  });

  it("is asked about where a name is two of them, with a spelling for each that has one", () => {
    const [says] = read(file([{ type: "etch", equipment: "Tool0 · Lab" }]), lists).problems;
    expect(says).toContain('하나만 가리키는 이름: "Tool0 · Lab · LabC"');
    expect(says).toContain('이름만으로는 고를 수 없는 것: "Tool0 · Lab"');
  });

  it("is told apart by case where that is all there is", () => {
    const two = [machine(1, "Etcher", null), machine(2, "ETCHER", null)];
    const both = listsOf([], { machines: { etch: two } });
    expect(two.map((one) => machineName(one, two))).toEqual(["Etcher", "ETCHER"]);
    expect(read(file([{ type: "etch", equipment: "ETCHER" }]), both).steps[0].equipmentId).toBe(2);
    expect(read(file([{ type: "etch", equipment: "etcher" }]), both).problems).toHaveLength(1);
  });
});

describe("a name that is one entry's Korean and another's English", () => {
  const lists = listsOf([
    entry("film", 1, "처음", { labelEn: "Fusion", details: { fixedThicknessNm: 20 } }),
    entry("film", 2, "Fusion", { labelEn: "Second", details: { fixedThicknessNm: 88 } }),
  ]);

  it("is asked about and never picked between", () => {
    const { problems } = read(file([{ type: "cvd", materials: { film: "Fusion" } }]), lists);
    expect(problems).toEqual([expect.stringMatching(/둘 이상을 가리키는 이름.*"처음" \(Fusion\), "Second" \(Fusion\)/)]);
  });

  it.each(["ko", "en"] as const)("goes out as the other language's name (%s)", (lang) => {
    const steps = [1, 2].map((id) => step("cvd", { materials: { film: listedChoice(id) as never }, params: {} }));
    const { text, notices } = written(steps, lists, { lang });
    expect(read(text, lists).steps.map((one) => one.materials.film)).toEqual([listedChoice(1), listedChoice(2)]);
    expect(notices).toEqual([]);
  });

  it("goes out as typed, or not at all for a recipe, where neither language's is its alone, and says so", () => {
    const crossed = listsOf([
      entry("metal", 1, "금"),
      entry("metal", 2, "다른 금속", { labelEn: "금" }),
      entry("photo_recipe", 3, "보기 포토"),
      entry("photo_recipe", 4, "다른 포토", { labelEn: "보기 포토" }),
    ]);
    const { text, notices } = written(
      [
        step("metal_deposition", { params: { method: "ebeam", stages: [{ metal: listedChoice(1), thicknessNm: 5 }] } }),
        step("photolitho", { materials: { photo_recipe: listedChoice(3) }, params: { developS: 30 } }),
      ],
      crossed,
    );
    const { steps } = read(text, crossed);
    expect(steps[0].params).toMatchObject({ stages: [{ metal: typedChoice("금"), thicknessNm: 5 }] });
    expect(steps[1]).toMatchObject({ materials: {}, params: { developS: 30 } });
    expect(notices.map((notice) => notice.says)).toEqual([
      expect.stringContaining("직접 입력으로 적었습니다"),
      expect.stringContaining("레시피 이름을 적지 못했습니다"),
    ]);
  });
});

describe("a typed name the list has too", () => {
  const fixed = entry("film", 1, "고정", { details: { fixedThicknessNm: 77 } });
  const lists = listsOf([fixed, entry("substrate", 2, "보기 기판"), entry("photo_recipe", 3, "보기 포토")]);

  it("comes back typed, with the thickness it had and with none", () => {
    const film = typedChoice("고정");
    const steps = [step("cvd", { materials: { film } }), step("cvd", { materials: { film }, params: { thicknessNm: 31 } })];
    const { text } = written(steps, lists, { substrate: typedChoice("보기 기판") });
    expect(JSON.parse(text)).toMatchObject({ substrate: { typed: "보기 기판" }, steps: [{ materials: { film: { typed: "고정" } } }, {}] });
    const back = read(text, lists);
    expect(back.substrate).toEqual(typedChoice("보기 기판"));
    expect(back.steps.map(({ materials, params }) => [materials.film, params])).toEqual([
      [film, {}],
      [film, { thicknessNm: 31 }],
    ]);
  });

  it("is written as typed where no list has it either, and is still that once a list does", () => {
    const film = typedChoice("새 막");
    const steps = [step("cvd", { materials: { film } }), step("cvd", { materials: { film }, params: { thicknessNm: 31 } })];
    const { text } = written(steps, lists);
    expect(JSON.parse(text)).toMatchObject({ substrate: { typed: "없는 기판" }, steps: [{ materials: { film: { typed: "새 막" } } }, {}] });
    // Its own words say so, so there is nothing to point out.
    expect(read(text, lists).notices).toEqual([]);
    const later = listsOf([entry("film", 7, "새 막", { details: { fixedThicknessNm: 88 } })]);
    expect(read(text, later).steps.map(({ materials, params }) => [materials.film, params])).toEqual([
      [film, {}],
      [film, { thicknessNm: 31 }],
    ]);
  });

  it("is pointed out where the file has it as plain text, which goes in all the same", () => {
    const back = read(file([{ type: "cvd", materials: { film: "새 막" } }], { substrate: { typed: "없는 기판" } }), lists);
    expect(back.steps[0].materials.film).toEqual(typedChoice("새 막"));
    expect(back.notices).toEqual([expect.stringContaining("목록에 없는 이름이라")]);
  });

  it("is what a withdrawn entry goes out as once another has taken its name", () => {
    const gone = entry("film", 9, "고정");
    const { text } = written([step("cvd", { materials: { film: listedChoice(9) as never } })], lists, { gone: [gone] });
    expect(read(text, lists).steps[0]).toMatchObject({ materials: { film: typedChoice("고정") }, params: {} });
  });

  it("is taken only where a box takes one, and holds a name and nothing else", () => {
    const photo = (photo_recipe: unknown) => file([{ type: "photolitho", materials: { photo_recipe } }]);
    expect(read(photo({ typed: "보기 포토" }), lists).problems).toEqual([expect.stringContaining("직접 입력을 받지 않는")]);
    const film = (value: unknown) => read(file([{ type: "cvd", materials: { film: value } }]), lists);
    expect(film({ typed: " " }).problems).toHaveLength(1);
    expect(film({ typed: null }).problems).toEqual(["꼭 적어야 합니다"]);
    expect(film({ typed: "가".repeat(65) }).problems[0]).toContain("64자까지");
    expect(film({ typed: "새 막", thicknessNm: 5 }).problems[0]).toContain("쓸 수 없는 열쇠");
    expect(film({ name: "새 막" }).problems[0]).toContain("이름을 적은 글이어야");
    expect(film({ typed: "고정" }).notices).toContainEqual(
      expect.stringContaining("목록에 같은 이름이 있지만"),
    );
  });
});

describe("the substrate at the top of a file", () => {
  it("is the prep step's where the flow has none", () => {
    const lists = listsOf([entry("substrate", 1, "보기 기판")]);
    const steps = [step("chip_prep", { materials: { substrate: listedChoice(1) as never } }), step("chip_prep", {})];
    const { text } = written(steps, lists, { substrate: null });
    const back = read(text, lists);
    expect(back.substrate).toEqual(listedChoice(1));
    expect(back.steps.map((one) => one.materials)).toEqual([{ substrate: listedChoice(1) }, {}]);
  });
});

it("says so when the flow is too large to go back in even without its line breaks", () => {
  const { notices } = written(Array.from({ length: 200 }, () => step("dicing", { note: "가".repeat(2_000) })), listsOf());
  expect(notices).toMatchObject([{ where: "파일 전체", says: expect.stringContaining("다시 넣을 수 없는") }]);
});

describe("a material the lab has withdrawn", () => {
  const coat = (id: number) =>
    step("resist_coating", { params: { stages: [{ resist: listedChoice(id), rpm: 3311, thicknessNm: 543 }], dehydrationBake: "no", rfAshing: "no" } });
  const stagesOf = (text: string) => JSON.parse(text).steps[0].params.stages;

  it("keeps hidden what its own kind hides, as the editor does", () => {
    const protectant = entry("resist", 9, "보기 보호제", { details: { coatClass: "protectant" } });
    const resist = entry("resist", 9, "보기 레지스트");
    const listed = written([coat(9)], listsOf([protectant])).text;
    expect(stagesOf(listed)).toEqual([{ resist: "보기 보호제", rpm: 3311 }]);
    expect(stagesOf(written([coat(9)], listsOf(), { gone: [protectant] }).text)).toEqual(stagesOf(listed));
    expect(stagesOf(written([coat(9)], listsOf(), { gone: [resist] }).text)).toEqual([{ resist: "보기 레지스트", rpm: 3311, thicknessNm: 543 }]);
  });

  it("fixes what the editor still has it fix: a substrate's thickness, and not a film's", () => {
    const substrate = entry("substrate", 8, "보기 기판", { details: { subThicknessUm: 525 } });
    const film = entry("film", 9, "고정", { details: { fixedThicknessNm: 77 } });
    const { text } = written(
      [step("chip_prep", { materials: { substrate: listedChoice(8) } }), step("cvd", { materials: { film: listedChoice(9) } })],
      listsOf(),
      { gone: [substrate, film] },
    );
    expect(JSON.parse(text).steps).toEqual([
      { type: "chip_prep", materials: { substrate: "보기 기판" }, params: { substrateThicknessUm: 525 } },
      { type: "cvd", materials: { film: "고정" } },
    ]);
  });
});
