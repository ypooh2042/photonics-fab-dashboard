import { describe, expect, it } from "vitest";
import { listedChoice, typedChoice } from "./choice";
import { flowFilePreview } from "./flow-file-preview";
import { checkFlowFile } from "./flow-file-read";
import { layersNotDrawn } from "./flow-file-report";
import { entry, listsOf } from "./flow-file-testing";
import { writeFlowFile } from "./flow-file-write";

/** Which layers a dose of a flow file writes, and what is said of them before the flow is made. */

const LISTS = listsOf([
  entry("substrate", 9, "보기 기판"),
  entry("developer", 1, "보기 현상액"),
  entry("photo_recipe", 2, "보기 포토", { details: { developer: listedChoice(1), developS: 60, peb: "yes", pebC: 110 } }),
  entry("film", 3, "두께 정한 박막", { details: { fixedThicknessNm: 300 } }),
]);

function check(steps: readonly unknown[]) {
  const text = JSON.stringify({ format: "fab-flow", version: 1, name: "보기", ebeam: "self_run", substrate: "보기 기판", steps });
  return checkFlowFile(text, LISTS, "ko");
}

function problems(steps: readonly unknown[]): readonly string[] {
  const read = check(steps);
  return read.ok ? [] : read.problems.map(({ path, says, value }) => `${path} ${value}: ${says}`);
}

function made(steps: readonly unknown[]) {
  const read = check(steps);
  if (!read.ok) throw new Error(JSON.stringify(read.problems));
  return { plan: read.plan, notices: read.notices, preview: flowFilePreview(read.plan, LISTS, "ko") };
}

const doses = (...exposures: readonly unknown[]) => [{ type: "ebeam_litho", params: { exposures } }];

describe("the layers of one exposure", () => {
  it("are refused where the editor would not send them: twice in a dose, or a field block", () => {
    expect(problems(doses({ doseUcCm2: 180, layers: ["1/0", "1/0", "100/0"] }))).toEqual([
      'steps[0].params.exposures[0].layers[1] "1/0": 한 번의 노광에 같은 레이어를 두 번 적었습니다. 하나만 남깁니다',
      'steps[0].params.exposures[0].layers[2] "100/0": 필드 블록 레이어라 노광할 수 없습니다',
    ]);
    expect(problems([{ type: "photolitho", params: { exposedLayers: ["100/0"] } }])).toHaveLength(1);
  });

  it("may be the marker, and may be in another dose too", () => {
    expect(problems(doses({ doseUcCm2: 1, layers: ["1/0", "99/0"] }, { doseUcCm2: 2, layers: ["1/0"] }))).toEqual([]);
  });

  it("say their range, and that an empty list is not the way to choose none", () => {
    expect(problems(doses({ doseUcCm2: 1, layers: ["256/0"] }))[0]).toContain("두 수 모두 0~255");
    expect(problems(doses({ doseUcCm2: 1, layers: [] }))[0]).toContain("전체 패턴 레이어에 쏩니다");
  });
});

describe("the preview", () => {
  it("says a dose with no layers is on all of them, and warns where there are several doses", () => {
    const one = made(doses({ doseUcCm2: 101 }));
    expect(one.preview.steps[0].planned.join()).toMatch(/101.*전체\s레이어/);
    expect(one.notices).toEqual([]);
    const two = made(doses({ doseUcCm2: 101, layers: ["1/0"] }, { doseUcCm2: 250, layers: null }));
    expect(two.notices.map(({ path, says }) => [path, says])).toEqual([
      ["steps[0].params.exposures[1]", expect.stringContaining("다른 도즈에 적은 레이어에도")],
    ]);
  });

  it("lists every layer named, which is held against the layout chosen", () => {
    const { preview } = made([
      ...doses({ doseUcCm2: 1, layers: ["1/0", "3/0"] }),
      { type: "photolitho", params: { exposedLayers: ["2/0"] } },
    ]);
    const layout = { id: 1, name: "보기.gds", analysis: "ready" as const, layers: ["1/0"] };
    expect(layersNotDrawn(preview.layers, layout)).toEqual([
      "1번째 스텝(전자빔리소그래피)\u00a0· 노광 도즈 1: 3/0",
      "2번째 스텝(포토리소그래피): 2/0",
    ]);
    expect(layersNotDrawn(preview.layers, undefined)).toEqual([]);
  });

  it("says which boxes the recipe filled and which the film fixes", () => {
    const { preview } = made([
      { type: "photolitho", materials: { photo_recipe: "보기 포토" }, params: { pebC: 110 } },
      { type: "cvd", materials: { film: "두께 정한 박막" } },
      { type: "cvd", materials: { film: "두께 정한 박막" }, params: { thicknessNm: 300 } },
    ]);
    expect(preview.steps.map((step) => step.planned.filter((line) => /채운 칸|정한 값/.test(line)))).toEqual([
      ["레시피에서 채운 칸: 현상액, PEB 여부, 현상 시간 (s)"],
      ["목록이 정한 값: 두께 (nm)"],
      ["목록이 정한 값: 두께 (nm)"],
    ]);
  });
});

describe("a stored dose going out", () => {
  const layer = (number: number) => ({ layer: number, datatype: 0 });

  it("loses what no beam writes, and keeps it where losing it would make the dose one on every layer", () => {
    const exposures = [
      { doseUcCm2: 1, layers: [layer(1), layer(1), layer(100)] },
      { doseUcCm2: 2, layers: [layer(100)] },
      { doseUcCm2: 3 },
    ];
    const step = { stepType: "ebeam_litho" as const, commissionId: null, note: null, params: { exposures }, materials: {}, equipmentId: null };
    const flow = { name: "보기", ebeamMode: "self_run" as const, substrate: typedChoice("기판"), layoutName: null, tags: [], steps: [step] };
    const { text } = writeFlowFile(flow, LISTS, new Map(), "ko");
    expect(JSON.parse(text).steps[0].params.exposures).toEqual([
      { doseUcCm2: 1, layers: ["1/0"] },
      { doseUcCm2: 2, layers: ["100/0"] },
      { doseUcCm2: 3 },
    ]);
  });
});
