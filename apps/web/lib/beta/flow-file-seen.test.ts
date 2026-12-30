import { describe, expect, it } from "vitest";
import type { Lang } from "@/lib/i18n";
import { listedChoice, typedChoice } from "./choice";
import { planFingerprint } from "./flow-file-fingerprint";
import type { FlowFileLists } from "./flow-file-names";
import { flowFilePreview } from "./flow-file-preview";
import { checkFlowFile, type FlowFilePlan } from "./flow-file-read";
import { entry, fullSteps, listsOf } from "./flow-file-testing";
import { writeFlowFile } from "./flow-file-write";
import { CATALOG_KEYS, type CatalogKey, type CatalogOption } from "./step-registry";

/**
 * 미리 보기는 저장될 것을 전부 보여 주고, 지문은 미리 보기가 보여 준 것을 전부
 * 담습니다. The coordinator's two rules, each swept over everything a flow can
 * hold as well as shown on the cases that broke it.
 */

function read(steps: readonly unknown[], lists: FlowFileLists, { lang = "ko", ...more }: { lang?: Lang } & Readonly<Record<string, unknown>> = {}) {
  const text = JSON.stringify({ format: "fab-flow", version: 1, name: "보기", ebeam: "self_run", substrate: "보기 기판", steps, ...more });
  const answer = checkFlowFile(text, lists, lang);
  if (!answer.ok) throw new Error(JSON.stringify(answer.problems, null, 1));
  return {
    plan: answer.plan,
    notices: answer.notices.map(({ path, says }) => [path, says]),
    preview: flowFilePreview(answer.plan, lists, lang),
    steps: answer.plan.blocks.flatMap((block) => block.steps),
    fingerprint: planFingerprint(answer, lists),
  };
}

const plain = (text: string) => text.replaceAll("\u00a0", " ");

