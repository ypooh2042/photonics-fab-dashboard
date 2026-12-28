import path from "node:path";
import Database from "better-sqlite3";
import { labToday } from "../apps/web/lib/beta/lab-time";
import { placeTimetableSlots, placementHorizon } from "../apps/web/lib/beta/slot-placement";

/**
 * Lays down the 공정 슬롯 the lab's standing runs call for, for a horizon ahead.
 *
 * WHY A COMMAND AND NOT A TIMER OR A PAGE READ. Three triggers were available
 * and each costs something; this is the one whose cost is visible.
 *
 * A systemd timer would need no human, and that is also what is wrong with it:
 * when it stops, the calendar quietly runs dry and the first person to notice is
 * a designer looking for a Friday that is not there. The owner also took a
 * three-hour cron off this project deliberately and moved ingestion to an
 * explicit trigger, so a new unattended writer would be arguing with a decision
 * already made.
 *
 * Generating on a page read would need nobody either, and it would make a GET
 * write. Nothing on this surface does that, every reader of /slots would be
 * mutating the schedule, and the write would run on every page view to discover
 * there was nothing to do.
 *
 * A command is the one that fails loudly. Its cost is that somebody has to run
 * it, and PLACEMENT_HORIZON_WEEKS is sized against exactly that: twelve weeks
 * means the calendar survives a quarter of nobody running it, and running it
 * again at any time is harmless. `npm run slots:place -- --db <path>`.
 *
 * SAFE TO RUN TWICE, which is the property the whole unit is built on. Every
 * occurrence is offered to the database and 0025's unique index keeps the new
 * ones, so a second run reports every date as `already` and writes nothing.
 *
 * A RUN THE SITE ADMIN HAS STOPPED IS PRINTED AND NOT PLACED, one `halted` line
 * each. It is not an error and changes no exit status: the 담당자 opens those slots
 * by hand, and the line is so nobody reads the missing dates as a fault.
 *
 * It takes --db the way scripts/migrate.ts does, and for the sharper reason
 * stated there: the default is the live database, so a run that means to touch a
 * copy has to say so. There is no --dry-run, because `--db <a copy>` is one and
 * is the form that cannot be got wrong: a flag that means "do everything and
 * roll back" is a flag somebody forgets on the run that matters.
 *
 * It imports lib/beta/slot-placement.ts and hands it a connection rather than
 * letting it reach for one, so nothing on this path can touch the database the
 * environment happens to name. That module exists apart from lib/beta/slots.ts
 * for this script's sake as much as its own: slots.ts reaches session.ts and so
 * next/headers, and a CLI typechecked with a DOM-free Node lib cannot carry
 * that.
 */

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const DEFAULT_DB = path.join(REPO_ROOT, "data", "fab_dashboard.sqlite");

function flag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? undefined : argv[index + 1];
}

function main(argv: readonly string[]): number {
  const dbPath = path.resolve(flag(argv, "db") ?? process.env.DB_PATH ?? DEFAULT_DB);
  // The lab's today by default, so the run never places a date nobody can book
  // into. --from exists for a test and for placing a horizon from a stated day.
  const from = flag(argv, "from") ?? labToday();
  const through = flag(argv, "through") ?? placementHorizon(from);

  const db = new Database(dbPath);
  try {
    db.pragma("foreign_keys = ON");
    const run = placeTimetableSlots(db, from, through);

    process.stdout.write(`db      ${dbPath}\n`);
    process.stdout.write(`range   ${run.from} through ${run.through}\n`);
    for (const record of run.records) {
      const owner = record.inChargeUserId === null ? "담당자 없음" : `담당자 ${record.inChargeUserId}`;
      process.stdout.write(
        `${record.outcome === "placed" ? "place  " : "already"} ${record.onDate}  ${record.timetable}  ${owner}\n`,
      );
    }
    for (const timetable of run.halted) {
      process.stdout.write(`halted  ${timetable}  중단됨, 담당자가 직접 엶\n`);
    }
    const placed = run.records.filter((record) => record.outcome === "placed").length;
    const halted = run.halted.length === 0 ? "" : `, ${run.halted.length} halted`;
    process.stdout.write(`ok      ${placed} placed, ${run.records.length - placed} already there${halted}\n`);
    return 0;
  } finally {
    db.close();
  }
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (error) {
  process.stderr.write(`error   ${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
}
