import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EquipmentDraftInput, EquipmentId } from "./equipment";
import type { EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * /equipment and one machine's page as a signed-in reader gets them,
 * rendered from the real pages over a real database.
 *
 * Static markup, so nothing has been measured or scrolled: which arrows survive
 * at a width, the whole-card press and the scroll are the harness's.
 */

let session: string | undefined;
let lang = "ko";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = name === "fab_user" ? session : name === "lang" ? lang : undefined;
      return value === undefined ? undefined : { name, value };
    },
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

let fixture: MigratedDb;
let operator: EquipmentEditorCaller;
let equipment: typeof import("./equipment");
let photos: typeof import("./equipment-photos");
let list: typeof import("@/app/(beta)/equipment/page").default;
let detail: typeof import("@/app/(beta)/equipment/[id]/page").default;
let provider: typeof import("@/components/LanguageContext").LanguageProvider;

function insertUser(username: string): number {
  return Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
      )
      .run(username, username, `${username}@lab.example`).lastInsertRowid,
  );
}

function option(catalog: string, label: string, labelEn: string | null = null): number {
  return Number(
    fixture.db
      .prepare("INSERT INTO step_catalog_options (catalog_key, label, label_en, created_by_user_id) VALUES (?, ?, ?, ?)")
      .run(catalog, label, labelEn, operator.userId).lastInsertRowid,
  );
}

function retire(id: number): void {
  fixture.db
    .prepare("UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = ? WHERE id = ?")
    .run(operator.userId, id);
}

function add(overrides: Partial<EquipmentDraftInput>): EquipmentId {
  return equipment.createEquipment(operator, {
    group: "etch",
    name: "RIE 1",
    institution: "",
    info: "",
    spec: [],
    capabilities: [],
    method: null,
    directUse: true,
    sampleSizes: [],
    substrates: [],
    etchMaterials: [],
    ...overrides,
  });
}

