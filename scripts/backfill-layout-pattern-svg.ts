import { readFile } from "node:fs/promises";
import path from "node:path";
import Database from "better-sqlite3";
import { analyzeLayout } from "../apps/web/lib/beta/layout-analysis";
import {
  attachPatternDocument,
  layoutsForPatternBackfill,
  patternDocumentOf,
  type PatternBackfillRow,
} from "../apps/web/lib/beta/layouts";

/**
 * Gives every layout already stored the per-layer polygon document 0041 made a
 * place for, so the figure beside the exposure layer list draws its patterns
 * rather than its bounding boxes.
 *
 * WHY A BACKFILL EXISTS AT ALL. The column alone changes nothing a designer can
 * see: upload keeps the document from now on, and every layout uploaded before
 * 0041 has NULL in that column for ever, which is the figure's fallback. The
 * lab's work is in those rows. So the migration turns the feature on for
 * nothing until this has run.
 *
 * `--db <path>` IS REQUIRED AND THE SCRIPT REFUSES WITHOUT IT. Every other
 * command in this directory falls back to <repo>/data, which is the live
 * research database with no staging copy of it, and this one reads a GDS,
 * writes bytes into somebody's storage and updates their rows. A default that
 * is the live database is a default that is wrong exactly when the operator was
 * in a hurry. Naming the path is the one gesture that cannot be made by
 * accident:
 *
 *   npm run db:backfill-pattern-svg -- --db <path> --dry-run
 *
 * THROUGH THE npm SCRIPT AND NOT `npx tsx <this file>`, which is the one way of
 * running it that cannot work. That script pins `--tsconfig
 * scripts/tsconfig.dom-coupled.json`, because lib/beta/layouts.ts imports
 * `@/lib/db` and tsx resolves that alias out of whichever tsconfig sits beside
 * the entry point, which from the repository root is none: measured, a bare
 * `npx tsx` run dies on `Cannot find module '@/lib/db'` before it reads a
 * single argument.
 * migrate.ts and place-slots.ts need no such flag, because nothing in their
 * import chains spells a path that way.
 *
 * SAFE TO RUN TWICE, which is the property that lets a half-finished run be
 * finished rather than undone. A row that already names a document is skipped
 * on the column itself, before its GDS is read, so a second run over a
 * database this has walked re-analyses nothing and writes nothing.
 *
 * `--dry-run` STILL CALLS THE ANALYZER, deliberately. The question the operator
 * needs answered before they commit is how many bytes this adds and which rows
 * come back with nothing, and neither is knowable without the analysis. What
 * the flag skips is the write, so a dry run is the real figures and no
 * consequences. It costs one analysis per layout: measured against this
 * sidecar, a dense layout takes tens of seconds, so a dry run of a large
 * account is minutes rather than seconds.
 *
 * It holds no quota check, which is a decision and not an omission. The bytes
 * are a measurement already taken about a layout already stored, so refusing a
 * row would leave one account's figure permanently on the rectangles with
 * nothing in the interface to explain it, and the account that is full is acted
 * on from the admin listing where `readUsageByOwner` already reports it. What
 * this does instead is print the bytes per row and the total, so `--dry-run`
 * says what the run costs before it is made.
 *
 * It hands `attachPatternDocument` a connection and never lets the library
 * reach for one, the way scripts/place-slots.ts does, so nothing on this path
 * can touch the database the environment happens to name. DB_PATH is set from
 * `--db` all the same, because lib/beta/storage.ts derives the layout storage
 * directory from it and that is where the bytes go.
 *
 * IT IS WHY THIS DIRECTORY HAS TWO TSCONFIGS, and this was the only file in the
 * second until step-descriptions.ts joined it. lib/beta/layouts.ts takes a type
 * from lib/beta/session.ts, which imports `next/headers`, and Next's own
 * declarations do not typecheck standalone: measured, 46 errors against a
 * Node-only `lib` and still 7 with DOM and the React types added, all of them
 * inside node_modules and none in this repository. KaTeX's name `HTMLElement`
 * once, which is the same shape of problem and why the second config is about
 * browser-typed dependencies rather than about Next. So
 * scripts/tsconfig.dom-coupled.json spends skipLibCheck on those two entry
 * points, and scripts/tsconfig.json keeps the check on for the scripts that
 * import nothing but Node, better-sqlite3 and zod. It carried the flag for the
 * whole directory until that split, which was a relaxation the rest paid for and
 * none of them needed. `npm run typecheck:scripts` runs both.
 *
 * What neither config does is widen `lib`: a script here still cannot name
 * `document`, which is the property place-slots.ts relies on and the reason
 * that script was written around lib/beta/slots.ts rather than through it.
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

/** What one layout's turn came to, which is what the run's last line counts. */
type Outcome = "stored" | "skipped" | "unreadable";

