import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminCaller } from "./session";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

/**
 * The invariants the HTTP surface also proves, kept here so they are in the
 * suite the project actually runs. The whole point of the AdminCaller brand is
 * that nothing outside session.ts can produce one, so a test that calls an
 * admin function has to forge it; the single cast below is that forgery, and
 * it is the only one in the repo.
 */

type Modules = {
  signup: typeof import("./accounts").signup;
  runAccountCommand: typeof import("./admin-commands").runAccountCommand;
  listAccounts: typeof import("./accounts").listAccounts;
  findCredentialsByUsername: typeof import("./accounts").findCredentialsByUsername;
  defaultQuotaBytes: number;
};

let fixture: MigratedDb;
let mod: Modules;
let admin: AdminCaller;

const PASSWORD = "lab-member-secret-1";

function signUp(username: string, displayName: string, displayNameEn: string | null = null): number {
  mod.signup({
    displayName,
    displayNameEn,
    username: username as never,
    email: `${username}@lab.example`,
    password: PASSWORD,
    passwordConfirm: PASSWORD,
  });
  return (fixture.db.prepare("SELECT id FROM users WHERE username = ?").get(username) as { id: number }).id;
}

function stateOf(id: number) {
  return fixture.db.prepare("SELECT status, status_note, status_changed_at FROM users WHERE id = ?").get(id) as {
    status: string;
    status_note: string | null;
    status_changed_at: string;
  };
}

function storageDirOf(id: number): string {
  return path.join(fixture.dataRoot, "layouts", `u${id}`);
}

/** A stored layout, both halves of it: the row the quota is derived from and the bytes on disk. */
function seedLayoutFile(id: number, name: string, byteSize: number): string {
  const dir = storageDirOf(id);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  writeFileSync(file, "g".repeat(byteSize));
  fixture.db
    .prepare(
      `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind)
       VALUES (?, ?, ?, 'deadbeef', 'gds')`,
    )
    .run(id, name, byteSize);
  return file;
}

/**
 * A stored layout: the domain row, pointing at the file row above. Seeded here
 * because layouts.gds_file_id restricts the layout_files delete, so a file row
 * on its own does not exercise the order retirement has to use.
 */
function seedLayout(id: number, name: string, byteSize: number): string {
  const file = seedLayoutFile(id, name, byteSize);
  const fileId = (
    fixture.db
      .prepare("SELECT id FROM layout_files WHERE owner_user_id = ? AND relative_path = ?")
      .get(id, name) as { id: number }
  ).id;
  fixture.db
    .prepare(
      `INSERT INTO layouts (owner_user_id, original_filename, layers_json,
                            bbox_xmin_um, bbox_ymin_um, bbox_xmax_um, bbox_ymax_um, gds_file_id)
       VALUES (?, ?, '[{"layer":1,"datatype":0,"area_um2":4.5,
                        "bbox":{"xmin":0,"ymin":0,"xmax":10,"ymax":10}}]',
               0, 0, 10, 10, ?)`,
    )
    .run(id, name, fileId);
  return file;
}

/**
 * A dicing request sheet, both halves of it. Seeded here rather than through
 * storeStepRequestDocument because the question is whether retirement finds the
 * bytes, and the root is flat: there is no `step-requests/u<id>` for the
 * retirement to remove, so the paths have to come off the rows.
 */
function seedStepFile(id: number, byteSize: number): string {
  const chip = Number(
    fixture.db
      .prepare("INSERT INTO chips (owner_user_id, name) VALUES (?, 'chip one')")
      .run(id).lastInsertRowid,
  );
  const step = Number(
    fixture.db
      .prepare(
        `INSERT INTO flow_steps (chip_id, position, step_type, planned_params)
         VALUES (?, 1, 'dicing', '{}')`,
      )
      .run(chip).lastInsertRowid,
  );
  const name = `s${step}-0123456789abcdef.pdf`;
  const dir = path.join(fixture.dataRoot, "step-requests");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), "p".repeat(byteSize));
  fixture.db
    .prepare(
      `INSERT INTO step_files (flow_step_id, relative_path, byte_size, sha256, content_type,
                               original_filename, owner_user_id, uploaded_by_user_id)
       VALUES (?, ?, ?, ?, 'application/pdf', 'request.pdf', ?, ?)`,
    )
    .run(step, name, byteSize, "a".repeat(64), id, id);
  return path.join(dir, name);
}

