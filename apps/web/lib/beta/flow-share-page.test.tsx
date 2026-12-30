import type { ReactElement } from "react";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE, signSession } from "@/lib/auth";
import { localPath } from "@/lib/local-path";
import { proxy } from "@/proxy";
import nextConfig from "../../next.config";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The page a share link opens and every door in front of it, through the real
 * page and the real routes: the shared password, the account, and what a reader
 * who is through both still cannot have.
 */

let cookie: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fab_user" && cookie ? { name, value: cookie } : undefined),
  }),
}));

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirected to ${to}`);
  }
}

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
  notFound: () => {
    throw new Error("notFound");
  },
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

type Modules = typeof import("./flows") &
  typeof import("./flow-shares") &
  typeof import("./layouts") &
  typeof import("./session") &
  typeof import("./testing/ready-layout") & {
    LanguageProvider: typeof import("@/components/LanguageContext").LanguageProvider;
    page: typeof import("@/app/(beta)/share/[token]/page");
    preview: Handler;
    files: Handler;
    requestSheet: Handler;
    flows: Handler;
    shares: Handler;
  };

const ONE_PIXEL_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

let fixture: MigratedDb;
let mod: Modules;
let owner: ActiveCaller;
let reader: ActiveCaller;

function insertPerson(username: string): ActiveCaller {
  const userId = Number(
    fixture.db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run(username, `사람 ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return { userId, username, displayName: `사람 ${username}`, status: "active", office: "none" } as unknown as ActiveCaller;
}

function signInAs(person: ActiveCaller | null): void {
  cookie = person === null ? undefined : mod.createSession(fixture.db, person.userId as never);
}

/** What a page open on this flow sends with a command about its link. */
function seenOf(chipId: number) {
  const row = fixture.db.prepare("SELECT created_at FROM chips WHERE id = ?").get(chipId) as { created_at: string };
  return { chipId, createdAt: row.created_at };
}

function shareCommand(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowShareCommand(caller, mod.flowShareCommandSchema.parse(wire)).share;
}

function run(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowCommand(caller, mod.flowCommandSchema.parse(wire));
}

function upload(name: string) {
  const box = { xmin: -5, ymin: -5, xmax: 5, ymax: 5 };
  const analysis: LayoutAnalysis = {
    layers: [{ layer: 1, datatype: 0, area_um2: 100, bbox: box }],
    svg: "<svg xmlns='http://www.w3.org/2000/svg'/>",
    png_base64: ONE_PIXEL_PNG,
    overall_bbox: box,
  };
  return mod.readyLayout(owner, { originalFilename: name, gds: Buffer.from("GDS"), analysis, tone: null });
}

