import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MigrationError, runMigrations } from "../../../../scripts/migrations";

const BASELINE = path.resolve(import.meta.dirname, "../../../../db/schema.sql");

let workspace: string;

function fixture(fileName: string, sql: string): string {
  const target = path.join(workspace, "migrations", fileName);
  writeFileSync(target, sql);
  return target;
}

function migrate() {
  return runMigrations({
    dbPath: path.join(workspace, "test.sqlite"),
    migrationsDir: path.join(workspace, "migrations"),
    baselinePath: BASELINE,
  });
}

function openDb(): Database.Database {
  return new Database(path.join(workspace, "test.sqlite"));
}

function tableNames(): string[] {
  const db = openDb();
  try {
    return (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[])
      .map((row) => row.name)
      .sort();
  } finally {
    db.close();
  }
}

function ledger(): { version: number; name: string; sha256: string }[] {
  const db = openDb();
  try {
    return db
      .prepare("SELECT version, name, sha256 FROM schema_migrations ORDER BY version")
      .all() as { version: number; name: string; sha256: string }[];
  } finally {
    db.close();
  }
}

beforeEach(() => {
  workspace = mkdtempSync(path.join(tmpdir(), "fab-migrate-"));
  mkdirSync(path.join(workspace, "migrations"));
  const db = new Database(path.join(workspace, "test.sqlite"));
  db.exec("CREATE TABLE existing_rows (id INTEGER PRIMARY KEY, label TEXT NOT NULL)");
  db.prepare("INSERT INTO existing_rows (label) VALUES ('kept')").run();
  db.close();
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

describe("runMigrations", () => {
  it("applies a pending file, records it, and backs the database up first", async () => {
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");

    const result = await migrate();

    expect(result.applied).toEqual(["0001_alpha.sql"]);
    expect(result.alreadyApplied).toEqual([]);
    expect(tableNames()).toContain("alpha");
    expect(ledger().map((row) => row.name)).toEqual(["alpha"]);
    expect(result.backupPath).not.toBeNull();
    expect(readFileSync(result.backupPath as string).byteLength).toBeGreaterThan(0);
  });

  it("applies nothing and takes no backup on a second run", async () => {
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");
    await migrate();
    const backupsAfterFirst = readdirSync(path.join(workspace, "backups")).length;

    const second = await migrate();

    expect(second.applied).toEqual([]);
    expect(second.alreadyApplied).toEqual(["0001_alpha.sql"]);
    expect(ledger()).toHaveLength(1);
    expect(readdirSync(path.join(workspace, "backups"))).toHaveLength(backupsAfterFirst);
  });

  it("applies files in version order and reports each one", async () => {
    fixture("0002_beta.sql", "CREATE TABLE beta (id INTEGER PRIMARY KEY);");
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");

    const result = await migrate();

    expect(result.applied).toEqual(["0001_alpha.sql", "0002_beta.sql"]);
    expect(ledger().map((row) => row.version)).toEqual([1, 2]);
  });

  it("refuses to run when an applied file's bytes changed, and names the file", async () => {
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");
    await migrate();
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY, tampered TEXT);");

    await expect(migrate()).rejects.toThrow(MigrationError);
    await expect(migrate()).rejects.toThrow(/0001_alpha\.sql changed after it was applied/);
  });

  it("rolls a whole file back when one of its statements fails, and reapplies it once fixed", async () => {
    fixture(
      "0001_alpha.sql",
      "CREATE TABLE alpha (id INTEGER PRIMARY KEY);\nCREATE TABLE alpha_two (id INTEGER PRIMARY KEY);\nthis is not sql;",
    );

    await expect(migrate()).rejects.toThrow();
    expect(tableNames()).not.toContain("alpha");
    expect(tableNames()).not.toContain("alpha_two");

    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");
    const retry = await migrate();

    expect(retry.applied).toEqual(["0001_alpha.sql"]);
    expect(tableNames()).toContain("alpha");
  });

  it("leaves rows written before the migration untouched", async () => {
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");
    await migrate();

    const db = openDb();
    try {
      expect(db.prepare("SELECT label FROM existing_rows").all()).toEqual([{ label: "kept" }]);
    } finally {
      db.close();
    }
  });

  it("refuses a file numbered below the highest applied version", async () => {
    fixture("0002_beta.sql", "CREATE TABLE beta (id INTEGER PRIMARY KEY);");
    await migrate();
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");

    await expect(migrate()).rejects.toThrow(/0001_alpha\.sql number below the highest applied version 2/);
  });

  it("refuses a file name that is not NNNN_lower_snake_case.sql", async () => {
    fixture("add-accounts.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");

    await expect(migrate()).rejects.toThrow(/add-accounts\.sql is not a migration file name/);
  });

  it("refuses to run when the frozen baseline changed", async () => {
    const edited = path.join(workspace, "edited-schema.sql");
    writeFileSync(edited, `${readFileSync(BASELINE, "utf8")}\nCREATE TABLE sneaked_in (id INTEGER PRIMARY KEY);\n`);
    fixture("0001_alpha.sql", "CREATE TABLE alpha (id INTEGER PRIMARY KEY);");

    await expect(
      runMigrations({
        dbPath: path.join(workspace, "test.sqlite"),
        migrationsDir: path.join(workspace, "migrations"),
        baselinePath: edited,
      }),
    ).rejects.toThrow(/is the frozen baseline and its content changed/);
    expect(tableNames()).not.toContain("alpha");
  });
});
