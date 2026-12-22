import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMigratedDb, type MigratedDb } from "./testing/migrated-db";

let fixture: MigratedDb;

function run(sql: string, ...params: unknown[]): void {
  fixture.db.prepare(sql).run(...params);
}

function insertUser(overrides: Partial<Record<string, unknown>> = {}): number {
  const row = {
    username: "designer_one",
    display_name: "Designer One",
    email: "one@example.test",
    password_hash: "not-a-real-hash",
    ...overrides,
  };
  const result = fixture.db
    .prepare(
      `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status,
                          storage_quota_bytes)
       VALUES (@username, @display_name, @display_name_en, @email, @password_hash,
               COALESCE(@status, 'pending'), COALESCE(@storage_quota_bytes, 2147483648))`,
    )
    .run({ status: null, display_name_en: null, storage_quota_bytes: null, ...row });
  return Number(result.lastInsertRowid);
}

beforeEach(async () => {
  fixture = await createMigratedDb();
});

afterEach(() => {
  fixture.close();
});

describe("the accounts migration", () => {
  it("creates every unit 1 table and keeps the audit log it was given", () => {
    const names = (
      fixture.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    ).map((row) => row.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "users",
        "site_admin",
        "slot_operator_grants",
        "user_sessions",
        "login_attempts",
        "layout_files",
        "schema_migrations",
      ]),
    );
    expect(names).toEqual(expect.arrayContaining(["audit_log"]));
  });

  it("defaults a new account to pending, with 2 GiB as the column backstop signup overrides", () => {
    const id = insertUser();

    expect(
      fixture.db.prepare("SELECT status, storage_quota_bytes FROM users WHERE id = ?").get(id),
    ).toEqual({ status: "pending", storage_quota_bytes: 2147483648 });
  });

  it("keeps email non-unique, because email is contact information and not a key", () => {
    insertUser({ username: "designer_one", email: "shared@example.test" });

    expect(() => insertUser({ username: "designer_two", email: "shared@example.test" })).not.toThrow();
  });
});

describe("users CHECK constraints", () => {
  it("rejects a username that does not start with a lowercase letter", () => {
    expect(() => insertUser({ username: "1designer" })).toThrow(/CHECK constraint failed/);
    expect(() => insertUser({ username: "_designer" })).toThrow(/CHECK constraint failed/);
  });

  it("rejects a username with an uppercase letter, a dot, a slash or a space", () => {
    for (const username of ["Designer", "a.b", "a/b", "a b", "a-b"]) {
      expect(() => insertUser({ username })).toThrow(/CHECK constraint failed/);
    }
  });

  it("rejects a username shorter than 3 or longer than 32 characters", () => {
    expect(() => insertUser({ username: "ab" })).toThrow(/CHECK constraint failed/);
    expect(() => insertUser({ username: `a${"b".repeat(32)}` })).toThrow(/CHECK constraint failed/);
  });

  it("rejects a duplicate username", () => {
    insertUser({ username: "designer_one" });

    expect(() => insertUser({ username: "designer_one" })).toThrow(/UNIQUE constraint failed: users.username/);
  });

  it("rejects a blank display name or email", () => {
    expect(() => insertUser({ display_name: "   " })).toThrow(/CHECK constraint failed/);
    expect(() => insertUser({ email: "" })).toThrow(/CHECK constraint failed/);
  });

  it("rejects a status outside the five-state lifecycle, 'rejected' included", () => {
    expect(() => insertUser({ status: "locked" })).toThrow(/CHECK constraint failed/);
    expect(() => insertUser({ status: "rejected" })).toThrow(/CHECK constraint failed/);
    for (const status of ["pending", "active", "suspended", "reset_required"]) {
      expect(() => insertUser({ username: `u_${status}`, status })).not.toThrow();
    }
  });

  it("rejects a negative storage quota", () => {
    expect(() => insertUser({ storage_quota_bytes: -1 })).toThrow(/CHECK constraint failed/);
  });
});

describe("the English name, which is the same person in the other language", () => {
  it("is NULL on an account that gave none, which is every account older than the column", () => {
    const id = insertUser();

    expect(
      fixture.db.prepare("SELECT display_name, display_name_en FROM users WHERE id = ?").get(id),
    ).toEqual({ display_name: "Designer One", display_name_en: null });
  });

  it("refuses a blank one, so NULL is the only way to say there is none", () => {
    expect(() => insertUser({ display_name_en: "" })).toThrow(/CHECK constraint failed/);
    expect(() => insertUser({ display_name_en: "   " })).toThrow(/CHECK constraint failed/);
  });

  it("holds both names on the one row", () => {
    const id = insertUser({ display_name: "홍길동", display_name_en: "Hong Gildong" });

    expect(
      fixture.db.prepare("SELECT display_name, display_name_en FROM users WHERE id = ?").get(id),
    ).toEqual({ display_name: "홍길동", display_name_en: "Hong Gildong" });
  });
});

