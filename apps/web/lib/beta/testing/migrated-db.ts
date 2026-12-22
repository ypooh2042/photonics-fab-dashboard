import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { runMigrations } from "../../../../../scripts/migrations";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../../..");
const BASELINE = path.join(REPO_ROOT, "db", "schema.sql");
const MIGRATIONS = path.join(REPO_ROOT, "db", "migrations");

/**
 * A database stopped part way up the migration list, which is what a database
 * somebody has been using looks like to the next migration.
 *
 * It exists for one question no other fixture can ask: does a migration carry
 * the rows that are already there. createMigratedDb below runs every file
 * against an empty database, so a file that mangled or dropped a row would pass
 * it. This one stops at `upTo`, hands back the database for rows to be written
 * the old way, and `applyRest` then runs the files above it.
 *
 * The partial directory is a copy rather than a filter, because runMigrations
 * reads a directory and checksums what it finds.
 */
export interface PartialDb {
  readonly db: Database.Database;
  readonly dbPath: string;
  /** The files above it, or only those up to `last` for a test about one conversion whose rows a later file rewrites. */
  applyRest(last?: number): Promise<void>;
  close(): void;
}

export async function createDbAtVersion(upTo: number): Promise<PartialDb> {
  const dataRoot = mkdtempSync(path.join(tmpdir(), "fab-beta-part-"));
  const dbPath = path.join(dataRoot, "fab_dashboard.sqlite");
  const partial = path.join(dataRoot, "migrations");
  mkdirSync(partial);
  const stage = (last: number) => {
    for (const name of readdirSync(MIGRATIONS)) {
      if (Number(name.slice(0, 4)) <= last) copyFileSync(path.join(MIGRATIONS, name), path.join(partial, name));
    }
  };
  stage(upTo);

  const baseline = new Database(dbPath);
  baseline.exec(readFileSync(BASELINE, "utf8"));
  baseline.close();
  await runMigrations({ dbPath, migrationsDir: partial, baselinePath: BASELINE });

  let db = new Database(dbPath);
  db.pragma("foreign_keys = ON");
  return {
    get db() {
      return db;
    },
    dbPath,
    async applyRest(last = Infinity) {
      // Closed first, because runMigrations opens its own handle and takes the
      // write lock to apply a file. Reopened in a finally, because a caller
      // that expects the migration to be refused still has to read the rows
      // back and see that the rollback left them alone.
      db.close();
      stage(last);
      try {
        await runMigrations({ dbPath, migrationsDir: partial, baselinePath: BASELINE });
      } finally {
        db = new Database(dbPath);
        db.pragma("foreign_keys = ON");
      }
    },
    close() {
      db.close();
      rmSync(dataRoot, { recursive: true, force: true });
    },
  };
}

export interface MigratedDb {
  readonly db: Database.Database;
  readonly dbPath: string;
  readonly dataRoot: string;
  close(): void;
}

/**
 * A throwaway database built the way a fresh install is built: the frozen
 * baseline piped in, then every migration applied by the real runner. Tests
 * that assert on schema shape therefore assert on what init-db.sh produces,
 * not on a hand-maintained copy of it.
 */
export async function createMigratedDb(): Promise<MigratedDb> {
  const dataRoot = mkdtempSync(path.join(tmpdir(), "fab-beta-"));
  const dbPath = path.join(dataRoot, "fab_dashboard.sqlite");

  const baseline = new Database(dbPath);
  baseline.exec(readFileSync(BASELINE, "utf8"));
  baseline.close();

  await runMigrations({ dbPath, migrationsDir: MIGRATIONS, baselinePath: BASELINE });

  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");
  return {
    db,
    dbPath,
    dataRoot,
    close() {
      db.close();
      rmSync(dataRoot, { recursive: true, force: true });
    },
  };
}
