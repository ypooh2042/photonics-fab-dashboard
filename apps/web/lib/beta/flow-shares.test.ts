import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLOW_SHARE_DAYS } from "./flow-shares-link";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller, AdminCaller, EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** Who can make, stop and open a flow's read-only link, and for how long. */

type Modules = typeof import("./flows") &
  typeof import("./account-removal") &
  typeof import("./flow-shares") &
  typeof import("./flow-readout") &
  typeof import("./equipment") &
  typeof import("./layouts") &
  typeof import("./testing/ready-layout") &
  typeof import("@/lib/db");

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
        `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status, storage_quota_bytes)
         VALUES (?, ?, ?, ?, 'not-a-real-hash', 'active', 2147483648)`,
      )
      .run(username, `사람 ${username}`, `Person ${username}`, `${username}@lab.example`).lastInsertRowid,
  );
  return { userId, username, displayName: `사람 ${username}`, status: "active", office: "none" } as unknown as ActiveCaller;
}

function run(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowCommand(caller, mod.flowCommandSchema.parse(wire));
}

function chipOf(caller: ActiveCaller, name: string, layoutId: number | null = null) {
  return run(caller, {
    type: "create_chip",
    name,
    layoutId,
    ebeamMode: "self_run",
    substrate: { kind: "typed", text: "SiN300" },
  }).chip.id;
}

function upload(caller: ActiveCaller, name: string, png = ONE_PIXEL_PNG) {
  const box = { xmin: -5, ymin: -5, xmax: 5, ymax: 5 };
  const analysis: LayoutAnalysis = {
    layers: [{ layer: 1, datatype: 0, area_um2: 100, bbox: box }],
    svg: "<svg xmlns='http://www.w3.org/2000/svg'/>",
    png_base64: png,
    overall_bbox: box,
  };
  return mod.readyLayout(caller, { originalFilename: name, gds: Buffer.from("GDS"), analysis, tone: null });
}

/** What a page open on this flow sends with every command about its link. */
function seenOf(chipId: number): { readonly chipId: number; readonly createdAt: string } {
  const row = fixture.db.prepare("SELECT created_at FROM chips WHERE id = ?").get(chipId) as { created_at: string };
  return { chipId, createdAt: row.created_at };
}

function command(caller: ActiveCaller, wire: unknown) {
  return mod.runFlowShareCommand(caller, mod.flowShareCommandSchema.parse(wire)).share;
}

function share(caller: ActiveCaller, chipId: number) {
  const made = command(caller, { type: "share", ...seenOf(chipId) });
  if (made === null) throw new Error("no link was made");
  return made;
}

const stop = (caller: ActiveCaller, chipId: number, token: string) =>
  command(caller, { type: "stop", ...seenOf(chipId), token });
const linkNow = (caller: ActiveCaller, chipId: number) => command(caller, { type: "read", ...seenOf(chipId) });

/** Moves a link's whole month back, so that this much of it is left. */
function leave(chipId: number, seconds: number): void {
  fixture.db
    .prepare(
      `UPDATE flow_shares SET created_at = datetime('now', ?, ?), expires_at = datetime('now', ?) WHERE chip_id = ?`,
    )
    .run(`${seconds} seconds`, `-${FLOW_SHARE_DAYS} days`, `${seconds} seconds`, chipId);
}

function audits(): readonly { actor: string; action: string; entity_type: string; entity_id: number; after_json: string }[] {
  return fixture.db
    .prepare("SELECT actor, action, entity_type, entity_id, after_json FROM audit_log WHERE action LIKE 'flow_share.%' ORDER BY id")
    .all() as never;
}