describe("retirement, which keeps the person and drops the account", () => {
  function retire(id: number): void {
    run(
      `UPDATE users
          SET username = NULL, password_hash = NULL, status = 'deleted',
              status_note = NULL, deleted_at = datetime('now')
        WHERE id = ?`,
      id,
    );
  }

  it("keeps the display name and the email while the credentials go NULL", () => {
    const id = insertUser({ username: "designer_one", status: "active" });

    retire(id);

    expect(
      fixture.db
        .prepare("SELECT username, password_hash, display_name, email, status FROM users WHERE id = ?")
        .get(id),
    ).toEqual({
      username: null,
      password_hash: null,
      display_name: "Designer One",
      email: "one@example.test",
      status: "deleted",
    });
  });

  it("keeps both names, because a name is the person rather than the account", () => {
    const id = insertUser({
      username: "designer_one",
      display_name: "김하나",
      display_name_en: "Kim Hana",
      status: "active",
    });

    retire(id);

    expect(
      fixture.db.prepare("SELECT display_name, display_name_en, status FROM users WHERE id = ?").get(id),
    ).toEqual({ display_name: "김하나", display_name_en: "Kim Hana", status: "deleted" });
  });

  it("lets every retired account hold a NULL login id at once", () => {
    const first = insertUser({ username: "designer_one", status: "active" });
    const second = insertUser({ username: "designer_two", status: "active" });

    retire(first);

    expect(() => retire(second)).not.toThrow();
    expect(fixture.db.prepare("SELECT COUNT(*) AS n FROM users WHERE username IS NULL").get()).toEqual({ n: 2 });
  });

  it("frees the login id for the next person who signs up", () => {
    const id = insertUser({ username: "designer_one", status: "active" });
    retire(id);

    expect(() => insertUser({ username: "designer_one" })).not.toThrow();
  });

  it("refuses a half-retired row, whichever half is missing", () => {
    const id = insertUser({ username: "designer_one", status: "active" });

    expect(() => run("UPDATE users SET status = 'deleted' WHERE id = ?", id)).toThrow(/CHECK constraint failed/);
    expect(() => run("UPDATE users SET username = NULL WHERE id = ?", id)).toThrow(/CHECK constraint failed/);
    expect(() => run("UPDATE users SET password_hash = NULL WHERE id = ?", id)).toThrow(/CHECK constraint failed/);
    expect(() => run("UPDATE users SET deleted_at = datetime('now') WHERE id = ?", id)).toThrow(
      /CHECK constraint failed/,
    );
  });

  it("refuses to retire without stamping deleted_at", () => {
    const id = insertUser({ username: "designer_one", status: "active" });

    expect(() =>
      run("UPDATE users SET username = NULL, password_hash = NULL, status = 'deleted' WHERE id = ?", id),
    ).toThrow(/CHECK constraint failed/);
  });

  it("keeps a capability the retired account granted, and keeps granted_by resolvable", () => {
    const grantor = insertUser({ username: "grantor", status: "active" });
    const holder = insertUser({ username: "holder", status: "active" });
    run("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)", holder, grantor);

    retire(grantor);

    expect(
      fixture.db
        .prepare(
          `SELECT g.user_id, g.granted_by, u.display_name
             FROM slot_operator_grants g JOIN users u ON u.id = g.granted_by
            WHERE g.user_id = ?`,
        )
        .get(holder),
    ).toEqual({ user_id: holder, granted_by: grantor, display_name: "Designer One" });
  });

  it("refuses to delete the users row of the account holding the admin office", () => {
    const id = insertUser({ username: "admin_one", status: "active" });
    run("INSERT INTO site_admin (id, user_id) VALUES (1, ?)", id);

    expect(() => run("DELETE FROM users WHERE id = ?", id)).toThrow(/FOREIGN KEY constraint failed/);
  });
});

