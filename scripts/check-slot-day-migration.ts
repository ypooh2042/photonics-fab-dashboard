import path from "node:path";
import Database from "better-sqlite3";
import { storedUtcToLabLocalInput } from "../apps/web/lib/beta/lab-time";
import { runMigrations } from "./migrations";

/**
 * Checks 0043's one piece of arithmetic against every row it converts, and then
 * against a fact the lab wrote down before that arithmetic existed.
 *
 * WHAT CAN GO WRONG AND WHY NOTHING ELSE WOULD CATCH IT. 0043 drops a slot's
 * start instant and gives every slot a day, so each e-beam row's new `on_date`
 * comes out of `date(starts_at, '+9 hours')` in SQL. Get that wrong by an hour
 * and a late evening session lands on the wrong day; get the sign wrong and
 * every e-beam slot in the lab moves. Neither shows up as an error. The row
 * count is the same, every CHECK still passes, and the calendar simply draws the
 * lab's runs on days the lab is not running them.
 *
 * SO THE SAME QUESTION IS ASKED TWICE BY TWO ROUTES THAT SHARE NOTHING. The
 * migration asks SQLite, with the offset written down. This asks
 * lib/beta/lab-time.ts, which reads the offset out of the zone database for the
 * instant in question and is the function every screen already dates a slot
 * with. Agreement between those two is the claim 0043's header makes, and this
 * is that claim measured rather than argued.
 *
 * AND A THIRD ROUTE FOR THE ROWS THAT HAVE ONE. A placed slot carries
 * `placed_for_date`, which lib/beta/slot-placement.ts set from the lab's own
 * calendar at placement time and which 0043 does not touch. For an occurrence
 * nobody has moved, the converted day has to equal it. Neither side of that
 * comparison does any zone arithmetic, so it is the one check here that would
 * survive the other two being wrong together in the same direction.
 *
 * IT REPORTS THE BOUNDARY ROWS SEPARATELY BECAUSE THEY ARE THE ONLY INTERESTING
 * ONES. A slot whose UTC day and lab day agree is converted correctly by any
 * arithmetic at all, including none, so a run over such rows alone proves
 * nothing. The rows worth reading are those stored at 15:00 UTC or later, where
 * the lab is already on the next day. Their count is printed whether it is zero
 * or not, because a reviewer has to be able to tell a passing check from a check
 * that had nothing to look at.
 *
 * `--db` IS REQUIRED AND HAS NO DEFAULT, which is where this deliberately
 * differs from scripts/migrate.ts and scripts/place-slots.ts. Those default to
 * the live database because their job is to act on it. This one's job is to run
 * a migration and then grade it, and nobody needs that done to the live file: it
 * is run against a copy, and a copy is named or nothing happens.
 *
 * Point it at a database below 0043 and it does the whole thing: snapshot, run
 * every pending migration, compare. Against one already at 0043 it refuses,
 * because the column it would grade the answers against is gone, and a check
 * that cannot see the question is worse than no check.
 */

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const BASELINE = path.join(REPO_ROOT, "db", "schema.sql");
const MIGRATIONS = path.join(REPO_ROOT, "db", "migrations");

/** The migration this grades. Below it there is a `starts_at` to grade against; at it there is not. */
const UNDER_TEST = 43;

interface BeforeRow {
  id: number;
  step_type: string;
  starts_at: string | null;
  duration_minutes: number | null;
  on_date: string | null;
  placed_for_date: string | null;
}

interface AfterRow {
  id: number;
  step_type: string;
  duration_minutes: number | null;
  on_date: string;
  placed_for_date: string | null;
}

function flag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? undefined : argv[index + 1];
}

