import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLOW_SHARE_DAYS } from "./flow-shares-link";
import type { LayoutAnalysis } from "./layout-analysis";
import type { ActiveCaller, EquipmentEditorCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/** Who can make, stop and open a flow's read-only link, and for how long. */

type Modules = typeof import("./flows") &
  typeof import("./flow-shares") &
  typeof import("./flow-readout") &
  typeof import("./equipment") &
  typeof import("./layouts") &
  typeof import("./testing/ready-layout");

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
    ...(await import("./flow-shares")),
    ...(await import("./flow-readout")),
    ...(await import("./equipment")),
    ...(await import("./layouts")),
    ...(await import("./testing/ready-layout")),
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
    const share = mod.shareFlow(owner, chip);
    expect(Buffer.from(share.token, "base64url")).toHaveLength(32);
    const row = fixture.db
      .prepare("SELECT julianday(expires_at) - julianday(created_at) AS days FROM flow_shares WHERE chip_id = ?")
      .get(chip) as { days: number };
    expect(row.days).toBeCloseTo(30, 6);
  });

  it("answers a second press with the same link and the same end, and records one", () => {
    const chip = chipOf(owner, "run A3");
    const first = mod.shareFlow(owner, chip);
    leave(chip, 600);
    const held = mod.readOwnShare(owner, chip);
    expect(mod.shareFlow(owner, chip)).toEqual(held);
    expect(held?.token).toBe(first.token);
    expect(audits()).toHaveLength(1);
  });

  it("makes a new address after a stop and after the month, and the old one stays shut", () => {
    const chip = chipOf(owner, "run A3");
    const first = mod.shareFlow(owner, chip);
    mod.stopSharingFlow(owner, chip);
    const second = mod.shareFlow(owner, chip);
    leave(chip, -1);
    const third = mod.shareFlow(owner, chip);

    expect(new Set([first.token, second.token, third.token]).size).toBe(3);
    expect(mod.readSharedFlow(reader, first.token)).toBeNull();
    expect(mod.readSharedFlow(reader, second.token)).toBeNull();
    expect(mod.readSharedFlow(reader, third.token)?.flow.chip.id).toBe(chip);
  });

  it("refuses somebody else's flow, to share, to stop and to look at", () => {
    const chip = chipOf(owner, "run A3");
    expect(codeOf(() => mod.shareFlow(reader, chip))).toBe("not_found");
    const { token } = mod.shareFlow(owner, chip);
    expect(codeOf(() => mod.shareFlow(reader, chip))).toBe("not_found");
    expect(codeOf(() => mod.stopSharingFlow(reader, chip))).toBe("not_found");
    expect(codeOf(() => mod.readOwnShare(reader, chip))).toBe("not_found");
    expect(mod.readSharedFlow(reader, token)).not.toBeNull();
  });

  it("leaves the flow's modified time alone", () => {
    const chip = chipOf(owner, "run A3");
    fixture.db.prepare("UPDATE chips SET updated_at = '2026-01-05 01:00:00' WHERE id = ?").run(chip);
    mod.shareFlow(owner, chip);
    mod.stopSharingFlow(owner, chip);
    expect(fixture.db.prepare("SELECT updated_at FROM chips WHERE id = ?").get(chip)).toEqual({
      updated_at: "2026-01-05 01:00:00",
    });
  });
});