function codeOf(work: () => unknown): string {
  try {
    work();
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
  return "accepted";
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  mod = {
    ...(await import("./flows")),
    ...(await import("./account-removal")),
    ...(await import("./flow-shares")),
    ...(await import("./flow-readout")),
    ...(await import("./equipment")),
    ...(await import("./layouts")),
    ...(await import("./testing/ready-layout")),
    ...(await import("@/lib/db")),
  };
  owner = insertPerson("owner_one");
  reader = insertPerson("reader_one");
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("making a link", () => {
  it("lasts thirty days and its token is 32 random bytes with nothing of the chip in it", () => {
    const chip = chipOf(owner, "run A3");
    const made = share(owner, chip);
    expect(Buffer.from(made.token, "base64url")).toHaveLength(32);
    const row = fixture.db
      .prepare("SELECT julianday(expires_at) - julianday(created_at) AS days FROM flow_shares WHERE chip_id = ?")
      .get(chip) as { days: number };
    expect(row.days).toBeCloseTo(30, 6);
  });

  it("answers a second press with the same link and the same end, and records one", () => {
    const chip = chipOf(owner, "run A3");
    const first = share(owner, chip);
    leave(chip, 600);
    const held = linkNow(owner, chip);
    expect(share(owner, chip)).toEqual(held);
    expect(held?.token).toBe(first.token);
    expect(audits()).toHaveLength(1);
  });

  it("makes a new address after a stop and after the month, and the old one stays shut", () => {
    const chip = chipOf(owner, "run A3");
    const first = share(owner, chip);
    stop(owner, chip, first.token);
    const second = share(owner, chip);
    leave(chip, -1);
    const third = share(owner, chip);

    expect(new Set([first.token, second.token, third.token]).size).toBe(3);
    expect(mod.readSharedFlow(reader, first.token, "ko")).toBeNull();
    expect(mod.readSharedFlow(reader, second.token, "ko")).toBeNull();
    expect(mod.readSharedFlow(reader, third.token, "ko")?.flow.chip.id).toBe(chip);
  });

  it("refuses somebody else's flow, to share, to stop and to look at", () => {
    const chip = chipOf(owner, "run A3");
    expect(codeOf(() => share(reader, chip))).toBe("not_found");
    const { token } = share(owner, chip);
    expect(codeOf(() => share(reader, chip))).toBe("not_found");
    expect(codeOf(() => stop(reader, chip, token))).toBe("not_found");
    expect(codeOf(() => linkNow(reader, chip))).toBe("not_found");
    expect(mod.readSharedFlow(reader, token, "ko")).not.toBeNull();
  });

  it("leaves the flow's modified time alone", () => {
    const chip = chipOf(owner, "run A3");
    fixture.db.prepare("UPDATE chips SET updated_at = '2026-01-05 01:00:00' WHERE id = ?").run(chip);
    stop(owner, chip, share(owner, chip).token);
    expect(fixture.db.prepare("SELECT updated_at FROM chips WHERE id = ?").get(chip)).toEqual({
      updated_at: "2026-01-05 01:00:00",
    });
  });
});

/** The same flow and the same link, looked at by a page that was drawn a while ago. */
describe("a page left open", () => {
  it("cannot stop the link that was made after the one it shows", () => {
    const chip = chipOf(owner, "run A3");
    const shown = share(owner, chip);
    stop(owner, chip, shown.token);
    const next = share(owner, chip);

    expect(codeOf(() => stop(owner, chip, shown.token))).toBe("stale_state");
    expect(linkNow(owner, chip)).toEqual(next);
    expect(mod.readSharedFlow(reader, next.token, "ko")).not.toBeNull();
    expect(audits().map((row) => row.action)).toEqual([
      "flow_share.created",
      "flow_share.stopped",
      "flow_share.created",
    ]);
  });

  it("is told a link is stopped when it already was, or when it had run out", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    leave(chip, -1);
    expect(stop(owner, chip, token)).toBeNull();
    stop(owner, chip, share(owner, chip).token);
    expect(stop(owner, chip, token)).toBeNull();
    expect(audits().map((row) => row.action)).toEqual(["flow_share.created", "flow_share.created", "flow_share.stopped"]);
  });

  it("neither shares, stops nor reads the flow that got a deleted one's number", () => {
    const chip = chipOf(owner, "run A3");
    fixture.db.prepare("UPDATE chips SET created_at = datetime(created_at, '-1 hour') WHERE id = ?").run(chip);
    const seen = seenOf(chip);
    run(owner, { type: "delete_chip", chipId: chip, confirmName: "run A3" });
    expect(chipOf(owner, "run B1")).toBe(chip);

    expect(codeOf(() => command(owner, { type: "share", ...seen }))).toBe("not_found");
    expect(linkNow(owner, chip)).toBeNull();
    const { token } = share(owner, chip);
    expect(codeOf(() => command(owner, { type: "stop", ...seen, token }))).toBe("not_found");
    expect(codeOf(() => command(owner, { type: "read", ...seen }))).toBe("not_found");
    expect(linkNow(owner, chip)?.token).toBe(token);
  });
});

/**
 * Another process writing while a link is being read. `fixture.db` is a second
 * connection, and it writes just before each statement of the read in turn, so
 * every place it could cut in is tried.
 */
describe("a read that another connection cuts into", () => {
  /** Runs `read` once for each statement in it, with `write` landing before that one. */
  function cutIntoEach<T>(setUp: () => { readonly read: () => T; readonly write: () => void }): readonly { whole: T; cut: T }[] {
    const seen: { whole: T; cut: T }[] = [];
    for (let at = 1; ; at += 1) {
      const { read, write } = setUp();
      const whole = read();
      const db = mod.getDb();
      const prepare = db.prepare.bind(db);
      let statements = 0;
      const watched = vi.spyOn(db, "prepare").mockImplementation(((source: string) => {
        statements += 1;
        if (statements === at) write();
        return prepare(source);
      }) as typeof db.prepare);
      try {
        const cut = read();
        if (statements < at) return seen;
        seen.push({ whole, cut });
      } finally {
        watched.mockRestore();
      }
    }
  }

  it("shows the flow whole as it was, or no flow", () => {
    const seen = cutIntoEach(() => {
      const chip = chipOf(owner, "run A3", upload(owner, "mine.gds").id);
      const step = run(owner, { type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 }).step?.id;
      run(owner, { type: "set_flow_progress", chipId: chip, doneThrough: 1 });
      run(owner, {
        type: "set_step",
        stepId: step,
        plannedParams: { durationS: 120 },
        plannedMaterials: {},
        note: "mine",
        actualParams: { stepHeightAfterStripNm: 182 },
      });
      const { token } = share(owner, chip);
      const theirs = upload(reader, "theirs.gds").id;
      return {
        read: () => mod.readSharedFlow(reader, token, "ko"),
        // The link stopped, the flow deleted, and its numbers given to somebody else's.
        write: () => {
          fixture.db.prepare("DELETE FROM flow_shares WHERE chip_id = ?").run(chip);
          fixture.db
            .prepare("UPDATE chips SET owner_user_id = ?, name = 'theirs', layout_id = ? WHERE id = ?")
            .run(reader.userId, theirs, chip);
          fixture.db
            .prepare(`UPDATE flow_steps SET note = 'theirs', actual_params = '{"stepHeightAfterStripNm":999}' WHERE id = ?`)
            .run(step);
        },
      };
    });
    expect(seen.length).toBeGreaterThan(5);
    for (const [at, { whole, cut }] of seen.entries()) {
      if (cut !== null) expect(cut, `cut in before statement ${at + 1}`).toEqual(whole);
    }
    expect(seen.at(-1)?.cut).not.toBeNull();
  });

  it("shows a booked chip at the size and current of the slot it was in, or no flow", () => {
    const seen = cutIntoEach(() => {
      const chip = chipOf(owner, "run A3");
      fixture.db.prepare("UPDATE chips SET ebeam_mode = 'commissioned' WHERE id = ?").run(chip);
      const insert = (sql: string, ...values: unknown[]) => Number(fixture.db.prepare(sql).run(...values).lastInsertRowid);
      const body = insert("INSERT INTO commissions (chip_id) VALUES (?)", chip);
      const step = "INSERT INTO flow_steps (chip_id, commission_id, position, step_type, planned_params) VALUES (?, ?, ?, ?, ?)";
      insert(step, chip, null, 1, "chip_prep", JSON.stringify({ chipWidthMm: 20, chipHeightMm: 20 }));
      insert(step, chip, body, 2, "ebeam_litho", JSON.stringify({ beamCurrentNa: 2 }));
      const slot = insert(
        `INSERT INTO slots (opened_by, step_type, duration_minutes, on_date, beam_current_na, requirement_set)
         VALUES (?, 'ebeam_litho', 240, '2026-12-01', 5, 'kanc_ebeam_v1')`,
        owner.userId,
      );
      insert("INSERT INTO bookings (commission_id, slot_id, booked_by, reserved_minutes) VALUES (?, ?, ?, 20)", body, slot, owner.userId);
      const { token } = share(owner, chip);
      return {
        read: () => mod.readSharedFlow(reader, token, "ko")?.readout ?? null,
        write: () => {
          fixture.db.prepare("DELETE FROM flow_shares WHERE chip_id = ?").run(chip);
          fixture.db.prepare("UPDATE slots SET beam_current_na = 10, requirement_set = NULL WHERE id = ?").run(slot);
        },
      };
    });
    expect(JSON.stringify(seen[0].whole)).toMatch(/22\u00a0mm.*5\u00a0nA/);
    for (const { whole, cut } of seen) if (cut !== null) expect(cut).toEqual(whole);
    expect(seen.at(-1)?.cut).not.toBeNull();
  });

  it("serves the shared picture, or none", () => {
    const seen = cutIntoEach(() => {
      const chip = chipOf(owner, "run A3", upload(owner, "mine.gds").id);
      const { token } = share(owner, chip);
      const next = upload(owner, "next.gds").id;
      return {
        read: () => mod.readSharedPreview(reader, token),
        write: () => {
          fixture.db.prepare("DELETE FROM flow_shares WHERE chip_id = ?").run(chip);
          fixture.db.prepare("UPDATE chips SET layout_id = ? WHERE id = ?").run(next, chip);
        },
      };
    });
    expect(seen.length).toBeGreaterThan(1);
    for (const { whole, cut } of seen) if (cut !== null) expect(cut).toEqual(whole);
    expect(seen.at(-1)?.cut).not.toBeNull();
  });
});

describe("the audit trail", () => {
  it("names who, which chip and the end, for a making and a stopping, and never the token", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    expect(stop(owner, chip, token)).toBeNull();
    expect(stop(owner, chip, token)).toBeNull();

    const rows = audits();
    expect(rows.map((row) => [row.actor, row.action, row.entity_type, row.entity_id])).toEqual([
      [`user:${owner.userId}`, "flow_share.created", "chips", chip],
      [`user:${owner.userId}`, "flow_share.stopped", "chips", chip],
    ]);
    for (const row of rows) {
      expect(Object.keys(JSON.parse(row.after_json))).toEqual(["expiresAt"]);
      expect(JSON.stringify(row)).not.toContain(token);
    }
  });
});