function openSession(id: number, token: string): void {
  fixture.db
    .prepare("INSERT INTO user_sessions (token_sha256, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 day'))")
    .run(token, id);
}

function countOf(sql: string, ...params: unknown[]): number {
  return (fixture.db.prepare(sql).get(...params) as { n: number }).n;
}

function auditCount(id: number): number {
  return (
    fixture.db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'account.command' AND entity_id = ?")
      .get(id) as { n: number }
  ).n;
}

beforeEach(async () => {
  fixture = await createMigratedDb();
  process.env.DB_PATH = fixture.dbPath;
  vi.resetModules();
  const accounts = await import("./accounts");
  const commands = await import("./admin-commands");
  mod = {
    signup: accounts.signup,
    runAccountCommand: commands.runAccountCommand,
    listAccounts: accounts.listAccounts,
    findCredentialsByUsername: accounts.findCredentialsByUsername,
    defaultQuotaBytes: (await import("./storage")).DEFAULT_QUOTA_BYTES,
  };

  const adminId = signUp("operator_one", "Operator One");
  fixture.db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(adminId);
  fixture.db.prepare("INSERT INTO site_admin (id, user_id) VALUES (1, ?)").run(adminId);
  admin = {
    userId: adminId,
    username: "operator_one",
    displayName: "Operator One",
    displayNameEn: null,
    status: "active",
    office: "admin",
    isSlotOperator: false,
  } as unknown as AdminCaller;
});

afterEach(() => {
  fixture.close();
  delete process.env.DB_PATH;
});

describe("approve", () => {
  it("activates a pending account and logs one audit row", () => {
    const id = signUp("designer_one", "Designer One");

    const result = mod.runAccountCommand(admin, id as never, { type: "approve", expectedFrom: "pending" });

    expect(result.changed).toBe(true);
    expect(stateOf(id).status).toBe("active");
    expect(auditCount(id)).toBe(1);
  });

  it("writes nothing and logs nothing the second time, and answers identically", () => {
    const id = signUp("designer_one", "Designer One");
    const first = mod.runAccountCommand(admin, id as never, { type: "approve", expectedFrom: "pending" });
    const afterFirst = stateOf(id);

    const second = mod.runAccountCommand(admin, id as never, { type: "approve", expectedFrom: "pending" });

    expect(second.changed).toBe(false);
    expect(second.account).toEqual(first.account);
    expect(stateOf(id)).toEqual(afterFirst);
    expect(auditCount(id)).toBe(1);
  });
});