describe("a box the list fixes", () => {
  const lists = (film = 77, substrate = 525) =>
    listsOf([
      entry("film", 1, "고정", { details: { fixedThicknessNm: film } }),
      entry("film", 2, "자유"),
      entry("substrate", 3, "보기 기판", { details: { subThicknessUm: substrate } }),
    ]);
  const cvd = (params?: unknown) => ({ type: "cvd", materials: { film: "고정" }, ...(params === undefined ? {} : { params }) });
  const emptied = (value: number) => expect.stringMatching(new RegExp(`비울 수 없는 칸.*${value}`));

  it.each([
    ["left out", cvd(), []],
    ["empty with the whole group", cvd(null), [["steps[0].params.thicknessNm", emptied(77)]]],
    ["empty", cvd({ thicknessNm: null }), [["steps[0].params.thicknessNm", emptied(77)]]],
    ["another figure", cvd({ thicknessNm: 31 }), [["steps[0].params.thicknessNm", expect.stringContaining("정해진 값(77)")]]],
    ["the same figure", cvd({ thicknessNm: 77 }), []],
  ])("is in the plan and in the preview where the file has it %s", (_what, step, notices) => {
    const made = read([step], lists());
    expect(made.steps[0].params).toEqual({ thicknessNm: 77 });
    expect(plain(made.preview.steps[0].planned.join("\n"))).toContain("두께 77 nm");
    expect(made.preview.steps[0].planned).toContain("목록이 정한 값: 두께 (nm)");
    expect(made.notices).toEqual(notices);
  });

  it("is a prep step's thickness too, by the flow's substrate and by its own", () => {
    for (const step of [{ type: "chip_prep" }, { type: "chip_prep", materials: { substrate: "보기 기판" } }]) {
      const made = read([step], lists());
      expect(made.steps[0].params).toEqual({ substrateThicknessUm: 525 });
      expect(plain(made.preview.steps[0].planned.join("\n"))).toContain("525 µm");
      expect(made.preview.steps[0].planned.join("\n")).toContain("목록이 정한 값: ");
      expect(made.notices).toEqual([]);
    }
    const emptiedPrep = read([{ type: "chip_prep", params: { substrateThicknessUm: null } }], lists());
    expect(emptiedPrep.steps[0].params).toEqual({ substrateThicknessUm: 525 });
    expect(emptiedPrep.notices).toEqual([["steps[0].params.substrateThicknessUm", emptied(525)]]);
  });

  it("is nobody's but the designer's where the list fixes nothing", () => {
    const own = read(
      [
        { type: "cvd", materials: { film: "자유" }, params: { thicknessNm: null } },
        { type: "cvd", materials: { film: { typed: "고정" } } },
        { type: "chip_prep", materials: { substrate: null } },
      ],
      lists(),
    );
    expect(own.steps.map((step) => step.params)).toEqual([{}, {}, {}]);
    expect(JSON.stringify(own.preview)).not.toContain("목록이 정한 값");
  });

  it("leaves a commissioned chip's size to the slot, written or not", () => {
    const commissioned = (params: unknown) =>
      read([{ type: "chip_prep", params }], lists(), { ebeam: "commissioned" }).steps[0].params;
    expect(commissioned({ chipWidthMm: null })).toEqual({ substrateThicknessUm: 525 });
    expect(commissioned({ chipWidthMm: 20, chipHeightMm: 20 })).toEqual({ chipWidthMm: 20, chipHeightMm: 20, substrateThicknessUm: 525 });
  });

  it("makes another plan once the list fixes it at another figure", () => {
    for (const step of [cvd(), cvd({ thicknessNm: null }), { type: "chip_prep" }]) {
      const [before, after] = [lists(), lists(144, 725)].map((held) => read([step], held));
      expect(after.fingerprint).not.toBe(before.fingerprint);
    }
  });

  it("is written as the screen shows it, so what comes back is the same and nothing is said", () => {
    const step = (params: Readonly<Record<string, unknown>>) => ({
      stepType: "cvd" as const, commissionId: null, note: null, params, materials: { film: listedChoice(1) }, equipmentId: null,
    });
    const flow = { name: "보기", ebeamMode: "self_run" as const, substrate: listedChoice(3), layoutName: null, tags: [], steps: [step({}), step({ thicknessNm: 31 })] };
    const { text } = writeFlowFile(flow, lists(), new Map(), "ko");
    const file = JSON.parse(text) as { steps: unknown[] };
    expect(file.steps).toMatchObject([{ params: { thicknessNm: 77 } }, { params: { thicknessNm: 77 } }]);
    const back = read(file.steps, lists());
    expect(back.notices).toEqual([]);
    expect(back.steps.map((one) => one.params)).toEqual([{ thicknessNm: 77 }, { thicknessNm: 77 }]);
  });
});

describe("a photo step that names no layer", () => {
  it.each([
    ["ko", "전체 레이어"],
    ["en", "every layer"],
  ] as const)("says in the preview that it is on all of them (%s)", (lang, every) => {
    const lines = (params: unknown) =>
      plain(read([{ type: "photolitho", params }], listsOf(), { lang, substrate: { typed: "x" } }).preview.steps[0].planned.join("\n")).toLowerCase();
    expect(lines({ exposureMjCm2: 220 })).toContain(every);
    expect(lines({ exposureMjCm2: 220, exposedLayers: null })).toContain(every);
    expect(lines({ exposureMjCm2: 220, exposedLayers: ["2/0"] })).not.toContain(every);
  });
});