/** Opened read-only for every read, so a grader cannot be the thing that changed the answer. */
function readOnly<T>(dbPath: string, read: (db: Database.Database) => T): T {
  const db = new Database(dbPath, { readonly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
}

function versionOf(dbPath: string): number {
  return readOnly(dbPath, (db) => {
    const row = db.prepare("SELECT MAX(version) AS v FROM schema_migrations").get() as {
      v: number | null;
    };
    return row.v ?? 0;
  });
}

/**
 * The lab's day for a row as it stood before the migration, by the route the
 * running application uses.
 *
 * A date row already answers this and comes back unchanged, which is also how
 * the check notices a migration that recomputed one instead of copying it.
 */
function labDayOf(row: BeforeRow): string {
  if (row.starts_at === null) {
    if (row.on_date === null) throw new Error(`slot ${row.id} had neither a start nor a day`);
    return row.on_date;
  }
  return storedUtcToLabLocalInput(row.starts_at).slice(0, 10);
}

async function run(argv: readonly string[]): Promise<number> {
  const named = flag(argv, "db");
  if (named === undefined) {
    process.stderr.write(
      "check-slot-day-migration: --db <path> is required, and it has to be a copy.\n" +
        "Take one with: sqlite3 \"file:<live>?mode=ro\" \"VACUUM INTO '<copy>'\"\n",
    );
    return 2;
  }
  const dbPath = path.resolve(named);

  const startedAt = versionOf(dbPath);
  if (startedAt >= UNDER_TEST) {
    process.stderr.write(
      `check-slot-day-migration: ${dbPath} is already at ${startedAt}, so starts_at is gone and\n` +
        `nothing is left to grade the converted days against. Take a fresh copy of a database\n` +
        `below ${UNDER_TEST}.\n`,
    );
    return 2;
  }

  const before = readOnly(dbPath, (db) =>
    db
      .prepare(
        `SELECT id, step_type, starts_at, duration_minutes, on_date, placed_for_date
           FROM slots ORDER BY id`,
      )
      .all(),
  ) as BeforeRow[];

  process.stdout.write(`db        ${dbPath}\n`);
  process.stdout.write(`version   ${startedAt} before\n`);
  process.stdout.write(`rows      ${before.length} slots before\n`);

  await runMigrations({ dbPath, migrationsDir: MIGRATIONS, baselinePath: BASELINE });

  const after = readOnly(dbPath, (db) =>
    db
      .prepare(
        `SELECT id, step_type, duration_minutes, on_date, placed_for_date
           FROM slots ORDER BY id`,
      )
      .all(),
  ) as AfterRow[];

  process.stdout.write(`version   ${versionOf(dbPath)} after\n`);
  process.stdout.write(`rows      ${after.length} slots after\n`);

  const byId = new Map(after.map((row) => [row.id, row]));
  const problems: string[] = [];
  let crossed = 0;
  let converted = 0;
  let copied = 0;
  let onIdentity = 0;

  for (const was of before) {
    const now = byId.get(was.id);
    if (now === undefined) {
      problems.push(`slot ${was.id} is gone`);
      continue;
    }
    byId.delete(was.id);

    const expected = labDayOf(was);
    if (was.starts_at === null) copied += 1;
    else converted += 1;

    // The rows the arithmetic is actually tested by: stored late enough in the
    // UTC day that the lab is already on the next one.
    if (was.starts_at !== null && was.starts_at.slice(0, 10) !== expected) {
      crossed += 1;
      process.stdout.write(
        `boundary  slot ${was.id}  ${was.starts_at} UTC  ->  ${now.on_date}  (lab-time.ts: ${expected})\n`,
      );
    }

    if (now.on_date !== expected) {
      problems.push(
        `slot ${was.id}: on_date is ${now.on_date}, lab-time.ts says ${expected}` +
          (was.starts_at === null
            ? " (a date row, which should have been copied as it stood)"
            : ` from ${was.starts_at} UTC`),
      );
    }
    if (now.duration_minutes !== was.duration_minutes) {
      problems.push(`slot ${was.id}: 가용시간 moved, ${was.duration_minutes} -> ${now.duration_minutes}`);
    }
    if (now.step_type !== was.step_type) {
      problems.push(`slot ${was.id}: step type moved, ${was.step_type} -> ${now.step_type}`);
    }
    if (now.placed_for_date !== was.placed_for_date) {
      problems.push(`slot ${was.id}: placed_for_date moved, ${was.placed_for_date} -> ${now.placed_for_date}`);
    }

    // The third route. A placed occurrence nobody moved lands on its own
    // identity date; one an operator did move is reported rather than failed,
    // because `WHERE the window sits is deliberately not guarded`.
    if (now.placed_for_date !== null) {
      if (now.on_date === now.placed_for_date) onIdentity += 1;
      else
        process.stdout.write(
          `moved     slot ${was.id}  on ${now.on_date}, placed for ${now.placed_for_date}` +
            ` (an operator shifted this occurrence; not a conversion fault)\n`,
        );
    }
  }
  for (const stray of byId.values()) problems.push(`slot ${stray.id} appeared out of nowhere`);

  process.stdout.write(`converted ${converted} e-beam rows from an instant to a day\n`);
  process.stdout.write(`copied    ${copied} date rows unchanged\n`);
  process.stdout.write(`boundary  ${crossed} rows whose lab day is not their UTC day\n`);
  process.stdout.write(`identity  ${onIdentity} placed rows landed on their own placed_for_date\n`);

  if (problems.length > 0) {
    for (const problem of problems) process.stderr.write(`FAIL      ${problem}\n`);
    process.stderr.write(`FAIL      ${problems.length} problem(s)\n`);
    return 1;
  }
  process.stdout.write(`ok        every row's day agrees with lab-time.ts\n`);
  return 0;
}

run(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`error     ${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  },
);