describe("every status other than active kills the live sessions", () => {
  function liveSessions(id: number): number {
    return (
      fixture.db
        .prepare("SELECT COUNT(*) AS n FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL")
        .get(id) as { n: number }
    ).n;
  }

  function fakeSession(id: number, token: string): void {
    fixture.db
      .prepare("INSERT INTO user_sessions (token_sha256, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 day'))")
      .run(token, id);
  }

  it("revokes on suspend", () => {
    const id = signUp("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "approve" });
    fakeSession(id, "token-a");

    mod.runAccountCommand(admin, id as never, { type: "suspend" });

    expect(liveSessions(id)).toBe(0);
  });

  it("revokes on a password reset, so the temporary password has to be used", () => {
    const id = signUp("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "approve" });
    fakeSession(id, "token-b");

    mod.runAccountCommand(admin, id as never, { type: "reset_password", temporaryPassword: "spoken-aloud-1" });

    expect(liveSessions(id)).toBe(0);
    expect(stateOf(id).status).toBe("reset_required");
  });

  it("keeps the temporary password out of the audit trail", () => {
    const id = signUp("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "approve" });

    mod.runAccountCommand(admin, id as never, { type: "reset_password", temporaryPassword: "spoken-aloud-1" });

    const hits = (
      fixture.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE after_json LIKE ?").get("%spoken-aloud-1%") as {
        n: number;
      }
    ).n;
    expect(hits).toBe(0);
  });
});

describe("delete, which retires the account and keeps the person", () => {
  const PHRASE = "Delete Designer One.";

  function approved(username = "designer_one", displayName = "Designer One"): number {
    const id = signUp(username, displayName);
    mod.runAccountCommand(admin, id as never, { type: "approve" });
    return id;
  }

  it("clears the account, keeps the person, and takes the rows and the files with it", () => {
    const id = approved();
    const file = seedLayoutFile(id, "chip.gds", 2048);
    openSession(id, "token-live");
    mod.runAccountCommand(admin, id as never, { type: "set_slot_operator", granted: true });

    const result = mod.runAccountCommand(admin, id as never, {
      type: "delete",
      confirmPhrase: PHRASE,
      expectedFrom: "active",
    });

    expect(result.changed).toBe(true);
    expect(
      fixture.db
        .prepare("SELECT username, password_hash, display_name, email, status FROM users WHERE id = ?")
        .get(id),
    ).toEqual({
      username: null,
      password_hash: null,
      display_name: "Designer One",
      email: "designer_one@lab.example",
      status: "deleted",
    });
    expect(stateOf(id).status_note).toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM users WHERE id = ? AND deleted_at IS NOT NULL", id)).toBe(1);
    expect(countOf("SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ?", id)).toBe(0);
    expect(countOf("SELECT COUNT(*) AS n FROM user_sessions WHERE user_id = ?", id)).toBe(0);
    expect(countOf("SELECT COUNT(*) AS n FROM slot_operator_grants WHERE user_id = ?", id)).toBe(0);
    expect(existsSync(file)).toBe(false);
    expect(existsSync(storageDirOf(id))).toBe(false);
    expect(existsSync(path.join(fixture.dataRoot, "layouts"))).toBe(true);
    expect(auditCount(id)).toBe(2);
  });

  it("retires an account that owns a layout, taking the layout with it", () => {
    const id = approved();
    const file = seedLayout(id, "ring.gds", 4096);

    mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: PHRASE });

    expect(countOf("SELECT COUNT(*) AS n FROM layouts WHERE owner_user_id = ?", id)).toBe(0);
    expect(countOf("SELECT COUNT(*) AS n FROM layout_files WHERE owner_user_id = ?", id)).toBe(0);
    expect(existsSync(file)).toBe(false);
    expect(existsSync(storageDirOf(id))).toBe(false);
    expect(
      fixture.db.prepare("SELECT display_name, email, status FROM users WHERE id = ?").get(id),
    ).toEqual({ display_name: "Designer One", email: "designer_one@lab.example", status: "deleted" });
  });

  it("retires an account that attached a dicing sheet, taking the row and the bytes", () => {
    const id = approved();
    const sheet = seedStepFile(id, 4096);

    mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: PHRASE });

    expect(countOf("SELECT COUNT(*) AS n FROM step_files WHERE owner_user_id = ?", id)).toBe(0);
    expect(existsSync(sheet)).toBe(false);
    // The step survives and the attachment does not, which is the half of 0047
    // that changed behaviour: these bytes are inside the person's allowance now,
    // so leaving them would leave an allowance the account can never free.
    expect(
      countOf(
        `SELECT COUNT(*) AS n FROM flow_steps
          WHERE chip_id IN (SELECT id FROM chips WHERE owner_user_id = ?)`,
        id,
      ),
    ).toBe(1);
    expect(existsSync(path.join(fixture.dataRoot, "step-requests"))).toBe(true);
  });

  it("leaves no login the old password can reach", () => {
    const id = approved();

    mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: PHRASE });

    expect(mod.findCredentialsByUsername(fixture.db, "designer_one")).toBeNull();
  });

  it("keeps a capability the retired account granted, with granted_by still resolving", () => {
    const outgoing = approved("operator_two", "Operator Two");
    const holder = approved("designer_one", "Designer One");
    const outgoingAdmin = { ...admin, userId: outgoing } as unknown as AdminCaller;
    mod.runAccountCommand(outgoingAdmin, holder as never, { type: "set_slot_operator", granted: true });

    // The office moves first, because the one place a status command is refused
    // outright is the admin's own row.
    fixture.db.prepare("UPDATE site_admin SET user_id = ? WHERE id = 1").run(holder);
    const incomingAdmin = { ...admin, userId: holder } as unknown as AdminCaller;
    mod.runAccountCommand(incomingAdmin, outgoing as never, {
      type: "delete",
      confirmPhrase: "Delete Operator Two.",
    });

    expect(
      fixture.db
        .prepare(
          `SELECT g.user_id, g.granted_by, u.display_name, u.status
             FROM slot_operator_grants g JOIN users u ON u.id = g.granted_by
            WHERE g.user_id = ?`,
        )
        .get(holder),
    ).toEqual({ user_id: holder, granted_by: outgoing, display_name: "Operator Two", status: "deleted" });
  });

  it("refuses a phrase that is not exactly right, and the account survives each try", () => {
    const id = approved();

    for (const typed of ["", "   ", "Delete designer one.", "Delete Designer One", "삭제합니다.", "Delete Operator One."]) {
      expect(
        () => mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: typed }),
        JSON.stringify(typed),
      ).toThrow(/confirmation_mismatch/);
    }

    expect(stateOf(id).status).toBe("active");
    expect(countOf("SELECT COUNT(*) AS n FROM users WHERE id = ?", id)).toBe(1);
  });

  it("takes the Korean phrase with the particle the name calls for", () => {
    const id = signUp("designer_two", "김하나");
    mod.runAccountCommand(admin, id as never, { type: "approve" });

    expect(() =>
      mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: "김하나을 삭제합니다." }),
    ).toThrow(/confirmation_mismatch/);
    expect(
      mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: "김하나를 삭제합니다." }).changed,
    ).toBe(true);
  });

  it("takes the phrase built from the English name, which is what an English reader was shown", () => {
    const id = signUp("designer_two", "김하나", "Kim Hana");
    mod.runAccountCommand(admin, id as never, { type: "approve" });

    expect(() =>
      mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: "Delete Kim Han." }),
    ).toThrow(/confirmation_mismatch/);
    expect(
      mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: "Delete Kim Hana." }).changed,
    ).toBe(true);
  });

  it("refuses to retire the admin's own account", () => {
    expect(() =>
      mod.runAccountCommand(admin, admin.userId, { type: "delete", confirmPhrase: "Delete Operator One." }),
    ).toThrow(/admin_self_target/);
    expect(stateOf(admin.userId).status).toBe("active");
  });

  it("refuses a second delete, because retirement is terminal", () => {
    const id = approved();
    mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: PHRASE });

    expect(() => mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: PHRASE })).toThrow(
      /illegal_transition/,
    );
  });
});