async function backfillOne(
  db: Database.Database,
  row: PatternBackfillRow,
  dryRun: boolean,
): Promise<{ readonly outcome: Outcome; readonly bytes: number }> {
  const label = `layout ${row.id}  owner ${row.ownerUserId}`;

  if (row.patternSvgFileId !== null) {
    line(`skip    ${label}  already names file ${row.patternSvgFileId}`);
    return { outcome: "skipped", bytes: 0 };
  }

  let gds: Buffer;
  try {
    gds = await readFile(row.gdsPath);
  } catch (error) {
    line(`miss    ${label}  cannot read its GDS: ${String(error)}`);
    return { outcome: "unreadable", bytes: 0 };
  }

  let document: ReturnType<typeof patternDocumentOf>;
  try {
    document = patternDocumentOf(await analyzeLayout(gds, row.originalFilename));
  } catch (error) {
    line(`miss    ${label}  the analyzer refused it: ${String(error)}`);
    return { outcome: "unreadable", bytes: 0 };
  }

  if (document.kind === "none") {
    line(`skip    ${label}  the analyzer drew no polygons for it`);
    return { outcome: "skipped", bytes: 0 };
  }
  const bytes = document.bytes.byteLength;
  if (dryRun) {
    line(`would   ${label}  ${bytes} bytes`);
    return { outcome: "stored", bytes };
  }

  const fileId = attachPatternDocument(db, row, document.bytes);
  line(`store   ${label}  ${bytes} bytes as file ${fileId}`);
  return { outcome: "stored", bytes };
}

async function main(argv: readonly string[]): Promise<number> {
  const named = flag(argv, "db");
  if (named === undefined) {
    process.stderr.write(
      "error   --db <path> is required. This script reads a GDS, writes bytes into a person's\n" +
        "        layout storage and updates their rows, and every other command here defaults to\n" +
        "        the live database. Name the one you mean.\n",
    );
    return 2;
  }
  const dbPath = path.resolve(named);
  const dryRun = has(argv, "dry-run");
  // lib/beta/storage.ts derives the layout storage directory from DB_PATH, and
  // the bytes have to land beside the database this run names rather than
  // beside the one the environment did.
  process.env.DB_PATH = dbPath;

  const db = new Database(dbPath);
  try {
    db.pragma("foreign_keys = ON");
    const rows = layoutsForPatternBackfill(db);

    line(`db      ${dbPath}${dryRun ? "  (dry run, nothing is written)" : ""}`);
    line(`found   ${rows.length} live layout(s)`);

    const counts: Record<Outcome, number> = { stored: 0, skipped: 0, unreadable: 0 };
    let bytes = 0;
    for (const row of rows) {
      const result = await backfillOne(db, row, dryRun);
      counts[result.outcome] += 1;
      bytes += result.bytes;
    }

    line(
      `ok      ${counts.stored} ${dryRun ? "would be stored" : "stored"}, ${counts.skipped} skipped, ` +
        `${counts.unreadable} unreadable, ${bytes} bytes`,
    );
    // An unreadable row is a layout whose figure stays on the rectangles and
    // whose GDS or analyzer needs looking at, so it is not a clean run.
    return counts.unreadable === 0 ? 0 : 1;
  } finally {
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
