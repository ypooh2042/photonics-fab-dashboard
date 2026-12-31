import { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogHistoryLine } from "./catalog-history";
import type { CatalogEditorCaller } from "./session";
import type { CatalogOptionId, CatalogRole } from "./step-registry";
import { seenNow, type WithSeenNow } from "./testing/catalog-seen";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** What the trail reads as under each tab, over a real database. */

let fixture: MigratedDb;
let catalog: WithSeenNow<typeof import("./step-catalog")>;
let history: typeof import("./catalog-history");
let operator: CatalogEditorCaller;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

const add = (catalogKey: string, label: string, more: Record<string, unknown> = {}) =>
  catalog.addCatalogOption(operator, catalog.newCatalogOptionSchema.parse({ catalogKey, label, ...more })).option;
const edit = (id: CatalogOptionId, body: Record<string, unknown>) =>
  catalog.renameCatalogOption(operator, id, catalog.renameCatalogOptionSchema.parse(body));
const read = (role: CatalogRole, lang: "ko" | "en" = "ko") => history.readCatalogHistory(operator, role, lang);
const newest = (role: CatalogRole, lang: "ko" | "en" = "ko") => read(role, lang)[0]!;

function rawRow(before: string | null, after: string | null, action = "catalog_entry.edited", actor = `user:${operator.userId}`) {
  fixture.db
    .prepare(
      `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json, created_at)
       VALUES (?, ?, 'step_catalog_options', 1, ?, ?, '2026-03-01 15:30:00')`,
    )
    .run(actor, action, before, after);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const commands = await import("./step-catalog");
  catalog = { ...commands, ...seenNow(fixture.db, commands, await import("./catalog-files")) };
  history = await import("./catalog-history");
  const userId = fixture.db
    .prepare(
      `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status)
       VALUES ('operator_one', '운영자', 'Operator', 'operator_one@lab.example', 'not-a-real-hash', 'active')`,
    )
    .run().lastInsertRowid;
  operator = { userId: Number(userId), office: "none", isSlotOperator: true } as unknown as CatalogEditorCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("reading the catalog's trail", () => {
  it("says who did what to which entry, newest first, on the entry's own tab only", () => {
    const resist = add("resist", "R1", { labelEn: "Resist one" });
    catalog.storeCatalogImage(operator, resist.id, "curve.png", PNG);
    add("unit", "mTorr");
    catalog.deleteCatalogOption(operator, resist.id, "R1");

    expect(read("material").map(({ who, what, catalog: list, entry }) => [who, what, list, entry])).toEqual([
      ["운영자", "삭제", "레지스트 및 기타 보호제", "R1"],
      ["운영자", "이미지 올림", "레지스트 및 기타 보호제", "R1"],
      ["운영자", "추가", "레지스트 및 기타 보호제", "R1"],
    ]);
    expect(read("material", "en").map((line) => line.what)).toEqual(["Deleted", "Uploaded image", "Added"]);
    expect(read("unit").map((line) => line.entry)).toEqual(["mTorr"]);
    expect(read("recipe")).toEqual([]);
    expect(newest("material", "en")).toMatchObject({ who: "Operator", what: "Deleted", entry: "Resist one" });
  });

  it("writes a one-value box as before and after, under the form's own caption", () => {
    const film = add("film", "SiN", { details: { fixedThicknessNm: 200 } });
    edit(film.id, { label: "SiNx", labelEn: "Nitride", details: { hardMask: true } });
    expect(newest("material").entry).toBe("SiNx");
    expect(newest("material").changes).toEqual([
      "이름: SiN → SiNx",
      "영문 이름: 비어 있음 → Nitride",
      "고정 두께 (nm): 200 → 비어 있음",
      "하드마스크 사용 가능: 체크 안 함 → 체크함",
    ]);
    expect(newest("material", "en").changes[2]).toBe("Fixed thickness (nm): 200 → blank");
  });

  it("names a pick by its answer and another entry by the name it had, even once that entry is gone", () => {
    const first = add("resist", "R1");
    const second = add("resist", "R2");
    const recipe = add("photo_recipe", "P", { details: { resist: { kind: "listed", optionId: first.id }, peb: "yes" } });
    edit(recipe.id, { label: "P", details: { resist: { kind: "listed", optionId: second.id }, peb: "no" } });
    catalog.deleteCatalogOption(operator, first.id, "R1");
    add("resist", "R3");
    const changes = newest("recipe").changes;
    expect(changes).toContain("레지스트: R1 → R2");
    expect(changes.some((said) => /: 함 → 안 함$/.test(said))).toBe(true);
    expect(changes.join()).not.toMatch(/optionId|\bobject\b|yes|no\b/);
  });

  it("says what coming back changed, because the form that brings a name back writes the other boxes too", () => {
    const solution = add("cleaning_chemistry", "SPM", { labelEn: "Piranha" });
    fixture.db.prepare("UPDATE step_catalog_options SET retired_at = datetime('now'), retired_by_user_id = 1 WHERE id = ?").run(solution.id);
    add("cleaning_chemistry", "SPM");
    expect(newest("material")).toMatchObject({ what: "복원", changes: ["영문 이름: Piranha → 비어 있음"] });
  });

  it("says a list changed without spelling it out, emptied or not", () => {
    const recipe = add("etch_chemistry", "E", { details: { gases: [{ gas: "CF4", flowSccm: 20 }] } });
    edit(recipe.id, { label: "E", details: {} });
    expect(newest("recipe").changes).toEqual(["식각 가스 바뀜"]);

    const resist = add("resist", "R1");
    edit(resist.id, { label: "R1", spinCurve: [{ rpm: 1000, thicknessNm: 520 }, { rpm: 2000, thicknessNm: 400 }] });
    expect(newest("material").changes).toEqual(["스핀 커브 바뀜"]);

    const developer = add("developer", "D1");
    edit(developer.id, { label: "D1", resistIds: [resist.id] });
    expect(newest("material").changes).toEqual(["짝이 되는 레지스트 바뀜"]);
  });

  it("stops at fifty", () => {
    for (let at = 0; at < 53; at += 1) add("metal", `M${at}`);
    const lines = read("material");
    expect(lines).toHaveLength(50);
    expect([lines[0]!.entry, lines[49]!.entry]).toEqual(["M52", "M3"]);
  });

  it("tells the time by the lab's clock", () => {
    rawRow(null, JSON.stringify({ catalogKey: "metal", label: "Ti" }), "catalog_entry.added");
    expect(newest("material").when).toBe("2026-03-02 00:30");
  });

  it("reads past a payload in a shape nothing here writes", () => {
    rawRow("{not json", JSON.stringify({ catalogKey: "metal", label: "Ti" }));
    rawRow("{not json", "{not json");
    rawRow("[]", "7");
    rawRow(null, JSON.stringify({ catalogKey: "no_such_catalog", label: "x" }));
    rawRow(JSON.stringify({ catalogKey: "metal", label: "Cr", details: 3 }), "{not json");
    rawRow(JSON.stringify({ catalogKey: "metal" }), JSON.stringify({ catalogKey: "metal", label: 9, names: [1] }));
    rawRow(
      JSON.stringify({ catalogKey: "film", label: "F", details: { fixedThicknessNm: { odd: 1 } } }),
      JSON.stringify({ catalogKey: "film", label: "F", details: { fixedThicknessNm: 5 } }),
      "catalog_entry.edited",
      "script:by_hand",
    );
    expect(read("material").map(({ who, entry, changes }) => [who, entry, changes])).toEqual([
      ["이름을 알 수 없음", "F", ["고정 두께 (nm) 바뀜"]],
      ["운영자", "이름을 찾을 수 없음", []],
      ["운영자", "Cr", []],
      ["운영자", "Ti", []],
    ]);
  });

  it("still names somebody whose account was retired", () => {
    add("metal", "Ti");
    fixture.db
      .prepare("UPDATE users SET status = 'deleted', username = NULL, password_hash = NULL, deleted_at = datetime('now') WHERE id = ?")
      .run(operator.userId);
    expect(newest("material").who).toBe("운영자");
  });
});

describe("the history under a tab", () => {
  const LINE: CatalogHistoryLine = {
    id: 1,
    when: "2026-03-02 00:30",
    who: "운영자",
    what: "수정",
    catalog: "박막",
    entry: "SiN",
    changes: ["이름: SiN → SiNx", "고정 두께 (nm): 200 → 300"],
  };

  async function draw(lines: readonly CatalogHistoryLine[], limit = 50) {
    const dom = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://localhost/admin/catalog" });
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { LanguageProvider } = await import("@/components/LanguageContext");
    const { default: CatalogHistory } = await import("@/app/(beta)/admin/catalog/CatalogHistory");
    const root = createRoot(dom.window.document.getElementById("root")!);
    act(() =>
      root.render(
        <LanguageProvider initialLang="ko">
          <CatalogHistory lines={lines} limit={limit} />
        </LanguageProvider>,
      ),
    );
    const body = dom.window.document.body;
    const said = () => body.textContent!.replaceAll("\u00a0", " ");
    const button = body.querySelector("button")!;
    const shut = { said: said(), expanded: button.getAttribute("aria-expanded") };
    act(() => button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
    const opened = {
      said: said(),
      expanded: button.getAttribute("aria-expanded"),
      rows: Array.from(body.querySelectorAll("ol > li"), (row) =>
        Array.from(row.children, (cell) => cell.textContent!.replaceAll("\u00a0", " ")),
      ),
    };
    act(() => root.unmount());
    vi.unstubAllGlobals();
    return { shut, opened };
  }

  it("leads with time and author and keeps the changed values with their own entry", async () => {
    const { shut, opened } = await draw([LINE, { ...LINE, id: 2, what: "추가", changes: [] }]);
    expect(shut).toEqual({ said: "수정 기록", expanded: "false" });
    expect(opened.expanded).toBe("true");
    expect(opened.rows).toEqual([
      [LINE.when, LINE.who, "박막 · SiN", "수정", LINE.changes.join("")],
      [LINE.when, LINE.who, "박막 · SiN", "추가"],
    ]);
    expect(opened.said).not.toContain("최근");
  });

  it("says so when there is nothing, and when the list is full", async () => {
    expect((await draw([])).opened.said).toContain("아직 수정 기록이 없습니다.");
    expect((await draw([LINE], 1)).opened.said).toContain("최근 1건만 보입니다.");
  });
});
