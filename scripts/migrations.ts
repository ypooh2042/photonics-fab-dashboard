import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

/**
 * SHA-256 of db/schema.sql, the pre-accounts baseline. Re-checked on every run
 * so DDL added to that file fails the migrate instead of becoming a second,
 * silently divergent source of truth. Changing this constant is the deliberate
 * act of re-baselining.
 */
export const FROZEN_BASELINE_SHA256 =
  "6785277e2d81297905736331470556d6213e43bc37bd8e5bdd9e4ec33c3fce16";

const FILE_NAME_PATTERN = /^(\d{4})_([a-z0-9_]+)\.sql$/;

export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationError";
  }
}

export interface MigrationFile {
  readonly version: number;
  readonly name: string;
  readonly fileName: string;
  readonly sha256: string;
  readonly sql: string;
}

export interface AppliedMigration {
  readonly version: number;
  readonly name: string;
  readonly sha256: string;
  readonly appliedAt: string;
}

export interface MigrationPlan {
  readonly applied: readonly AppliedMigration[];
  readonly pending: readonly MigrationFile[];
}

export interface MigrateOptions {
  readonly dbPath: string;
  readonly migrationsDir: string;
  readonly baselinePath: string;
  readonly backupDir?: string;
}

export interface MigrateResult {
  readonly applied: readonly string[];
  readonly alreadyApplied: readonly string[];
  readonly backupPath: string | null;
}

function digest(contents: Buffer): string {
  return createHash("sha256").update(contents).digest("hex");
}

function fileNameFor(version: number, name: string): string {
  return `${String(version).padStart(4, "0")}_${name}.sql`;
}

export function assertBaselineFrozen(baselinePath: string): void {
  let found: string;
  try {
    found = digest(readFileSync(baselinePath));
  } catch (error) {
    throw new MigrationError(`cannot read the frozen baseline ${baselinePath}: ${String(error)}`);
  }
  if (found !== FROZEN_BASELINE_SHA256) {
    throw new MigrationError(
      `${baselinePath} is the frozen baseline and its content changed ` +
        `(expected ${FROZEN_BASELINE_SHA256}, found ${found}). ` +
        `Move the change into a new db/migrations file, or re-baseline deliberately ` +
        `by updating FROZEN_BASELINE_SHA256 in scripts/migrations.ts.`,
    );
  }
}

export function readMigrationFiles(migrationsDir: string): MigrationFile[] {
  let entries: string[];
  try {
    entries = readdirSync(migrationsDir);
  } catch (error) {
    throw new MigrationError(`cannot read the migrations directory ${migrationsDir}: ${String(error)}`);
  }

  const files: MigrationFile[] = [];
  const seen = new Map<number, string>();
  for (const entry of entries.filter((name) => name.endsWith(".sql")).sort()) {
    const match = FILE_NAME_PATTERN.exec(entry);
    if (!match) {
      throw new MigrationError(
        `${entry} is not a migration file name. Use NNNN_lower_snake_case.sql, as in 0002_slot_booking.sql.`,
      );
    }
    const version = Number(match[1]);
    const clash = seen.get(version);
    if (clash) {
      throw new MigrationError(`${entry} and ${clash} share version ${version}. Renumber one of them.`);
    }
    seen.set(version, entry);

    const contents = readFileSync(path.join(migrationsDir, entry));
    files.push({
      version,
      name: match[2],
      fileName: entry,
      sha256: digest(contents),
      sql: contents.toString("utf8"),
    });
  }
  return files;
}