/** A flow with a layout, one dicing step holding a request sheet, and a link. */
function scene() {
  const layout = upload("ring.gds");
  const chip = run(owner, {
    type: "create_chip",
    name: "run A3",
    layoutId: layout.id,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip.id;
  run(owner, { type: "set_chip_tags", chipId: chip, tags: ["ring"] });
  const step = run(owner, { type: "add_step", chipId: chip, stepType: "dicing", atPosition: 1 }).step;
  if (step === null) throw new Error("no step");
  run(owner, {
    type: "set_step",
    stepId: step.id,
    plannedParams: {},
    plannedMaterials: {},
    note: "천천히",
    actualParams: {},
  });
  const share = shareCommand(owner, { type: "share", ...seenOf(chip) });
  if (share === null) throw new Error("no link");
  return { layout, chip, step: step.id, token: share.token };
}

function pageOf(token: string): Promise<ReactElement> {
  return mod.page.default({ params: Promise.resolve({ token }) });
}

async function textOf(token: string): Promise<string> {
  const html = await htmlOf(token);
  return (new JSDOM(html).window.document.body.textContent ?? "").replaceAll("\u00a0", " ");
}

async function htmlOf(token: string): Promise<string> {
  const { LanguageProvider } = mod;
  return renderToStaticMarkup(<LanguageProvider initialLang="ko">{await pageOf(token)}</LanguageProvider>);
}

async function redirectOf(token: string): Promise<string> {
  try {
    await pageOf(token);
  } catch (error) {
    if (error instanceof Redirected) return error.to;
    throw error;
  }
  return "opened";
}

async function statusOf(handler: Handler, params: Record<string, string>, body?: unknown): Promise<number> {
  const request = new Request("http://fab.test/", body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
  return (await handler(request, { params: Promise.resolve(params) })).status;
}

beforeEach(async () => {
  vi.stubEnv("SESSION_SECRET", "a-secret-for-this-test-only");
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  cookie = undefined;
  vi.resetModules();
  mod = {
    ...(await import("./flows")),
    ...(await import("./flow-shares")),
    ...(await import("./layouts")),
    ...(await import("./session")),
    ...(await import("./testing/ready-layout")),
    // Loaded with the page, so both hold the one context.
    LanguageProvider: (await import("@/components/LanguageContext")).LanguageProvider,
    page: await import("@/app/(beta)/share/[token]/page"),
    preview: (await import("@/app/api/beta/flow-shares/[token]/preview/route")).GET as Handler,
    files: (await import("@/app/api/beta/files/[id]/route")).GET as Handler,
    requestSheet: (await import("@/app/api/beta/step-files/[id]/route")).GET as Handler,
    flows: (await import("@/app/api/beta/flows/route")).POST as Handler,
    shares: (await import("@/app/api/beta/flow-shares/route")).POST as Handler,
  };
  owner = insertPerson("owner_one");
  reader = insertPerson("reader_one");
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
  vi.unstubAllEnvs();
});

describe("the two doors in front of a link", () => {
  it("asks for the shared password first and comes back to the link", async () => {
    const { token } = scene();
    const link = `/share/${token}`;
    const refused = await proxy(new NextRequest(new URL(link, "http://fab.test")));
    const to = new URL(refused.headers.get("location") ?? "", "http://fab.test");
    expect(to.pathname).toBe("/login");
    expect(localPath(to.searchParams.get("next"))).toBe(link);

    const passed = await proxy(
      new NextRequest(new URL(link, "http://fab.test"), {
        headers: { cookie: `${SESSION_COOKIE}=${await signSession("viewer")}` },
      }),
    );
    expect(passed.headers.get("location")).toBeNull();
  });

  it("asks for an account second and comes back to the link", async () => {
    const { token } = scene();
    signInAs(null);
    const to = new URL(await redirectOf(token), "http://fab.test");
    expect(to.pathname).toBe("/signin");
    expect(localPath(to.searchParams.get("next"))).toBe(`/share/${token}`);
    expect(await statusOf(mod.preview, { token })).toBe(401);
  });

  it.each([
    ["pending", "/pending"],
    ["suspended", "/pending"],
    ["reset_required", "/password"],
  ])("does not open for a %s account, page or picture", async (status, to) => {
    const { token } = scene();
    signInAs(reader);
    fixture.db.prepare("UPDATE users SET status = ? WHERE id = ?").run(status, reader.userId);
    expect(await redirectOf(token)).toBe(to);
    expect(await statusOf(mod.preview, { token })).toBe(403);
  });

  it.each(["pending", "suspended", "reset_required"])("takes no command from a %s account about its own flow", async (status) => {
    const { chip, token } = scene();
    signInAs(owner);
    fixture.db.prepare("UPDATE users SET status = ? WHERE id = ?").run(status, owner.userId);
    for (const type of ["read", "share", "stop"]) {
      expect(await statusOf(mod.shares, {}, { type, ...seenOf(chip), token }), type).toBe(403);
    }
    expect(fixture.db.prepare("SELECT token FROM flow_shares").all()).toEqual([{ token }]);
  });

  it("tells the browser from the first byte not to name the link to anybody, and says so nowhere else", async () => {
    const policyOf = async (address: string) =>
      (await unstable_getResponseFromNextConfig({ url: `http://fab.test${address}`, nextConfig })).headers.get("referrer-policy");
    expect(await policyOf(`/share/${"t".repeat(43)}`)).toBe("no-referrer");
    for (const other of ["/", "/chips", "/chips/3", "/login", "/signin", "/share", "/shared/x", "/api/beta/flows"]) {
      expect(await policyOf(other), other).toBeNull();
    }
  });
});

describe("the page", () => {
  it("says the flow, its owner, what it is on, its tags, its steps and when the link ends", async () => {
    const { token } = scene();
    signInAs(reader);
    const text = await textOf(token);
    const ends = mod.readSharedFlow(reader, token, "ko")?.endsAt ?? "no end";
    for (const said of ["run A3", "사람 owner_one", "직접 공정", "SiN300", "ring", "ring.gds", "1. 칩 다이싱", "천천히", "0/1 스텝 완료", ends]) {
      expect(text, said).toContain(said);
    }
  });

  it("holds nothing to press, no file of the owner's and no request sheet", async () => {
    const { token } = scene();
    signInAs(reader);
    const { document } = new JSDOM(await htmlOf(token)).window;
    expect(document.querySelectorAll("button, a, input, form, select, textarea")).toHaveLength(0);
    expect([...document.querySelectorAll("img")].map((image) => image.getAttribute("src"))).toEqual([
      `/api/beta/flow-shares/${token}/preview`,
    ]);
  });

  it("opens for the owner as it does for everybody", async () => {
    const { token } = scene();
    signInAs(reader);
    const theirs = await htmlOf(token);
    signInAs(owner);
    expect(await htmlOf(token)).toBe(theirs);
  });

  it("is one page for every link that does not open", async () => {
    const stopped = scene();
    shareCommand(owner, { type: "stop", ...seenOf(stopped.chip), token: stopped.token });
    const expired = scene();
    fixture.db
      .prepare("UPDATE flow_shares SET created_at = datetime('now', '-31 days'), expires_at = datetime('now', '-1 days')")
      .run();
    const deleted = scene();
    run(owner, { type: "delete_chip", chipId: deleted.chip, confirmName: "run A3" });

    signInAs(reader);
    const pages = [
      await htmlOf("A".repeat(43)),
      await htmlOf("not-a-token"),
      await htmlOf(stopped.token),
      await htmlOf(expired.token),
      await htmlOf(deleted.token),
    ];
    expect(new Set(pages).size).toBe(1);
    expect(pages[0]).toContain("새 링크를 받으세요");
    expect(pages[0]).not.toContain("run A3");
  });

  it("keeps the flow's name out of the title and its own address out of the referrer", () => {
    expect(mod.page.metadata).toEqual({ referrer: "no-referrer" });
    expect("generateMetadata" in mod.page).toBe(false);
  });
});

describe("what a link holder still cannot have", () => {
  it("gets the picture and none of the layout's files", async () => {
    const { token, layout } = scene();
    signInAs(reader);
    const answer = await mod.preview(new Request("http://fab.test/"), { params: Promise.resolve({ token }) });
    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("image/png");
    expect(answer.headers.get("cache-control")).toContain("no-store");
    expect(answer.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await answer.arrayBuffer()).toString("base64")).toBe(ONE_PIXEL_PNG);
    for (const id of [layout.gdsFileId, layout.patternSvgFileId, layout.previewFileId]) {
      expect(await statusOf(mod.files, { id: String(id) })).toBe(404);
    }
  });

  it("cannot reach another layout's picture by naming its file in the link's route", async () => {
    const { token } = scene();
    const other = upload("other.gds");
    signInAs(reader);
    for (const named of [String(other.previewFileId), `${token}/${other.previewFileId}`, `${token}?id=${other.previewFileId}`]) {
      expect(await statusOf(mod.preview, { token: named })).toBe(404);
    }
  });

  it("is refused the dicing request sheet its owner is given", async () => {
    const { step } = scene();
    const sheet = Number(
      fixture.db
        .prepare(
          `INSERT INTO step_files (flow_step_id, owner_user_id, uploaded_by_user_id, original_filename, relative_path, content_type, byte_size, sha256)
           VALUES (?, ?, ?, 'request.pdf', 's1.pdf', 'application/pdf', 3, ?)`,
        )
        .run(step, owner.userId, owner.userId, "0".repeat(64)).lastInsertRowid,
    );
    const at = path.join(fixture.dataRoot, "step-requests");
    if (!existsSync(at)) mkdirSync(at);
    writeFileSync(path.join(at, "s1.pdf"), "pdf");
    signInAs(owner);
    expect(await statusOf(mod.requestSheet, { id: String(sheet) })).toBe(200);
    signInAs(reader);
    expect(await statusOf(mod.requestSheet, { id: String(sheet) })).toBe(404);
  });

  it("is refused every write to the flow, and the link's own three commands", async () => {
    const { chip, step, token } = scene();
    signInAs(reader);
    const writes = [
      { type: "rename_chip", chipId: chip, name: "taken" },
      { type: "set_chip_tags", chipId: chip, tags: [] },
      { type: "set_flow_progress", chipId: chip, doneThrough: 1 },
      { type: "set_chip_completion", chipId: chip, completed: true },
      { type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 },
      { type: "duplicate_step", stepId: step },
      { type: "move_block", stepId: step, toPosition: 1 },
      { type: "delete_chip", chipId: chip, confirmName: "run A3" },
    ];
    for (const write of writes) expect(await statusOf(mod.flows, {}, write), write.type).toBe(404);
    for (const type of ["read", "share", "stop"]) {
      expect(await statusOf(mod.shares, {}, { type, ...seenOf(chip), token }), type).toBe(404);
    }
    expect(shareCommand(owner, { type: "read", ...seenOf(chip) })?.token).toBe(token);
  });

  it("loses the picture with the link", async () => {
    const { token, chip } = scene();
    shareCommand(owner, { type: "stop", ...seenOf(chip), token });
    signInAs(reader);
    expect(await statusOf(mod.preview, { token })).toBe(404);
  });
});