describe("how long a link opens", () => {
  it("opens until just before the thirtieth day ends and not after", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    leave(chip, 30);
    expect(mod.readSharedFlow(reader, token, "ko")?.flow.chip.name).toBe("run A3");
    expect(mod.listChips(owner).map((row) => row.shared)).toEqual([true]);
    leave(chip, 0);
    expect(mod.readSharedFlow(reader, token, "ko")).toBeNull();
    expect(mod.readSharedPreview(reader, token)).toBeNull();
    expect(linkNow(owner, chip)).toBeNull();
    expect(mod.listChips(owner).map((row) => row.shared)).toEqual([false]);
  });

  it("closes the moment it is stopped, for the owner as well", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    expect(mod.readSharedFlow(owner, token, "ko")).not.toBeNull();
    stop(owner, chip, token);
    expect(mod.readSharedFlow(reader, token, "ko")).toBeNull();
    expect(mod.readSharedFlow(owner, token, "ko")).toBeNull();
  });

  it("does not open the chip that got a deleted one's number", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    run(owner, { type: "delete_chip", chipId: chip, confirmName: "run A3" });
    const next = chipOf(reader, "run B1");
    expect(next).toBe(chip);
    expect(mod.readSharedFlow(reader, token, "ko")).toBeNull();
    expect(linkNow(reader, next)).toBeNull();
  });

  it("closes with its owner's account, which nobody could stop it from, and leaves everybody else's", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    const kept = share(reader, chipOf(reader, "run B1"));
    const admin = insertPerson("admin_one") as AdminCaller;
    mod.retireAccount(admin, owner.userId, "active", "Delete Person owner_one.");

    expect(mod.readSharedFlow(reader, token, "ko")).toBeNull();
    expect(mod.readSharedPreview(reader, token)).toBeNull();
    expect(fixture.db.prepare("SELECT token FROM flow_shares").all()).toEqual([{ token: kept.token }]);
    expect(fixture.db.prepare("SELECT name FROM chips WHERE id = ?").get(chip)).toEqual({ name: "run A3" });
  });

  it("stays open while its owner is only suspended", () => {
    const { token } = share(owner, chipOf(owner, "run A3"));
    fixture.db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(owner.userId);
    expect(mod.readSharedFlow(reader, token, "ko")).not.toBeNull();
  });

  it("answers null for text that is no token", () => {
    for (const token of ["", "x", "a".repeat(43), `${"a".repeat(42)}/`, "' OR 1=1 --"]) {
      expect(mod.readSharedFlow(reader, token, "ko")).toBeNull();
    }
  });
});

