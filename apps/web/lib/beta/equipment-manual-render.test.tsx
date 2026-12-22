import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { computeAccessibleName } from "dom-accessibility-api";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EquipmentId } from "./equipment";
import type { EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** A machine's 사용법 PDF on its own page and in the list, as a reader and as an editor. */

let session: string | undefined;
let lang: "ko" | "en" = "ko";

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

const PDF = Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(1536 - 8)]);

let fixture: MigratedDb;
let machine: EquipmentId;
let store: () => void;
let signIn: (who: "reader" | "editor") => void;
let list: typeof import("@/app/(beta)/equipment/page").default;
let detail: typeof import("@/app/(beta)/equipment/[id]/page").default;
let Provider: typeof import("@/components/LanguageContext").LanguageProvider;

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<Provider initialLang={lang}>{element}</Provider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const detailPage = async () => documentOf(await detail({ params: Promise.resolve({ id: String(machine) }) }));

/** Every link and control about the manual, by accessible name. */
function manualControls(document: Document): string[] {
  return [...document.querySelectorAll("a, button, input")]
    .map((element) => computeAccessibleName(element))
    .filter((name) => /PDF/.test(name));
}

/** The manual's line among the facts, or null where the page has none. */
function manualFact(document: Document, term: string): string | null {
  const found = [...document.querySelectorAll("dt")].find((node) => node.textContent === term);
  return found?.nextElementSibling?.textContent ?? null;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  lang = "ko";
  vi.resetModules();
  const equipment = await import("./equipment");
  const { storeEquipmentManual } = await import("./equipment-manuals");
  const { createSession } = await import("./session");
  list = (await import("@/app/(beta)/equipment/page")).default;
  detail = (await import("@/app/(beta)/equipment/[id]/page")).default;
  Provider = (await import("@/components/LanguageContext")).LanguageProvider;

  const user = (username: string) =>
    Number(
      fixture.db
        .prepare(
          `INSERT INTO users (username, display_name, email, password_hash, status)
           VALUES (?, ?, ?, 'not-a-real-hash', 'active')`,
        )
        .run(username, username, `${username}@lab.example`).lastInsertRowid,
    );
  const ids = { reader: user("reader_one"), editor: user("operator_one") };
  fixture.db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(ids.editor, ids.editor);
  signIn = (who) => {
    session = createSession(fixture.db, ids[who] as never);
  };
  signIn("reader");

  const editor = { userId: ids.editor } as unknown as EquipmentEditorCaller;
  machine = equipment.createEquipment(editor, {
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
  });
  store = () => void storeEquipmentManual(editor, machine, "식각 장비.pdf", PDF);
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("a machine's page", () => {
  it("offers a reader the download with its size, and no way to change it", async () => {
    store();
    const document = await detailPage();
    expect(manualFact(document, "사용법 PDF")).toBe("1.50 KiB");
    expect(manualControls(document)).toEqual(["RIE 1 · 사용법 PDF 내려받기"]);
    expect(document.querySelector(`a[href="/api/beta/equipment/${machine}/manual"]`)).not.toBeNull();
  });

  it("says nothing about a manual to a reader while there is none", async () => {
    const document = await detailPage();
    expect(manualFact(document, "사용법 PDF")).toBeNull();
    expect(manualControls(document)).toEqual([]);
  });

  it("gives an editor the upload alone, then the download, replace and delete", async () => {
    signIn("editor");
    expect(manualControls(await detailPage())).toEqual(["RIE 1 · 사용법 PDF 올리기"]);
    store();
    expect(manualControls(await detailPage())).toEqual([
      "RIE 1 · 사용법 PDF 내려받기",
      "RIE 1 · 사용법 PDF 바꾸기",
      "RIE 1 · 사용법 PDF 삭제",
    ]);
  });

  it("reads in English", async () => {
    store();
    lang = "en";
    const document = await detailPage();
    expect(manualFact(document, "Manual (PDF)")).toBe("1.50 KiB");
    expect(manualControls(document)).toEqual(["RIE 1 · Download manual (PDF)"]);
  });
});

it("leaves the manual off the list's cards", async () => {
  store();
  const document = documentOf(await list({ searchParams: Promise.resolve({}) }));
  expect(document.body.textContent).toContain("RIE 1");
  expect(document.body.innerHTML).not.toMatch(/PDF|manual/i);
});

describe("while a manual uploads", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("says so until the server answers, and then says why it was refused", async () => {
    const { default: EquipmentFileControls } = await import("@/app/(beta)/equipment/[id]/EquipmentFileControls");
    const view = new JSDOM("<!doctype html><body><div id=root></div></body>").window;
    let answer!: (response: Response) => void;
    vi.stubGlobal("window", view);
    vi.stubGlobal("document", view.document);
    vi.stubGlobal("HTMLElement", view.HTMLElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = resolve)));
    const root = createRoot(view.document.getElementById("root")!);
    act(() =>
      root.render(
        <Provider initialLang="ko">
          <EquipmentFileControls id={1} file="manual" subject="RIE 1" stored={false} />
        </Provider>,
      ),
    );
    const input = view.document.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", { value: [new File(["%PDF-"], "m.pdf")] });
    const status = () => view.document.querySelector("[role=status]")?.textContent ?? null;

    expect(status()).toBeNull();
    await act(async () => void input.dispatchEvent(new view.Event("change", { bubbles: true })));
    expect(status()).toBe("올리는 중...");
    expect(input.disabled).toBe(true);

    await act(async () =>
      answer(Response.json({ error: { code: "equipment_manual_too_large" } }, { status: 413 })),
    );
    expect(status()).toBeNull();
    expect(view.document.body.textContent).toContain("64 MiB");
    expect(input.disabled).toBe(false);
    act(() => root.unmount());
  });
});
