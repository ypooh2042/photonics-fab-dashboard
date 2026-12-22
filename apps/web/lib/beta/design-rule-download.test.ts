import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate } from "@/lib/i18n";
import { DESIGN_RULE_DOCUMENTS } from "./design-rule-documents";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The four documents as a designer's browser actually receives them, taken
 * through the real route rather than asserted on the table behind it.
 *
 * Two things here cannot be shown by reading the table. The content type and
 * the Korean `filename*` are the whole of what makes the download usable, and
 * the dynamic segment is this unit's one new path from a request to the
 * filesystem, so what an unknown segment does is a property of the boundary and
 * not of the registry.
 *
 * Under lib/ because apps/web/vitest.config.ts collects lib/**\/*.test.ts, so a
 * file beside the route would never run. layout-preview-download.test.ts says
 * the same thing and is the fixture this copies.
 */

/** The cookie the mocked next/headers hands back, so each case picks who is asking. */
let cookie: string | undefined;
/** The reader's language cookie, which is what the toggle sets. */
let langCookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "fab_user" && cookie
        ? { name, value: cookie }
        : name === "lang" && langCookie
          ? { name, value: langCookie }
          : undefined,
  }),
}));

type Modules = {
  createSession: typeof import("./session").createSession;
  GET: typeof import("@/app/api/beta/design-rules/[document]/route").GET;
};

let fixture: MigratedDb;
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

/** The bytes the operator places by hand, planted under the data root this fixture owns. */
function place(diskName: string, bytes: string): void {
  const root = path.join(fixture.dataRoot, "design-rules");
  mkdirSync(root, { recursive: true });
  writeFileSync(path.join(root, diskName), bytes);
}

/** The name the browser saves the file as: the `filename*` half every current browser reads. */
function savedAs(response: Response): string {
  const disposition = response.headers.get("content-disposition")!;
  const extended = /filename\*=UTF-8''(\S+)$/.exec(disposition)!;
  return decodeURIComponent(extended[1]);
}

function get(segment: string): Promise<Response> {
  return mod.GET(new Request(`http://localhost/api/beta/design-rules/${segment}`), {
    params: Promise.resolve({ document: segment }),
  });
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  langCookie = undefined;
  vi.resetModules();
  const session = await import("./session");
  const route = await import("@/app/api/beta/design-rules/[document]/route");
  mod = { createSession: session.createSession, GET: route.GET };
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("the documents the notices page hands out", () => {
  it("answers the dicing request form as a pptx, under the name the lab calls it", async () => {
    signIn();
    const { diskName, downloadName } = DESIGN_RULE_DOCUMENTS.dicing_request_example_pptx;
    place(diskName, "PPTX BYTES");

    const response = await get("dicing_request_example_pptx");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    expect(await response.text()).toBe("PPTX BYTES");

    // The half every current browser reads, holding a name no ASCII header can
    // carry. This is the whole reason the file on disk is allowed a Latin name.
    expect(savedAs(response)).toBe(translate(downloadName, "ko"));
    expect(savedAs(response)).toBe("다이싱_의뢰서_예시.pptx");
  });

  it("saves it under its English name for a reader who switched the site to English", async () => {
    signIn();
    langCookie = "en";
    place(DESIGN_RULE_DOCUMENTS.dicing_request_example_pptx.diskName, "PPTX BYTES");
    place(DESIGN_RULE_DOCUMENTS.dicing_request_example_pdf.diskName, "PDF BYTES");

    expect(savedAs(await get("dicing_request_example_pptx"))).toBe("dicing_request_example.pptx");
    expect(savedAs(await get("dicing_request_example_pdf"))).toBe("dicing_request_example.pdf");
  });

  it("answers the same example as a PDF, and base.gds as it always did", async () => {
    signIn();
    place(DESIGN_RULE_DOCUMENTS.dicing_request_example_pdf.diskName, "PDF BYTES");
    place(DESIGN_RULE_DOCUMENTS.base_gds.diskName, "GDS BYTES");

    const asPdf = await get("dicing_request_example_pdf");
    expect(asPdf.status).toBe(200);
    expect(asPdf.headers.get("content-type")).toBe("application/pdf");

    const template = await get("base_gds");
    expect(template.status).toBe(200);
    expect(template.headers.get("content-type")).toBe("application/octet-stream");
    expect(template.headers.get("content-disposition")).toContain('filename="base.gds"');
  });

  /**
   * The dicing mark, which a designer takes off the layout rules and draws into
   * the layer they expose. Its bytes come back whole and under the same type
   * base.gds answers with, because the two are one file format and a browser
   * handed two answers for it would open one of them wrong.
   */
  it("answers the dicing mark as a stream, byte for byte, under its own name", async () => {
    signIn();
    place(DESIGN_RULE_DOCUMENTS.mark_gds.diskName, "MARK GDS BYTES");

    const response = await get("mark_gds");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-length")).toBe("14");
    expect(await response.text()).toBe("MARK GDS BYTES");
    expect(response.headers.get("content-disposition")).toContain('filename="mark.gds"');
  });

  /**
   * The state the page is built around. Nothing is in git, so until the
   * operator places a file this is what the route says, and it is an ordinary
   * answer rather than a 500.
   */
  it("answers not_found for a document nobody has placed, without a 500", async () => {
    signIn();

    const response = await get("base_gds");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: "not_found" } });
  });

  /**
   * THE ONE THING THE DYNAMIC SEGMENT HAD TO NOT DO. The filename reaching the
   * filesystem is a literal out of the table, and the segment only ever picks
   * a row, so a traversal is refused by the enum at the boundary rather than
   * resolved against the data root.
   */
  it("refuses a segment that is not a document, and reads nothing", async () => {
    signIn();
    place("base.gds", "GDS BYTES");

    for (const segment of ["../../fab_dashboard.sqlite", "base-gds", "base.gds", "field_pitch", ""]) {
      const response = await get(segment);
      expect(response.status, segment).toBe(400);
      expect((await response.json()).error.code, segment).toBe("invalid_input");
    }
  });

  it("serves nobody who is not signed in, whatever they ask for", async () => {
    place(DESIGN_RULE_DOCUMENTS.base_gds.diskName, "GDS BYTES");

    const response = await get("base_gds");

    expect(response.status).toBe(401);
  });
});
