import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The photomask order form as a designer's browser actually receives it, taken
 * through the real route rather than asserted on the module behind it.
 *
 * Three things here cannot be shown by reading the registry. The content type
 * and the Korean `filename*` are the whole of what makes the download usable,
 * the `attachment` disposition is what keeps a browser from opening an office
 * document in a viewer inside this origin, and the dynamic segment is a path
 * from a request to the filesystem, so what an unknown segment does is a
 * property of the boundary and not of the registry.
 *
 * Under lib/ because apps/web/vitest.config.ts collects lib/**\/*.test.ts, so a
 * file beside the route would never run. design-rule-download.test.ts says the
 * same thing and is the fixture this copies.
 */

const FORM = "Mask발주신청서_소속_이름.xls";
const FORM_TYPE = "application/vnd.ms-excel";

/** The cookie the mocked next/headers hands back, so each case picks who is asking. */
let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

type Modules = {
  createSession: typeof import("./session").createSession;
  GET: typeof import("@/app/api/beta/step-attachments/[type]/[file]/route").GET;
};

let fixture: MigratedDb;
let docs: string;
let mod: Modules;

function signIn(): void {
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES ('designer_one', 'Designer One', 'designer_one@lab.example', 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run().lastInsertRowid,
  );
  cookie = mod.createSession(fixture.db, userId as never);
}

/** The document, which is the registry. It is gitignored, so the test writes its own. */
function writeDocument(stepType: string, body: string): void {
  const dir = path.join(docs, stepType);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "step-descriptions.md"), `# ${stepType}\n\n${body}\n`);
}

/** The bytes the operator places by hand, planted under the data root this fixture owns. */
function place(stepType: string, file: string, bytes: string): void {
  const dir = path.join(fixture.dataRoot, "step-files", stepType);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, file), bytes);
}

function get(type: string, file: string): Promise<Response> {
  return mod.GET(
    new Request(
      `http://localhost/api/beta/step-attachments/${type}/${encodeURIComponent(file)}`,
    ),
    { params: Promise.resolve({ type, file }) },
  );
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  docs = path.join(fixture.dataRoot, "docs");
  process.env.STEP_DESCRIPTIONS_ROOT = docs;
  cookie = undefined;
  vi.resetModules();
  const session = await import("./session");
  const route = await import("@/app/api/beta/step-attachments/[type]/[file]/route");
  mod = { createSession: session.createSession, GET: route.GET };
  writeDocument("photolitho", `[[${FORM}|양식 내려받기]]`);
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
  delete process.env.STEP_DESCRIPTIONS_ROOT;
});

describe("the form the photolithography document hands out", () => {
  it("answers the order form as a spreadsheet the browser saves under its Korean name", async () => {
    signIn();
    place("photolitho", FORM, "XLSX BYTES");

    const response = await get("photolitho", FORM);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(FORM_TYPE);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("XLSX BYTES");

    const disposition = response.headers.get("content-disposition")!;
    // A spreadsheet is saved and filled in, never opened in a viewer inside
    // this origin, which is the one deliberate difference from the photo route.
    expect(disposition.startsWith("attachment;")).toBe(true);
    // The half every current browser reads, holding a name no ASCII header can
    // carry. Without it a Korean name arrives on disk as its own escape
    // sequence, which is what /api/beta/design-rules/[document] measured.
    const extended = /filename\*=UTF-8''(\S+)$/.exec(disposition)!;
    expect(decodeURIComponent(extended[1])).toBe(FORM);
  });

  /**
   * The state the page is built around. `data/` is gitignored whole, so until
   * the operator places the file this is what the route says, and it is an
   * ordinary answer rather than a 500.
   */
  it("answers not_found for a file nobody has placed, without a 500", async () => {
    signIn();

    const response = await get("photolitho", FORM);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: "not_found" } });
  });

  /**
   * THE ONE THING THE DYNAMIC SEGMENTS HAD TO NOT DO. The step type is an enum
   * at the boundary, so a segment that is not one of the seven is a 400 before
   * the handler runs, and the file name is looked up in the document's own list
   * rather than resolved against the data root. The traversal below is planted
   * on disk first, so a route that joined what it was given would answer 200.
   */
  it("reads nothing for a segment the document does not name", async () => {
    signIn();
    place("photolitho", FORM, "XLSX BYTES");

    const unknownType = await get("photolithography", FORM);
    expect(unknownType.status).toBe(400);
    expect((await unknownType.json()).error.code).toBe("invalid_input");

    for (const file of ["../../fab_dashboard.sqlite", "../step-photos/form-1.png", "form.xlsx"]) {
      const response = await get("photolitho", file);
      expect(response.status, file).toBe(404);
    }
  });

  /**
   * An embedded picture is a figure the page draws, not a file this route hands
   * out, so the two registries over one document cannot be made to overlap from
   * the outside.
   */
  it("refuses a name the document embeds rather than links", async () => {
    signIn();
    writeDocument("photolitho", "![[form-1.png|680]]");
    place("photolitho", "form-1.png", "PNG BYTES");

    const response = await get("photolitho", "form-1.png");

    expect(response.status).toBe(404);
  });

  it("serves nobody who is not signed in, whatever they ask for", async () => {
    place("photolitho", FORM, "XLSX BYTES");

    const response = await get("photolitho", FORM);

    expect(response.status).toBe(401);
  });
});
