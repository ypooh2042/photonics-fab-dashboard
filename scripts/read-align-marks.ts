import path from "node:path";
import Database from "better-sqlite3";
import { readLayoutMarks, type MarkReadingOutcome } from "../apps/web/lib/beta/layout-mark-reading";
import { layoutsForMarkReading, type MarkReadingRow } from "../apps/web/lib/beta/layouts";

/**
 * Reads the alignment marks of one ready layout, or of every one, out of its
 * stored GDS, for a layout analysed before the analyzer read them.
 *
 *   npm run db:read-align-marks -- --db <path> --layout <id> [--dry-run]
 *   npm run db:read-align-marks -- --db <path> --all [--dry-run]
 *
 * WHY IT EXISTS. 파일 정보 shows where a layout's marks are, off
 * `layouts.align_marks_json`, and 0061 added that column NULL on every row
 * already there. A NULL row's dialog says its marks are unmeasured until this
 * reads them.
 *
 * `--db <path>` IS REQUIRED AND THE SCRIPT REFUSES WITHOUT IT, for
 * redraw-layout-preview.ts's reason: every other command here falls back to the
 * live database, and this one updates rows. DB_PATH is set from it, because
 * lib/beta/storage.ts derives the layout storage directory from DB_PATH and the
 * GDS it reads is the one beside the database this run names.
 *
 * SAFE TO RUN TWICE. Only rows whose column is NULL are selected, and the write
 * is guarded on the column still being NULL, so a row read once, by this or by
 * its own analysis, is never written again. It writes no other column.
 *
 * IT YIELDS TO THE ANALYSIS QUEUE, as redraw-layout-preview.ts does: before
 * each layout it reads how many analyses are waiting or running, in
 * `--queue-db` if given and in `--db` otherwise, and stops when that is not
 * zero.
 *
 * `--dry-run` still calls the analyzer and reports how many marks it found; it
 * writes nothing.
 */

function flag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? undefined : argv[index + 1];
}

function has(argv: readonly string[], name: string): boolean {
  return argv.includes(`--${name}`);
}

function line(text: string): void {
  process.stdout.write(`${text}\n`);
}

function refuse(text: string): number {
  process.stderr.write(`error   ${text}\n`);
  return 2;
}

function describe(outcome: MarkReadingOutcome): string {
  switch (outcome.kind) {
    case "would_store":
      return `would   store ${outcome.count} mark(s)`;
    case "stored":
      return `store   ${outcome.count} mark(s)`;
    case "already_read":
      return "skip    read since it was selected; nothing written";
    case "no_marks":
      return "miss    the analyzer answered no align_marks, so it predates them; nothing written";
    case "unreadable":
      return `miss    ${outcome.reason}; nothing written`;
  }
}

const FAILED: ReadonlySet<MarkReadingOutcome["kind"]> = new Set(["no_marks", "unreadable"]);

function queueLength(queue: Database.Database): number {
  return (
    queue
      .prepare("SELECT COUNT(*) AS n FROM layouts WHERE analysis_state IN ('waiting', 'analyzing')")
      .get() as { n: number }
  ).n;
}

async function main(argv: readonly string[]): Promise<number> {
  const named = flag(argv, "db");
  if (named === undefined) {
    return refuse(
      "--db <path> is required. This script updates layout rows, and every other command here\n" +
        "        defaults to the live database.",
    );
  }
  const only = flag(argv, "layout");
  const all = has(argv, "all");
  if ((only === undefined) === !all) return refuse("name exactly one of --layout <id> and --all.");
  const layoutId = only === undefined ? undefined : Number(only);
  if (layoutId !== undefined && !(Number.isInteger(layoutId) && layoutId > 0)) {
    return refuse(`--layout takes a layout id, and ${only} is not one.`);
  }
  const dryRun = has(argv, "dry-run");

  const dbPath = path.resolve(named);
  process.env.DB_PATH = dbPath;
  const queuePath = path.resolve(flag(argv, "queue-db") ?? dbPath);

  const db = new Database(dbPath, { fileMustExist: true });
  const queue = new Database(queuePath, { readonly: true, fileMustExist: true });
  try {
    const rows: readonly MarkReadingRow[] = layoutsForMarkReading(db, layoutId);
    line(`db      ${dbPath}${dryRun ? "  (dry run, nothing is written)" : ""}`);
    line(`queue   ${queuePath}`);
    if (layoutId !== undefined && rows.length === 0) {
      return refuse(`layout ${layoutId} is not a live ready layout whose marks are unread in this database.`);
    }
    line(`found   ${rows.length} live ready layout(s) whose marks are unread`);

    const failures: string[] = [];
    let done = 0;
    for (const row of rows) {
      const waiting = queueLength(queue);
      if (waiting > 0) {
        line(`stop    ${waiting} analysis(es) waiting or running in the queue; ${rows.length - done} layout(s) left`);
        failures.push(`stopped before layout ${row.id}: the analysis queue was not empty`);
        break;
      }
      const started = performance.now();
      const outcome = await readLayoutMarks(db, row, { dryRun });
      const seconds = ((performance.now() - started) / 1000).toFixed(2);
      line(`layout ${row.id}  ${seconds} s  ${describe(outcome)}`);
      if (FAILED.has(outcome.kind)) failures.push(`layout ${row.id}: ${describe(outcome)}`);
      done += 1;
    }

    for (const failure of failures) line(`failed  ${failure}`);
    line(`ok      ${done} of ${rows.length} layout(s) visited, ${failures.length} failure(s)`);
    return failures.length === 0 ? 0 : 1;
  } finally {
    queue.close();
    db.close();
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`error   ${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  },
);