describe("the audit trail", () => {
  it("names who, which chip and the end, for a making and a stopping, and never the token", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = mod.shareFlow(owner, chip);
    mod.stopSharingFlow(owner, chip);
    mod.stopSharingFlow(owner, chip);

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
    const { token } = mod.shareFlow(owner, chip);
    leave(chip, 30);
    expect(mod.readSharedFlow(reader, token)?.flow.chip.name).toBe("run A3");
    expect(mod.listChips(owner).map((row) => row.shared)).toEqual([true]);
    leave(chip, 0);
    expect(mod.readSharedFlow(reader, token)).toBeNull();
    expect(mod.readSharedPreview(reader, token)).toBeNull();
    expect(mod.readOwnShare(owner, chip)).toBeNull();
    expect(mod.listChips(owner).map((row) => row.shared)).toEqual([false]);
  });

  it("closes the moment it is stopped, for the owner as well", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = mod.shareFlow(owner, chip);
    expect(mod.readSharedFlow(owner, token)).not.toBeNull();
    mod.stopSharingFlow(owner, chip);
    expect(mod.readSharedFlow(reader, token)).toBeNull();
    expect(mod.readSharedFlow(owner, token)).toBeNull();
  });

  it("does not open the chip that got a deleted one's number", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = mod.shareFlow(owner, chip);
    run(owner, { type: "delete_chip", chipId: chip, confirmName: "run A3" });
    const next = chipOf(reader, "run B1");
    expect(next).toBe(chip);
    expect(mod.readSharedFlow(reader, token)).toBeNull();
    expect(mod.readOwnShare(reader, next)).toBeNull();
  });

  it("answers null for text that is no token", () => {
    for (const token of ["", "x", "a".repeat(43), `${"a".repeat(42)}/`, "' OR 1=1 --"]) {
      expect(mod.readSharedFlow(reader, token)).toBeNull();
    }
  });
});

describe("what a link shows", () => {
  it("is the flow as it stands now and not as it was when the link was made", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = mod.shareFlow(owner, chip);
    run(owner, { type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 });
    run(owner, { type: "rename_chip", chipId: chip, name: "run A4" });
    const shared = mod.readSharedFlow(reader, token);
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
    const shared = mod.readSharedFlow(reader, mod.shareFlow(owner, chip).token);
    if (shared === null) throw new Error("the link did not open");
    const readout = mod.flowReadoutOf(shared.flow, "ko");
    expect(readout).toEqual(mod.flowReadouts(owner, "ko").get(chip));
    expect(readout[0].etchLine).toContain("91");
    expect(JSON.stringify(readout)).not.toContain("memo 1");
  });

  it("names the substrate off 칩 준비 first and off the chip second", () => {
    const chip = chipOf(owner, "run A3");
    const { token } = mod.shareFlow(owner, chip);
    const name = () => {
      const shared = mod.readSharedFlow(reader, token);
      return shared === null ? null : mod.substrateNameOf(shared.flow, shared.substrate, "ko");
    };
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
    const { token } = mod.shareFlow(owner, chip);

    expect(mod.readSharedPreview(reader, token)).toMatchObject({ id: mine.previewFileId, kind: "png" });
    expect(mod.readSharedFlow(reader, token)?.layout).toEqual({
      name: "mine.gds",
      deleted: false,
      preview: { ratio: 1 },
    });

    run(owner, { type: "set_chip_layout", chipId: chip, layoutId: other.id });
    expect(mod.readSharedPreview(reader, token)?.id).toBe(other.previewFileId);

    const bareToken = mod.shareFlow(owner, bare).token;
    expect(mod.readSharedPreview(reader, bareToken)).toBeNull();
    expect(mod.readSharedFlow(reader, bareToken)?.layout).toBeNull();
  });

  it("says a layout has no picture, or was deleted, and serves none", () => {
    const plain = upload(owner, "plain.gds", Buffer.from("not a png").toString("base64"));
    const gone = upload(owner, "gone.gds");
    const first = mod.shareFlow(owner, chipOf(owner, "run A3", plain.id)).token;
    const second = mod.shareFlow(owner, chipOf(owner, "run A4", gone.id)).token;
    mod.deleteLayout(owner, gone.id);

    expect(mod.readSharedFlow(reader, first)?.layout).toEqual({ name: "plain.gds", deleted: false, preview: null });
    expect(mod.readSharedPreview(reader, first)).toBeNull();
    expect(mod.readSharedFlow(reader, second)?.layout).toEqual({ name: "gone.gds", deleted: true, preview: null });
    expect(mod.readSharedPreview(reader, second)).toBeNull();
  });
});