function ensureLedger(db: Database.Database): void {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    INTEGER PRIMARY KEY,
       name       TEXT NOT NULL,
       sha256     TEXT NOT NULL,
       applied_at TEXT NOT NULL DEFAULT (datetime('now'))
     )`,
  );
}

function readApplied(db: Database.Database): AppliedMigration[] {
  const rows = db
    .prepare("SELECT version, name, sha256, applied_at FROM schema_migrations ORDER BY version")
    .all() as { version: number; name: string; sha256: string; applied_at: string }[];
  return rows.map((row) => ({
    version: row.version,
    name: row.name,
    sha256: row.sha256,
    appliedAt: row.applied_at,
  }));
}

export function planMigrations(
  applied: readonly AppliedMigration[],
  files: readonly MigrationFile[],
): MigrationPlan {
  const byVersion = new Map(files.map((file) => [file.version, file]));

  const drift: string[] = [];
  for (const row of applied) {
    const file = byVersion.get(row.version);
    if (!file) {
      drift.push(`${fileNameFor(row.version, row.name)} is recorded as applied but no longer exists`);
      continue;
    }
    if (file.sha256 !== row.sha256) {
      drift.push(`${file.fileName} changed after it was applied (recorded ${row.sha256}, found ${file.sha256})`);
    }
  }
  if (drift.length > 0) {
    throw new MigrationError(
      `applied migrations no longer match the files on disk:\n  ${drift.join("\n  ")}\n` +
        `An applied migration is immutable. Add a new migration instead of editing one.`,
    );
  }

  const appliedVersions = new Set(applied.map((row) => row.version));
  const highestApplied = applied.reduce((max, row) => Math.max(max, row.version), 0);
  const pending = files.filter((file) => !appliedVersions.has(file.version));

  const outOfOrder = pending.filter((file) => file.version < highestApplied);
  if (outOfOrder.length > 0) {
    throw new MigrationError(
      `${outOfOrder.map((file) => file.fileName).join(", ")} number below the highest applied ` +
        `version ${highestApplied}, so applying them now would not reproduce this database on a ` +
        `fresh install. Renumber them above ${highestApplied}.`,
    );
  }

  return { applied, pending };
}

async function backupDatabase(
  db: Database.Database,
  dbPath: string,
  backupDir: string,
  firstPendingVersion: number,
): Promise<string> {
  mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.basename(dbPath, path.extname(dbPath));
  const target = path.join(
    backupDir,
    `${base}.${stamp}.pre-${String(firstPendingVersion).padStart(4, "0")}.sqlite`,
  );
  // db.backup() rather than a file copy: under WAL the committed state is split
  // across the main file and the -wal file, so copying only the main file can
  // capture a database that is missing its most recent transactions.
  await db.backup(target);
  return target;
}

function applyMigration(db: Database.Database, file: MigrationFile): void {
  const record = db.prepare("INSERT INTO schema_migrations (version, name, sha256) VALUES (?, ?, ?)");
  // SQLite DDL is transactional, so this commits the schema change and its
  // ledger row together or leaves neither. A crash part way through rolls the
  // whole file back and the next run reapplies it from the start.
  const apply = db.transaction(() => {
    db.exec(file.sql);
    const violations = db.pragma("foreign_key_check") as unknown[];
    if (violations.length > 0) {
      throw new MigrationError(
        `${file.fileName} leaves ${violations.length} foreign key violation(s) behind; rolled back.`,
      );
    }
    record.run(file.version, file.name, file.sha256);
  });
  apply.immediate();
}

export async function runMigrations(options: MigrateOptions): Promise<MigrateResult> {
  assertBaselineFrozen(options.baselinePath);
  const files = readMigrationFiles(options.migrationsDir);

  const db = new Database(options.dbPath);
  try {
    db.pragma("journal_mode = WAL");
    // Off during migrations so a later migration can rebuild a table the
    // 12-step way. applyMigration runs foreign_key_check inside the same
    // transaction instead, so a violation still fails the file.
    db.pragma("foreign_keys = OFF");
    ensureLedger(db);

    const plan = planMigrations(readApplied(db), files);
    const alreadyApplied = plan.applied.map((row) => fileNameFor(row.version, row.name));
    if (plan.pending.length === 0) {
      return { applied: [], alreadyApplied, backupPath: null };
    }

    const backupDir = options.backupDir ?? path.join(path.dirname(options.dbPath), "backups");
    const backupPath = await backupDatabase(db, options.dbPath, backupDir, plan.pending[0].version);

    const applied: string[] = [];
    for (const file of plan.pending) {
      applyMigration(db, file);
      applied.push(file.fileName);
    }
    return { applied, alreadyApplied, backupPath };
  } finally {
    db.close();
  }
}