describe("an etch the editor opens at its defaults", () => {
  const LINE = "비워 둔 칸에 편집기가 채울 값: ";
  const lists = (bake: Readonly<Record<string, unknown>> = { hardBake: "yes", hardBakeC: 110, hardBakeS: 60 }) =>
    listsOf([entry("resist", 1, "보기 레지스트", { details: bake }), entry("resist", 2, "다른 레지스트"), entry("film", 3, "보기 막", { details: { hardMask: true } })]);
  const coat = (thicknessNm: unknown = 300, resist: unknown = "보기 레지스트") => ({ type: "resist_coating", params: { stages: [{ resist, thicknessNm }] } });
  const etch = (params?: unknown, materials: unknown = { resist: "보기 레지스트" }) => ({ type: "etch", materials, ...(params === undefined ? {} : { params }) });
  const of = (steps: readonly unknown[], held = lists()) => read(steps, held, { substrate: { typed: "x" } });
  const lineOf = (steps: readonly unknown[], held = lists()) => {
    const line = of(steps, held).preview.steps.at(-1)?.planned.find((one) => one.startsWith(LINE));
    return line === undefined ? null : plain(line).slice(LINE.length);
  };
  const ALL = "하드 베이크 여부 예 · 하드 베이크 110 °C · 하드 베이크 시간 60 s · 레지스트 두께 300 nm";

  it.each([
    ["leaves out", undefined],
    ["empties one by one", { hardBake: null, hardBakeC: null, hardBakeS: null, resistThicknessNm: null }],
    ["empties whole", null],
  ])("says every value the file %s, and keeps them out of the plan", (_what, params) => {
    expect(lineOf([coat(), etch(params)])).toBe(ALL);
    expect(of([coat(), etch(params)]).steps[1].params).toEqual({});
  });

  it("leaves out of it what the file wrote, and what an answer it wrote puts away", () => {
    expect(lineOf([coat(), etch({ resistThicknessNm: 250, hardBake: "yes", hardBakeC: 90 })])).toBe("하드 베이크 시간 60 s");
    expect(lineOf([coat(), etch({ hardBake: "no" })])).toBe("레지스트 두께 300 nm");
    expect(lineOf([coat(), etch({ hardBake: "no", resistThicknessNm: 250 })])).toBeNull();
    expect(lineOf([coat(), etch({ maskType: "hardmask" }, { film: "보기 막" })])).toBeNull();
  });

  it("follows the coat above by the editor's own rule, a commission's too", () => {
    expect(lineOf([coat(300), coat(420), etch({ hardBake: "no" })])).toBe("레지스트 두께 420 nm");
    expect(lineOf([coat(300, "다른 레지스트"), etch({ hardBake: "no" })])).toBeNull();
    expect(lineOf([etch({ hardBake: "no" })])).toBeNull();
    const body = [coat(), { type: "ebeam_litho" }, etch()];
    const commissioned = read([{ type: "commission", steps: body }], lists(), { ebeam: "commissioned", substrate: { typed: "x" } });
    expect(plain(commissioned.preview.steps[2].planned.join("\n"))).toContain(LINE + ALL);
  });

  it("says it in English", () => {
    const { preview } = read([coat(), etch()], lists(), { lang: "en", substrate: { typed: "x" } });
    expect(plain(preview.steps[1].planned.join("\n"))).toMatch(/Left empty, so the editor fills in: .*110 °C.*60 s.*300 nm/);
  });

  it("is another preview once the resist's bake is another", () => {
    const print = (bake: Readonly<Record<string, unknown>>) => of([coat(), etch()], lists(bake)).fingerprint;
    expect(print({ hardBake: "yes", hardBakeC: 120, hardBakeS: 60 })).not.toBe(of([coat(), etch()]).fingerprint);
    expect(print({ hardBake: "no" })).not.toBe(print({}));
  });
});

it("calls a typed name typed, whether or not a list has it", () => {
  const { preview } = read(
    [{ type: "cvd", materials: { film: { typed: "고정" } } }, { type: "cvd", materials: { film: { typed: "새 막" } } }],
    listsOf([entry("film", 1, "고정")]),
    { substrate: { typed: "내 기판" } },
  );
  expect(preview.steps.map((step) => plain(step.planned.join()))).toEqual(["고정 · 직접 입력", "새 막 · 직접 입력"]);
  expect(plain(preview.facts[0])).toBe("기판 내 기판 · 직접 입력");
});