describe("decline, which removes the row of someone who never became a member", () => {
  it("deletes the row, frees the login id, and leaves an audit row naming the person", () => {
    const id = signUp("designer_one", "Designer One");

    const result = mod.runAccountCommand(admin, id as never, { type: "decline", expectedFrom: "pending" });

    expect(result).toEqual({ changed: true, account: null });
    expect(countOf("SELECT COUNT(*) AS n FROM users WHERE id = ?", id)).toBe(0);
    expect(
      fixture.db
        .prepare("SELECT actor, after_json FROM audit_log WHERE action = 'account.declined' AND entity_id = ?")
        .get(id),
    ).toEqual({
      actor: `user:${admin.userId}`,
      after_json: JSON.stringify({
        userId: id,
        username: "designer_one",
        displayName: "Designer One",
        displayNameEn: null,
        email: "designer_one@lab.example",
      }),
    });
    expect(() => signUp("designer_one", "Someone Else")).not.toThrow();
  });

  it("clears the login ledger for the id it releases, so the next person starts clean", () => {
    const id = signUp("designer_one", "Designer One");
    fixture.db
      .prepare("INSERT INTO login_attempts (username_lower, address_hash, outcome) VALUES (?, 'hash', 'failure')")
      .run("designer_one");

    mod.runAccountCommand(admin, id as never, { type: "decline" });

    expect(countOf("SELECT COUNT(*) AS n FROM login_attempts WHERE username_lower = ?", "designer_one")).toBe(0);
  });

  it("throws rather than orphaning a file, if a pending row somehow owns one", () => {
    const id = signUp("designer_one", "Designer One");
    const file = seedLayoutFile(id, "chip.gds", 512);

    expect(() => mod.runAccountCommand(admin, id as never, { type: "decline" })).toThrow(/would orphan/);
    expect(countOf("SELECT COUNT(*) AS n FROM users WHERE id = ?", id)).toBe(1);
    expect(existsSync(file)).toBe(true);
  });

  it("is refused once the account was approved, where delete is the operation", () => {
    const id = signUp("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "approve" });

    expect(() => mod.runAccountCommand(admin, id as never, { type: "decline" })).toThrow(/illegal_transition/);
    expect(countOf("SELECT COUNT(*) AS n FROM users WHERE id = ?", id)).toBe(1);
  });
});

describe("the slot-operator grant", () => {
  it("is a row that records the grantor, and the admin holds it like anyone else", () => {
    const granted = mod.runAccountCommand(admin, admin.userId, { type: "set_slot_operator", granted: true });

    expect(granted.changed).toBe(true);
    expect(granted.account?.isSlotOperator).toBe(true);
    expect(fixture.db.prepare("SELECT granted_by FROM slot_operator_grants WHERE user_id = ?").get(admin.userId)).toEqual({
      granted_by: admin.userId,
    });
  });

  it("is a no-op when the target already matches", () => {
    mod.runAccountCommand(admin, admin.userId, { type: "set_slot_operator", granted: true });

    expect(mod.runAccountCommand(admin, admin.userId, { type: "set_slot_operator", granted: true }).changed).toBe(false);
  });

  it("survives losing the admin office, because the two are separate rows", () => {
    const id = signUp("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "approve" });
    mod.runAccountCommand(admin, id as never, { type: "set_slot_operator", granted: true });

    fixture.db.prepare("UPDATE site_admin SET user_id = ? WHERE id = 1").run(id);

    expect(
      fixture.db.prepare("SELECT COUNT(*) AS n FROM slot_operator_grants WHERE user_id = ?").get(admin.userId),
    ).toEqual({ n: 0 });
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM slot_operator_grants WHERE user_id = ?").get(id)).toEqual({
      n: 1,
    });
    expect(stateOf(admin.userId).status).toBe("active");
  });
});