function documentOf(element: ReactElement): Document {
  const Provider = provider;
  const html = renderToStaticMarkup(<Provider initialLang={lang === "en" ? "en" : "ko"}>{element}</Provider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`, { url: "http://localhost/equipment" }).window.document;
}

const listPage = async (tab?: string | string[]) => documentOf(await list({ searchParams: Promise.resolve({ tab }) }));
const detailPage = async (id: number) => documentOf(await detail({ params: Promise.resolve({ id: String(id) }) }));

function textOf(node: Element | null | undefined): string {
  return (node?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function tabs(document: Document): HTMLAnchorElement[] {
  return [...document.querySelectorAll<HTMLAnchorElement>("nav a")];
}

function cards(document: Document): Element[] {
  return [...document.querySelectorAll("article")];
}

const cardNames = (document: Document) => cards(document).map((card) => textOf(card.querySelector("h2")));

/** A definition list as `term: value` lines, in the order they stand. */
function facts(node: Element | Document): string[] {
  return [...node.querySelectorAll("dt")].map((term) => `${textOf(term)}: ${textOf(term.nextElementSibling)}`);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  lang = "ko";
  vi.resetModules();
  equipment = await import("./equipment");
  photos = await import("./equipment-photos");
  list = (await import("@/app/(beta)/equipment/page")).default;
  detail = (await import("@/app/(beta)/equipment/[id]/page")).default;
  provider = (await import("@/components/LanguageContext")).LanguageProvider;
  const { createSession } = await import("./session");
  operator = { userId: insertUser("operator_one") } as unknown as EquipmentEditorCaller;
  session = createSession(fixture.db, insertUser("reader_one") as never);
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("the process tabs", () => {
  beforeEach(() => {
    add({ group: "measurement", name: "SEM" });
    add({ group: "etch", name: "RIE 1" });
    add({ group: "etch", name: "ICP" });
    add({ group: "cvd", name: "PECVD" });
  });

  it("are one link per process that has a machine, with its count, measurement last", async () => {
    const document = await listPage();
    expect(tabs(document).map(textOf)).toEqual(["식각 2", "화학기상증착(CVD) 1", "측정 1"]);
    expect(tabs(document).map((tab) => new URL(tab.href).searchParams.get("tab"))).toEqual(["etch", "cvd", "measurement"]);
    expect(document.querySelector("nav")?.getAttribute("aria-label")).toBe("공정별 장비");
  });

  it("mark the asked process and draw its machines alone", async () => {
    const document = await listPage("cvd");
    expect(tabs(document).filter((tab) => tab.getAttribute("aria-current") === "page").map(textOf)).toEqual([
      "화학기상증착(CVD) 1",
    ]);
    expect(cardNames(document)).toEqual(["PECVD"]);
  });

  it.each([
    ["no tab", undefined],
    ["a word that is no process", "nonsense"],
    ["a process that takes no machine", "cleaning"],
    ["a process with no machine yet", "dicing"],
    ["an empty tab", ""],
  ])("fall back to the first process for %s", async (_what, asked) => {
    const document = await listPage(asked);
    expect(tabs(document).filter((tab) => tab.hasAttribute("aria-current")).map(textOf)).toEqual(["식각 2"]);
    expect(cardNames(document)).toEqual(["ICP", "RIE 1"]);
  });
});

it("draws no tab strip while the lab has no machine", async () => {
  const document = await listPage();
  expect(tabs(document)).toEqual([]);
  expect(textOf(document.querySelector("h1"))).toBe("공정 장비");
});

describe("a machine's card", () => {
  it("states institution, what it etches, sizes, substrates and only the spec rows marked for the card", async () => {
    const id = add({
      name: "RIE 1",
      institution: "Fab A",
      info: "문 옆",
      sampleSizes: ["piece", "8in"],
      substrates: ["glass"],
      etchMaterials: ["SiO2", "Si"],
      spec: [
        { item: "식각 방식", value: "ICP-RIE", main: true },
        { item: "펌프", value: "터보", main: false },
        { item: "ICP 파워", value: "300 W", main: true },
      ],
    });
    const [card] = cards(await listPage());

    expect(facts(card)).toEqual([
      "식각 가능 물질: Si · SiO2",
      "대응 가능 사이즈: 조각시편 · 8인치",
      "대응 가능 기판: Glass",
      "식각 방식: ICP-RIE",
      "ICP 파워: 300 W",
    ]);
    expect(textOf(card)).toContain("Fab A");
    expect(textOf(card)).not.toContain("문 옆");
    const links = [...card.querySelectorAll("a")];
    expect(links.map((link) => [textOf(link), link.getAttribute("href")])).toEqual([["RIE 1", `/equipment/${id}`]]);
  });

  it("says 지정 안 함 and 사진 없음 where nobody filled anything in", async () => {
    add({});
    const [card] = cards(await listPage());
    expect(facts(card)).toEqual([
      "식각 가능 물질: 지정 안 함",
      "대응 가능 사이즈: 지정 안 함",
      "대응 가능 기판: 지정 안 함",
    ]);
    expect(textOf(card)).toContain("사진 없음");
    expect(card.querySelector("img")).toBeNull();
  });

  it("loads its photo lazily, from the address that changes with the bytes", async () => {
    const id = add({});
    photos.storeEquipmentPhoto(operator, id, "tool.png", PNG);
    const [card] = cards(await listPage());
    const photo = card.querySelector("img")!;
    expect(photo.getAttribute("loading")).toBe("lazy");
    expect(photo.getAttribute("src")).toBe(`/api/beta/equipment/${id}/photo?v=${equipment.readEquipment(id)!.photo!.version}`);
    expect(textOf(card)).not.toContain("사진 없음");
  });

  it("gives the reason beside 사용 불가, and none on a machine that is available", async () => {
    const down = add({ name: "A" });
    add({ name: "B" });
    equipment.setEquipmentStatus(operator, down, { kind: "unavailable", reason: "RF 매칭 불량" });
    const [first, second] = cards(await listPage());
    expect(textOf(first)).toContain("사용 불가");
    expect(textOf(first)).toContain("RF 매칭 불량");
    expect(textOf(second)).toContain("사용 가능");
  });

  it("reads in English", async () => {
    lang = "en";
    add({ sampleSizes: ["4in"] });
    const document = await listPage();
    expect(tabs(document).map(textOf)).toEqual(["Etch 1"]);
    expect(facts(cards(document)[0])).toEqual([
      "Etchable materials: Not stated",
      "Sample sizes: 4 inch",
      "Substrates: Not stated",
    ]);
    expect(textOf(cards(document)[0])).toContain("No photo");
  });
});

describe("what a machine works on", () => {
  const METALS = "증착 가능 금속";
  const ETCHED = "식각 가능 물질";
  const factOf = (node: Element | Document, term: string) => facts(node).filter((fact) => fact.startsWith(`${term}: `));

  it("leads a metal deposition card with its metals, a retired one included, as the machine's page has them", async () => {
    const [ti, au, cr] = [option("metal", "Ti"), option("metal", "Au"), option("metal", "Cr")];
    const recipe = option("deposition_recipe", "Ti/Au evaporation");
    const id = add({
      group: "metal_deposition",
      name: "Evaporator A",
      method: "ebeam",
      capabilities: [ti, recipe, au, cr],
      spec: [{ item: "도가니", value: "6개", main: true }],
    });
    retire(cr);
    const [card] = cards(await listPage("metal_deposition"));

    expect(facts(card)).toEqual([
      `${METALS}: Au · Cr · Ti`,
      "대응 가능 사이즈: 지정 안 함",
      "대응 가능 기판: 지정 안 함",
      "도가니: 6개",
    ]);
    const page = await detailPage(id);
    expect(factOf(page, METALS)).toEqual([`${METALS}: Au · Cr · Ti`]);
    expect(factOf(page, "전용 레시피")).toEqual(["전용 레시피: Ti/Au evaporation"]);
  });

  it("is each machine's own on a tab of several, sputters among them", async () => {
    const [au, al] = [option("metal", "Au"), option("metal", "Al")];
    add({ group: "metal_deposition", name: "Evaporator A", method: "ebeam", capabilities: [au, al] });
    add({ group: "metal_deposition", name: "Evaporator B", method: "ebeam" });
    add({ group: "metal_deposition", name: "Sputter A", method: "sputter", capabilities: [al] });

    expect(cards(await listPage("metal_deposition")).flatMap((card) => factOf(card, METALS))).toEqual([
      `${METALS}: Al · Au`,
      `${METALS}: 지정 안 함`,
      `${METALS}: Al`,
    ]);
  });

  it("is the etched materials on an etch machine, as its page has them", async () => {
    const id = add({ etchMaterials: ["SiO2", "Si", "LiNbO3"], capabilities: [option("etch_chemistry", "CF4 etch")] });
    const [card] = cards(await listPage("etch"));

    expect(facts(card)[0]).toBe(`${ETCHED}: LiNbO3 · Si · SiO2`);
    const page = await detailPage(id);
    expect(factOf(page, ETCHED)).toEqual([`${ETCHED}: LiNbO3 · Si · SiO2`]);
    expect(factOf(page, "전용 레시피")).toEqual(["전용 레시피: CF4 etch"]);
  });

  it("says 지정 안 함 on the page too where nobody said, while a film nobody named stays 제한 없음", async () => {
    const evaporator = add({ group: "metal_deposition", name: "Evaporator A" });
    const etcher = add({ name: "RIE 1" });
    const cvd = add({ group: "cvd", name: "PECVD" });

    expect(factOf(await detailPage(evaporator), METALS)).toEqual([`${METALS}: 지정 안 함`]);
    expect(factOf(await detailPage(etcher), ETCHED)).toEqual([`${ETCHED}: 지정 안 함`]);
    expect(factOf(await detailPage(cvd), "박막")).toEqual(["박막: 제한 없음"]);
  });

  it("stays off the card of a machine that neither deposits a metal nor etches, whatever else it links", async () => {
    add({ group: "cvd", name: "PECVD", capabilities: [option("film", "SiN")] });
    const [card] = cards(await listPage("cvd"));
    expect(facts(card)).toEqual(["대응 가능 사이즈: 지정 안 함", "대응 가능 기판: 지정 안 함"]);
  });

  it("reads in English, each metal under its English name", async () => {
    lang = "en";
    const id = add({
      group: "metal_deposition",
      name: "Evaporator A",
      capabilities: [option("metal", "금", "Gold"), option("metal", "Ti")],
    });
    const [card] = cards(await listPage("metal_deposition"));
    expect(facts(card)[0]).toBe("Depositable metals: Ti · Gold");
    expect(factOf(await detailPage(id), "Depositable metals")).toEqual(["Depositable metals: Ti · Gold"]);
  });

  it("is what the edit dialog calls its metal boxes", async () => {
    const au = option("metal", "Au");
    const machine = equipment.readEquipment(add({ group: "metal_deposition", name: "Evaporator A", capabilities: [au] }))!;
    const Dialog = (await import("@/app/(beta)/equipment/EquipmentFormDialog")).default;
    const { formValuesOf, groupOptionsOf } = await import("@/app/(beta)/equipment/equipment-form-values");
    const { offeredOptions } = await import("./step-catalog");
    const { translate } = await import("@/lib/i18n");
    const groups = groupOptionsOf(offeredOptions(operator), (key) => translate(key, "ko"), "ko");
    const document = documentOf(
      <Dialog open target={{ kind: "edit", id: machine.id }} initial={formValuesOf(machine)} groups={groups} onClose={() => {}} />,
    );
    const box = document.querySelector<HTMLInputElement>(`input[name="capability${au}"]`)!;
    expect([box.getAttribute("aria-label"), box.checked]).toEqual([`${METALS} · Au`, true]);
  });
});

describe("the machine's own page", () => {
  it("goes back to the machine's own tab", async () => {
    const id = add({ group: "cvd", name: "PECVD" });
    const back = (await detailPage(id)).querySelector<HTMLAnchorElement>('a[aria-label="공정 장비로 돌아가기"]')!;
    expect(new URL(back.href).searchParams.get("tab")).toBe("cvd");
  });

  it("shows every spec row and leads with the photo, then 스펙 and 정보, then the records", async () => {
    const id = add({
      info: "문 옆",
      spec: [
        { item: "식각 방식", value: "ICP-RIE", main: true },
        { item: "펌프", value: "터보", main: false },
      ],
    });
    photos.storeEquipmentPhoto(operator, id, "tool.png", PNG);
    const document = await detailPage(id);

    expect([...document.querySelectorAll("tbody tr")].map(textOf)).toEqual(["식각 방식ICP-RIE", "펌프터보"]);
    expect([...document.querySelectorAll("h2")].map(textOf)).toEqual(["스펙", "정보", "사용 이력"]);
    const photo = document.querySelector("img")!;
    const spec = document.querySelector("table")!;
    expect(photo.compareDocumentPosition(spec) & 4).toBe(4);
  });
});