const IDS = Object.fromEntries(CATALOG_KEYS.map((key, index) => [key, index + 1])) as Readonly<Record<CatalogKey, number>>;
const MACHINES = { capabilities: { links: {}, method: null, etchable: [] } };
const ROWS: readonly CatalogOption[] = CATALOG_KEYS.map((key) =>
  entry(key, IDS[key], `목록 ${key}`, { labelEn: `Listed ${key}`, details: key === "film" ? { hardMask: true } : {} }),
);
const EVERYTHING = (rows: readonly CatalogOption[] = ROWS, name = "보기 장비") =>
  listsOf(rows, {
    machines: { cvd: [{ id: 1, name, institution: "가 기관", ...MACHINES }] },
    targetMaterials: ["Si3N4"],
  });

/** Every box of every step type, as the file the site itself writes of it. */
function everyStep(): readonly unknown[] {
  // A recipe with figures nobody published owns nothing here, so its name stays beside them.
  const steps = fullSteps(IDS).map((step) => ({
    ...step,
    commissionId: null,
    note: "메모",
    equipmentId: step.stepType === "cvd" ? 1 : null,
  }));
  const flow = { name: "보기", ebeamMode: "self_run" as const, substrate: typedChoice("x"), layoutName: null, tags: [], steps };
  return (JSON.parse(writeFlowFile(flow, EVERYTHING(), new Map(), "ko").text) as { steps: unknown[] }).steps;
}

/** Every value in a plan's step, as the way to it. A choice is one value. */
function leavesOf(value: unknown, way: readonly (string | number)[] = []): readonly (readonly (string | number)[])[] {
  if (typeof value !== "object" || value === null || "optionId" in value || "text" in value) return [way];
  return Object.entries(value).flatMap(([key, held]) => leavesOf(held, [...way, Array.isArray(value) ? Number(key) : key]));
}

function without(value: unknown, [key, ...rest]: readonly (string | number)[]): unknown {
  if (Array.isArray(value)) {
    return rest.length === 0 ? value.filter((_, index) => index !== key) : value.map((held, index) => (index === key ? without(held, rest) : held));
  }
  return Object.fromEntries(
    Object.entries(value as object).flatMap(([name, held]) =>
      name !== key ? [[name, held]] : rest.length === 0 ? [] : [[name, without(held, rest)]],
    ),
  );
}

describe("the preview", () => {
  it("changes with every value a step can hold", () => {
    const lists = EVERYTHING();
    const { plan, steps } = read(everyStep(), lists, { substrate: { typed: "x" } });
    const linesOf = (step: unknown) =>
      JSON.stringify(flowFilePreview({ ...plan, blocks: [{ commission: false, steps: [step] }] } as FlowFilePlan, lists, "ko").steps);
    const unseen = steps.flatMap((step) =>
      (["params", "materials", "note", "equipmentId"] as const)
        .flatMap((half) => leavesOf(step[half], [half]))
        .filter((way) => step[way[0] as "note"] !== null)
        .filter((way) => linesOf(way.length === 1 ? { ...step, [way[0]]: null } : without(step, way)) === linesOf(step))
        .map((way) => `${step.stepType}: ${way.join(".")}`),
    );
    expect(unseen).toEqual([]);
  });
});