/**
 * `이 담당자는 사이트 관리자가 계정 관리에서 자격을 부여함.` The same body as
 * every other admin command, and the same idempotence rule, and an effect that
 * stops at the contact: no status moves, no session dies and no grant appears.
 */
describe("the 담당자 of a machine", () => {
  function live(username: string, displayName: string): number {
    const id = signUp(username, displayName);
    mod.runAccountCommand(admin, id as never, { type: "approve" });
    return id;
  }

  function machinesOf(id: number): string[] {
    return (
      fixture.db
        .prepare("SELECT step_type FROM equipment_owners WHERE user_id = ? ORDER BY step_type")
        .all(id) as { step_type: string }[]
    ).map((row) => row.step_type);
  }

  function ownerAudits(id: number): number {
    return countOf(
      "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'equipment_owner.changed' AND entity_id = ?",
      id,
    );
  }

  it("names somebody, records who named them, and logs one row", () => {
    const id = live("designer_one", "Designer One");

    const result = mod.runAccountCommand(admin, id as never, {
      type: "set_equipment_owner",
      stepType: "cvd",
      named: true,
    });

    expect(result.changed).toBe(true);
    expect(result.account?.equipment).toEqual(["cvd"]);
    expect(fixture.db.prepare("SELECT named_by FROM equipment_owners WHERE user_id = ?").get(id)).toEqual({
      named_by: admin.userId,
    });
    expect(ownerAudits(id)).toBe(1);
  });

  it("takes it back, and the row goes rather than being marked", () => {
    const id = live("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "set_equipment_owner", stepType: "cvd", named: true });

    const result = mod.runAccountCommand(admin, id as never, {
      type: "set_equipment_owner",
      stepType: "cvd",
      named: false,
    });

    expect(result.changed).toBe(true);
    expect(machinesOf(id)).toEqual([]);
    expect(ownerAudits(id)).toBe(2);
  });

  it("is a no-op when the row already says what the command asks for", () => {
    const id = live("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "set_equipment_owner", stepType: "cvd", named: true });

    const again = mod.runAccountCommand(admin, id as never, {
      type: "set_equipment_owner",
      stepType: "cvd",
      named: true,
    });

    expect(again.changed).toBe(false);
    expect(ownerAudits(id)).toBe(1);
  });

  /**
   * `CVD Oxide 증착 담당자는 1명.` The sentence the admin reads comes from here;
   * the thing that makes it true is 0024's index, which
   * schema-equipment-owners.test.ts drives directly.
   */
  it("refuses a second person on oxide deposition, and the first keeps it", () => {
    const first = live("designer_one", "Designer One");
    const second = live("designer_two", "Designer Two");
    mod.runAccountCommand(admin, first as never, { type: "set_equipment_owner", stepType: "cvd", named: true });

    expect(() =>
      mod.runAccountCommand(admin, second as never, {
        type: "set_equipment_owner",
        stepType: "cvd",
        named: true,
      }),
    ).toThrow(/equipment_owner_taken/);
    expect(machinesOf(first)).toEqual(["cvd"]);
    expect(machinesOf(second)).toEqual([]);
    expect(ownerAudits(second)).toBe(0);
  });

  it("takes several people on the e-beam, which is what that machine holds", () => {
    const first = live("designer_one", "Designer One");
    const second = live("designer_two", "Designer Two");

    for (const id of [first, second]) {
      mod.runAccountCommand(admin, id as never, {
        type: "set_equipment_owner",
        stepType: "ebeam_litho",
        named: true,
      });
    }

    expect(countOf("SELECT COUNT(*) AS n FROM equipment_owners WHERE step_type = 'ebeam_litho'")).toBe(2);
  });

  /**
   * Not offered by the screen, and refused by the route anyway. declineAccount
   * hard-deletes the users row, so a row here would make the foreign key
   * refuse it and leave an account nobody can decline until somebody clears
   * this table by hand. Refusing the write is the cheap end of the guard
   * declineAccount already carries for layout_files.
   */
  it("refuses to name a waiting account, which can still be declined out of existence", () => {
    const id = signUp("designer_one", "Designer One");

    expect(() =>
      mod.runAccountCommand(admin, id as never, { type: "set_equipment_owner", stepType: "cvd", named: true }),
    ).toThrow(/illegal_transition/);
    expect(machinesOf(id)).toEqual([]);

    expect(mod.runAccountCommand(admin, id as never, { type: "decline" }).account).toBeNull();
    expect(countOf("SELECT COUNT(*) AS n FROM users WHERE id = ?", id)).toBe(0);
  });

  it("refuses to name a retired account, which has no machine left to run", () => {
    const id = live("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: "Delete Designer One." });

    expect(() =>
      mod.runAccountCommand(admin, id as never, { type: "set_equipment_owner", stepType: "cvd", named: true }),
    ).toThrow(/illegal_transition/);
    expect(machinesOf(id)).toEqual([]);
  });

  it("goes with the account when it is retired, where the slot keeps the name", () => {
    const id = live("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "set_equipment_owner", stepType: "cvd", named: true });

    mod.runAccountCommand(admin, id as never, { type: "delete", confirmPhrase: "Delete Designer One." });

    expect(machinesOf(id)).toEqual([]);
    expect(fixture.db.prepare("SELECT display_name, email FROM users WHERE id = ?").get(id)).toEqual({
      display_name: "Designer One",
      email: "designer_one@lab.example",
    });
  });

  /**
   * THE ONE WORTH READING. The command hands out a name and an address, so
   * everything that decides what somebody may do is in exactly the state it
   * was in before the call.
   */
  it("changes no status, no session and no capability", () => {
    const id = live("designer_one", "Designer One");
    openSession(id, "owner-token");
    const before = stateOf(id);

    mod.runAccountCommand(admin, id as never, {
      type: "set_equipment_owner",
      stepType: "ebeam_litho",
      named: true,
    });

    expect(stateOf(id)).toEqual(before);
    expect(countOf("SELECT COUNT(*) AS n FROM slot_operator_grants WHERE user_id = ?", id)).toBe(0);
    expect(countOf("SELECT COUNT(*) AS n FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL", id)).toBe(1);
    expect(auditCount(id)).toBe(1);
  });

  it("is not a status command, so the admin can name their own account", () => {
    const result = mod.runAccountCommand(admin, admin.userId, {
      type: "set_equipment_owner",
      stepType: "dicing",
      named: true,
    });

    expect(result.changed).toBe(true);
    expect(machinesOf(admin.userId)).toEqual(["dicing"]);
    expect(stateOf(admin.userId).status).toBe("active");
  });
});

describe("refusals", () => {
  it("refuses a status command aimed at the admin's own account", () => {
    expect(() => mod.runAccountCommand(admin, admin.userId, { type: "suspend" })).toThrow(/admin_self_target/);
    expect(stateOf(admin.userId).status).toBe("active");
  });

  it("refuses a command whose expectedFrom disagrees with the row", () => {
    const id = signUp("designer_one", "Designer One");
    mod.runAccountCommand(admin, id as never, { type: "approve" });

    expect(() => mod.runAccountCommand(admin, id as never, { type: "suspend", expectedFrom: "pending" })).toThrow(
      /stale_state/,
    );
  });

  it("refuses a command with no legal edge from the current state", () => {
    const id = signUp("designer_one", "Designer One");

    expect(() => mod.runAccountCommand(admin, id as never, { type: "reactivate" })).toThrow(/illegal_transition/);
  });

  it("refuses a command aimed at no account", () => {
    expect(() => mod.runAccountCommand(admin, 999_999 as never, { type: "approve" })).toThrow(/not_found/);
  });
});

describe("the admin listing", () => {
  it("puts the pending queue first, retired rows last, and derives each storage figure", () => {
    const first = signUp("designer_one", "Designer One");
    mod.runAccountCommand(admin, first as never, { type: "approve" });
    const retired = signUp("designer_three", "Designer Three");
    mod.runAccountCommand(admin, retired as never, { type: "approve" });
    mod.runAccountCommand(admin, retired as never, { type: "delete", confirmPhrase: "Delete Designer Three." });
    signUp("designer_two", "Designer Two");

    const listed = mod.listAccounts(admin);

    expect(listed[0].username).toBe("designer_two");
    expect(listed[listed.length - 1].userId).toBe(retired);
    expect(listed[listed.length - 1].username).toBeNull();
    expect(listed.filter((row) => row.status === "deleted")).toHaveLength(1);
    expect(listed.every((row) => row.storageUsedBytes === 0)).toBe(true);
    expect(listed.every((row) => row.storageQuotaBytes === mod.defaultQuotaBytes)).toBe(true);
    expect(listed.map((row) => row.username)).toContain("operator_one");
  });
});