describe("site_admin, the singleton office", () => {
  it("rejects any row whose id is not 1", () => {
    const user = insertUser();

    expect(() => run("INSERT INTO site_admin (id, user_id) VALUES (2, ?)", user)).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => run("INSERT INTO site_admin (id, user_id) VALUES (0, ?)", user)).toThrow(
      /CHECK constraint failed/,
    );
  });

  it("rejects a second office holder", () => {
    const first = insertUser({ username: "admin_one" });
    const second = insertUser({ username: "admin_two" });
    run("INSERT INTO site_admin (id, user_id) VALUES (1, ?)", first);

    expect(() => run("INSERT INTO site_admin (id, user_id) VALUES (1, ?)", second)).toThrow(
      /UNIQUE constraint failed: site_admin.id/,
    );
  });

  it("rejects an office holder who is not an account", () => {
    expect(() => run("INSERT INTO site_admin (id, user_id) VALUES (1, 9999)")).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it("hands the office over with one UPDATE", () => {
    const outgoing = insertUser({ username: "admin_one", status: "active" });
    const incoming = insertUser({ username: "admin_two", status: "active" });
    run("INSERT INTO site_admin (id, user_id) VALUES (1, ?)", outgoing);

    run("UPDATE site_admin SET user_id = ?, assigned_at = datetime('now') WHERE id = 1", incoming);

    expect(fixture.db.prepare("SELECT user_id FROM site_admin").all()).toEqual([{ user_id: incoming }]);
    expect(fixture.db.prepare("SELECT status FROM users WHERE id = ?").get(outgoing)).toEqual({
      status: "active",
    });
  });
});

describe("slot_operator_grants", () => {
  it("rejects a grant to someone who is not an account", () => {
    const admin = insertUser({ username: "admin_one", status: "active" });

    expect(() => run("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (9999, ?)", admin)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it("rejects a grant from someone who is not an account", () => {
    const holder = insertUser({ username: "holder", status: "active" });

    expect(() => run("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, 9999)", holder)).toThrow(
      /FOREIGN KEY constraint failed/,
    );
  });

  it("rejects a second grant to the same person", () => {
    const admin = insertUser({ username: "admin_one", status: "active" });
    const holder = insertUser({ username: "holder", status: "active" });
    run("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)", holder, admin);

    expect(() => run("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)", holder, admin)).toThrow(
      /UNIQUE constraint failed: slot_operator_grants.user_id/,
    );
  });

  it("lets the admin hold the grant like anyone else", () => {
    const admin = insertUser({ username: "admin_one", status: "active" });
    run("INSERT INTO site_admin (id, user_id) VALUES (1, ?)", admin);

    expect(() => run("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)", admin, admin)).not.toThrow();
  });
});

describe("user_sessions", () => {
  it("rejects a session for someone who is not an account", () => {
    expect(() =>
      run("INSERT INTO user_sessions (token_sha256, user_id, expires_at) VALUES ('abc', 9999, 'x')"),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("rejects two sessions sharing one token hash", () => {
    const user = insertUser({ status: "active" });
    run("INSERT INTO user_sessions (token_sha256, user_id, expires_at) VALUES ('abc', ?, 'x')", user);

    expect(() =>
      run("INSERT INTO user_sessions (token_sha256, user_id, expires_at) VALUES ('abc', ?, 'y')", user),
    ).toThrow(/UNIQUE constraint failed: user_sessions.token_sha256/);
  });
});

describe("login_attempts", () => {
  it("rejects an outcome outside failure and success", () => {
    expect(() =>
      run("INSERT INTO login_attempts (username_lower, address_hash, outcome) VALUES ('x', 'y', 'maybe')"),
    ).toThrow(/CHECK constraint failed/);
  });

  it("records an attempt against a username that does not exist", () => {
    expect(() =>
      run("INSERT INTO login_attempts (username_lower, address_hash, outcome) VALUES ('nobody', 'y', 'failure')"),
    ).not.toThrow();
  });
});

describe("layout_files", () => {
  function insertFile(overrides: Partial<Record<string, unknown>> = {}): void {
    const owner = (overrides.owner_user_id as number | undefined) ?? insertUser({ status: "active" });
    run(
      `INSERT INTO layout_files (owner_user_id, relative_path, byte_size, sha256, kind, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      owner,
      overrides.relative_path ?? "chip.gds",
      overrides.byte_size ?? 1024,
      overrides.sha256 ?? "deadbeef",
      overrides.kind ?? "gds",
      overrides.deleted_at ?? null,
    );
  }

  it("rejects a file owned by someone who is not an account", () => {
    expect(() => insertFile({ owner_user_id: 9999 })).toThrow(/FOREIGN KEY constraint failed/);
  });

  it("rejects a negative byte size", () => {
    expect(() => insertFile({ byte_size: -1 })).toThrow(/CHECK constraint failed/);
  });

  it("rejects a blank relative path", () => {
    expect(() => insertFile({ relative_path: "  " })).toThrow(/CHECK constraint failed/);
  });

  it("rejects a kind outside gds, svg, png and derived", () => {
    expect(() => insertFile({ kind: "oas" })).toThrow(/CHECK constraint failed/);
  });

  it("rejects two live files at one path for one owner", () => {
    const owner = insertUser({ status: "active" });
    insertFile({ owner_user_id: owner, relative_path: "chip.gds" });

    expect(() => insertFile({ owner_user_id: owner, relative_path: "chip.gds" })).toThrow(
      /UNIQUE constraint failed/,
    );
  });

  it("allows the same path again once the earlier file is soft deleted", () => {
    const owner = insertUser({ status: "active" });
    insertFile({ owner_user_id: owner, relative_path: "chip.gds", deleted_at: "2026-01-01 00:00:00" });

    expect(() => insertFile({ owner_user_id: owner, relative_path: "chip.gds" })).not.toThrow();
  });

  it("allows two owners to use the same path", () => {
    const first = insertUser({ username: "owner_one", status: "active" });
    const second = insertUser({ username: "owner_two", status: "active" });
    insertFile({ owner_user_id: first, relative_path: "chip.gds" });

    expect(() => insertFile({ owner_user_id: second, relative_path: "chip.gds" })).not.toThrow();
  });
});
