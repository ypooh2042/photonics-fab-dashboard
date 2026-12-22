import { afterEach, describe, expect, it } from "vitest";
import { createDbAtVersion, type PartialDb } from "./testing/migrated-db";

/** 0076 through SQL: the old site's tables go, and a flow converted from one of them stays whole. */

const KEPT_FROM_THE_BASELINE = ["audit_log", "weekly_schedule_settings"];

let partial: PartialDb;

afterEach(() => {
  partial.close();
});

function tables(): string[] {
  return (
    partial.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name);
}

function insert(sql: string, ...values: (string | number)[]): number {
  return Number(partial.db.prepare(sql).run(...values).lastInsertRowid);
}

describe("0076 over a database at 0075", () => {
  it("leaves of the old baseline only the tables this site reads", async () => {
    partial = await createDbAtVersion(0);
    const baseline = tables().filter((name) => name !== "schema_migrations");
    await partial.applyRest();

    const after = new Set(tables());
    expect(baseline.filter((name) => after.has(name)).sort()).toEqual(KEPT_FROM_THE_BASELINE);
  });

  it("keeps a converted flow, its steps and its tag when the run it came from goes", async () => {
    partial = await createDbAtVersion(75);
    const owner = insert(
      `INSERT INTO users (username, display_name, email, password_hash, status)
       VALUES ('designer_one', 'Designer One', 'one@lab.example', 'not-a-real-hash', 'active')`,
    );
    const project = insert("INSERT INTO projects (slug, name, vault_folder) VALUES ('ring', 'Ring Bus', 'vault')");
    const run = insert(
      `INSERT INTO chip_runs (project_id, label, first_seen_date, last_updated_date)
       VALUES (?, 'run X1', '2026-06-01', '2026-06-02')`,
      project,
    );
    const chip = insert("INSERT INTO chips (owner_user_id, name, legacy_run_id) VALUES (?, 'run X1', ?)", owner, run);
    insert("INSERT INTO flow_steps (chip_id, position, step_type, planned_params) VALUES (?, 1, 'etch', '{}')", chip);
    insert("INSERT INTO chip_tags (chip_id, tag) VALUES (?, 'Ring Bus')", chip);
    const before = partial.db.prepare("SELECT id, name, created_at, updated_at FROM chips").all();

    await partial.applyRest();

    expect(partial.db.prepare("SELECT id, name, created_at, updated_at FROM chips").all()).toEqual(before);
    expect(partial.db.prepare("SELECT chip_id, step_type FROM flow_steps").all()).toEqual([
      { chip_id: chip, step_type: "etch" },
    ]);
    expect(partial.db.prepare("SELECT tag FROM chip_tags").all()).toEqual([{ tag: "Ring Bus" }]);
    expect(partial.db.pragma("foreign_key_check")).toEqual([]);
    expect(partial.db.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  });
});