describe("what a link shows", () => {
  it("is the flow as it stands now and not as it was when the link was made", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    run(owner, { type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 });
    run(owner, { type: "rename_chip", chipId: chip, name: "run A4" });
    const shared = mod.readSharedFlow(reader, token, "ko");
    expect(shared?.flow.chip.name).toBe("run A4");
    expect(shared?.flow.steps.map((step) => step.stepType)).toEqual(["etch"]);
    expect(shared?.owner).toEqual({ displayName: "사람 owner_one", displayNameEn: "Person owner_one" });
  });

  it("reads as the owner's own listing reads it, etch result included, and only this flow", () => {
    const chip = chipOf(owner, "run A3");
    const other = chipOf(owner, "run A9");
    const machine = mod.createEquipment(owner as EquipmentEditorCaller, {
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
    for (const [at, id] of [chip, other].entries()) {
      const step = run(owner, { type: "add_step", chipId: id, stepType: "etch", atPosition: 1 }).step;
      run(owner, { type: "set_flow_progress", chipId: id, doneThrough: 1 });
      run(owner, {
        type: "set_step",
        stepId: step?.id,
        plannedParams: { durationS: 120 },
        plannedMaterials: {},
        note: `memo ${at}`,
        actualParams: { stepHeightAfterStripNm: 182 },
        equipmentId: machine,
        measuredEquipmentId: null,
      });
    }
    const shared = mod.readSharedFlow(reader, share(owner, chip).token, "ko");
    if (shared === null) throw new Error("the link did not open");
    const { readout } = shared;
    const listed = mod.flowReadouts(owner, "ko").get(chip) ?? [];
    expect(listed.map((step) => ({ ...step, stepId: undefined }))).toEqual(readout);
    // The page hands these to the browser, which has no use for a row's id.
    expect(readout[0]).not.toHaveProperty("stepId");
    expect(readout[0].etchLine).toContain("91");
    expect(JSON.stringify(readout)).not.toContain("memo 1");
  });

  it("names the substrate off 칩 준비 first and off the chip second", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    const name = () => mod.readSharedFlow(reader, token, "ko")?.substrate;
    expect(name()).toContain("SiN300");
    const step = run(owner, { type: "add_step", chipId: chip, stepType: "chip_prep", atPosition: 1 }).step;
    run(owner, {
      type: "set_step",
      stepId: step?.id,
      plannedParams: {},
      plannedMaterials: { substrate: { kind: "typed", text: "Quartz" } },
      note: null,
      actualParams: {},
    });
    expect(name()).toContain("Quartz");
  });

  it("gives the picture of its own layout and never another's", () => {
    const mine = upload(owner, "mine.gds");
    const other = upload(owner, "other.gds");
    const chip = chipOf(owner, "run A3", mine.id);
    const bare = chipOf(owner, "run B1");
    const { token } = share(owner, chip);

    expect(mod.readSharedPreview(reader, token)).toMatchObject({ id: mine.previewFileId, kind: "png" });
    expect(mod.readSharedFlow(reader, token, "ko")?.layout).toEqual({
      name: "mine.gds",
      deleted: false,
      preview: { ratio: 1 },
    });

    run(owner, { type: "set_chip_layout", chipId: chip, layoutId: other.id });
    expect(mod.readSharedPreview(reader, token)?.id).toBe(other.previewFileId);

    const bareToken = share(owner, bare).token;
    expect(mod.readSharedPreview(reader, bareToken)).toBeNull();
    expect(mod.readSharedFlow(reader, bareToken, "ko")?.layout).toBeNull();
  });

  it("serves no file but a PNG, whatever the layout calls its preview", () => {
    const mine = upload(owner, "mine.gds");
    const { token } = share(owner, chipOf(owner, "run A3", mine.id));
    fixture.db.prepare("UPDATE layout_files SET kind = 'svg' WHERE id = ?").run(mine.previewFileId);
    expect(mod.readSharedPreview(reader, token)).toBeNull();
  });

  it("neither names nor draws a layout that is not the flow's owner's", () => {
    const theirs = upload(reader, "theirs.gds");
    const chip = chipOf(owner, "run A3");
    const { token } = share(owner, chip);
    fixture.db.prepare("UPDATE chips SET layout_id = ? WHERE id = ?").run(theirs.id, chip);
    expect(mod.readSharedPreview(reader, token)).toBeNull();
    expect(mod.readSharedFlow(reader, token, "ko")?.layout).toBeNull();
  });

  it("says a layout has no picture, or was deleted, and serves none", () => {
    const plain = upload(owner, "plain.gds", Buffer.from("not a png").toString("base64"));
    const gone = upload(owner, "gone.gds");
    const first = share(owner, chipOf(owner, "run A3", plain.id)).token;
    const second = share(owner, chipOf(owner, "run A4", gone.id)).token;
    mod.deleteLayout(owner, gone.id);

    expect(mod.readSharedFlow(reader, first, "ko")?.layout).toEqual({ name: "plain.gds", deleted: false, preview: null });
    expect(mod.readSharedPreview(reader, first)).toBeNull();
    expect(mod.readSharedFlow(reader, second, "ko")?.layout).toEqual({ name: "gone.gds", deleted: true, preview: null });
    expect(mod.readSharedPreview(reader, second)).toBeNull();
  });
});
