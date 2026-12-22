import path from "node:path";
import { MigrationError, runMigrations } from "./migrations";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const DEFAULT_DB = path.join(REPO_ROOT, "data", "fab_dashboard.sqlite");

function flag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? undefined : argv[index + 1];
}

async function main(argv: readonly string[]): Promise<number> {
  const dbPath = path.resolve(flag(argv, "db") ?? process.env.DB_PATH ?? DEFAULT_DB);
  const migrationsDir = path.resolve(flag(argv, "migrations") ?? path.join(REPO_ROOT, "db", "migrations"));
  const baselinePath = path.resolve(flag(argv, "baseline") ?? path.join(REPO_ROOT, "db", "schema.sql"));

  try {
    const result = await runMigrations({ dbPath, migrationsDir, baselinePath });
    if (result.backupPath) process.stdout.write(`backup  ${result.backupPath}\n`);
    for (const name of result.applied) process.stdout.write(`apply   ${name}\n`);
    process.stdout.write(
      `ok      ${result.applied.length} applied, ${result.alreadyApplied.length} already applied\n`,
    );
    return 0;
  } catch (error) {
    if (error instanceof MigrationError) {
      process.stderr.write(`error   ${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`error   ${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  },
);