describe("the fingerprint", () => {
  const file = everyStep();
  const seen = (lists: FlowFileLists, lang: Lang = "ko") => {
    const { fingerprint } = read(file, lists, { lang, substrate: { typed: "x" } });
    return fingerprint;
  };

  it("is one whichever language the reader has", () => {
    expect(seen(EVERYTHING(), "en")).toBe(seen(EVERYTHING()));
  });

  /** Only what the file does not name itself can be renamed under it: here, what a recipe fills in. */
  it("moves with the name of what a recipe filled in, in either language", () => {
    const rows = (solvent: Partial<CatalogOption>) => [
      { ...entry("cleaning_chemistry", 2, "세정제", { labelEn: "Cleaner" }), ...solvent },
      entry("cleaning_recipe", 1, "보기 세정", { details: { stages: [{ cleaning_chemistry: listedChoice(2), temperatureC: 90 }] } }),
      entry("resist", 3, "안 쓰는 것"),
    ];
    const of = (lists: FlowFileLists, lang: Lang = "ko") =>
      read([{ type: "cleaning", materials: { cleaning_recipe: "보기 세정" } }], lists, { lang, substrate: { typed: "x" } }).fingerprint;
    const before = of(listsOf(rows({})));
    expect(of(listsOf(rows({})), "en")).toBe(before);
    expect(of(listsOf(rows({ label: "세정제B" })))).not.toBe(before);
    expect(of(listsOf(rows({ labelEn: "Cleaner B" })))).not.toBe(before);
    expect(of(listsOf(rows({ labelEn: null })))).not.toBe(before);
    // Somebody else's work on the lists is no reason to ask again.
    expect(of(listsOf([...rows({}), entry("resist", 4, "새 것")]))).toBe(before);
  });

  it("moves with every name and figure the preview shows, whoever's list it is off", () => {
    const { plan } = read(file, EVERYTHING(), { substrate: { typed: "x" } });
    const shown = (lists: FlowFileLists) => JSON.stringify((["ko", "en"] as const).map((lang) => flowFilePreview(plan, lists, lang)));
    const print = (lists: FlowFileLists) => planFingerprint({ plan, notices: [], more: 0 }, lists);
    const renamed = ROWS.flatMap((row) =>
      [{ label: `${row.label} B` }, { labelEn: `${row.labelEn} B` }].map((change) => ({
        what: `${row.catalogKey} ${Object.keys(change).join()}`,
        lists: EVERYTHING(ROWS.map((one) => (one.id === row.id ? { ...one, ...change } : one))),
      })),
    );
    const cases = [...renamed, { what: "machine", lists: EVERYTHING(ROWS, "다른 장비") }];
    const moved = cases.filter(({ lists }) => shown(lists) !== shown(EVERYTHING()));
    expect(moved.length).toBeGreaterThan(20);
    expect(moved.filter(({ lists }) => print(lists) === print(EVERYTHING())).map(({ what }) => what)).toEqual([]);
  });

  it("moves with what is said beside the preview", () => {
    const pair = (paired: number) =>
      listsOf([entry("resist", 1, "레지스트"), entry("resist", 2, "다른 레지스트"), entry("developer", 3, "현상액", { pairedResistIds: [paired as never] })]);
    const of = (lists: FlowFileLists) =>
      read([{ type: "photolitho", materials: { resist: "레지스트", developer: "현상액" } }], lists, { substrate: { typed: "x" } });
    expect(of(pair(1)).notices).toEqual([]);
    expect(of(pair(2)).notices).toHaveLength(1);
    expect(of(pair(2)).fingerprint).not.toBe(of(pair(1)).fingerprint);
  });

  it("moves with the box a notice is about, where its place and the plan are the same", () => {
    const of = (figures: Readonly<Record<string, unknown>>, lang: Lang = "ko") =>
      read(
        [{ type: "photolitho", materials: { photo_recipe: "보기 노광" }, params: { developS: 34, exposureMjCm2: 120 } }],
        listsOf([entry("photo_recipe", 1, "보기 노광", { details: figures })]),
        { lang, substrate: { typed: "x" } },
      );
    const [develop, dose] = [of({ developS: 60, exposureMjCm2: 120 }), of({ developS: 34, exposureMjCm2: 225 })];
    expect(dose.plan).toEqual(develop.plan);
    expect(dose.notices.map(([path]) => path)).toEqual(develop.notices.map(([path]) => path));
    expect(dose.notices).not.toEqual(develop.notices);
    expect(dose.fingerprint).not.toBe(develop.fingerprint);
    expect(of({ developS: 34, exposureMjCm2: 225 }, "en").fingerprint).toBe(dose.fingerprint);
  });
});
