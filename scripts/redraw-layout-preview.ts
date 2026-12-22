import path from "node:path";
import Database from "better-sqlite3";
import { redrawLayoutPreview, type RedrawOutcome } from "../apps/web/lib/beta/layout-preview-redraw";
import { layoutsForPreviewRedraw, type PreviewRedrawRow } from "../apps/web/lib/beta/layouts";

/**
 * Redraws the PNG preview of one ready layout, or of every one, out of its
 * stored GDS.
 *
 *   npm run db:redraw-layout-preview -- --db <path> --layout <id> [--force] [--dry-run]
 *   npm run db:redraw-layout-preview -- --db <path> --all [--force] [--dry-run]
 *
 * WHY IT EXISTS. A card on 내 레이아웃 draws the analyzer's PNG and nothing
 * else, because the flat SVG shows the field blocks and the owner keeps those
 * off every thumbnail. A layout stored before PNG
 * previews names a flat SVG instead, and its card says it has no preview until
 * this gives it one. `--force` redraws a layout that already has a PNG, which
 * is how a change in how the analyzer frames its picture reaches the layouts
 * stored before it.
 *
 * `--db <path>` IS REQUIRED AND THE SCRIPT REFUSES WITHOUT IT, for
 * backfill-layout-pattern-svg.ts's reason: every other command here falls back
 * to the live database, and this one writes bytes into somebody's storage and
 * updates their row. DB_PATH is set from it, because lib/beta/storage.ts derives
 * the layout storage directory from DB_PATH, and the bytes belong beside the
 * database this run names. A copy therefore reads and writes the `layouts/`
 * directory beside the copy, never the live one.
 *
 * SAFE TO RUN TWICE. Without `--force` a layout that already has a PNG is
 * skipped on its row, before its GDS is read. With it, a second run replaces
 * the PNG the first one stored and retires it, so either way a layout ends with
 * one live preview row and every earlier one soft-deleted.
 *
 * IT YIELDS TO THE ANALYSIS QUEUE. The analyzer it calls is the one designers'
 * uploads wait on, so before each layout it reads how many analyses are
 * waiting or running, in `--queue-db` if given and in `--db` otherwise, and
 * stops when that is not zero. A copy's queue is frozen, so a run against a
 * copy names the live file there; it is opened read-only.
 *
 * `--dry-run` still calls the analyzer, because the bytes and the time are the
 * answer the operator wants before committing; it writes nothing.
 *
 * Through the npm script and not `npx tsx`, which cannot resolve `@/lib/db`
 * from here: backfill-layout-pattern-svg.ts measured that, and
 * scripts/tsconfig.dom-coupled.json says why this file is in it.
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

function describe(outcome: RedrawOutcome): string {
  switch (outcome.kind) {
    case "has_png":
      return `skip    already has PNG preview file ${outcome.fileId}; nothing to do (--force redraws it)`;
    case "would_store":
      return `would   store a ${outcome.bytes} byte PNG`;
    case "stored": {
      const retired =
        outcome.retired.kind === "none"
          ? "it named no preview before"
          : outcome.retired.kind === "retired"
            ? `retired file ${outcome.retired.fileId}`
            : `file ${outcome.retired.fileId} kept, another column names it`;
      return `store   ${outcome.bytes} byte PNG as file ${outcome.fileId}, ${retired}`;
    }
    case "no_png":
      return "miss    the analyzer sent no PNG; nothing written";
    case "unreadable":
      return `miss    ${outcome.reason}; nothing written`;
  }
}

const FAILED: ReadonlySet<RedrawOutcome["kind"]> = new Set(["no_png", "unreadable"]);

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
      "--db <path> is required. This script writes bytes into a person's layout storage and\n" +
        "        updates their rows, and every other command here defaults to the live database.",
    );
  }
  const only = flag(argv, "layout");
  const all = has(argv, "all");
  if ((only === undefined) === !all) return refuse("name exactly one of --layout <id> and --all.");
  const layoutId = only === undefined ? undefined : Number(only);
  if (layoutId !== undefined && !(Number.isInteger(layoutId) && layoutId > 0)) {
    return refuse(`--layout takes a layout id, and ${only} is not one.`);
  }
  const options = { force: has(argv, "force"), dryRun: has(argv, "dry-run") };

  const dbPath = path.resolve(named);
  process.env.DB_PATH = dbPath;
  const queuePath = path.resolve(flag(argv, "queue-db") ?? dbPath);

  const db = new Database(dbPath, { fileMustExist: true });
  const queue = new Database(queuePath, { readonly: true, fileMustExist: true });
  try {
    db.pragma("foreign_keys = ON");
    const rows: readonly PreviewRedrawRow[] = layoutsForPreviewRedraw(db, layoutId);
    line(`db      ${dbPath}${options.dryRun ? "  (dry run, nothing is written)" : ""}`);
    line(`queue   ${queuePath}`);
    if (layoutId !== undefined && rows.length === 0) {
      return refuse(`layout ${layoutId} is not a live ready layout in this database.`);
    }
    line(`found   ${rows.length} live ready layout(s)${options.force ? ", redrawing every one" : ""}`);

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
      const outcome = await redrawLayoutPreview(db, row, options);
      const seconds = ((performance.now() - started) / 1000).toFixed(2);
      line(`layout ${row.id}  owner ${row.ownerUserId}  ${seconds} s  ${describe(outcome)}`);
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
