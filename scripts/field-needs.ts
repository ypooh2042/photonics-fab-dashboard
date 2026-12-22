import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { STEP_TYPES } from "../apps/web/lib/beta/step-registry";
import { fieldsOf } from "../apps/web/lib/beta/flow-fields";
import { renderFieldNeeds } from "../apps/web/lib/beta/field-needs";

/**
 * Writes `docs/field-needs.md`, and with `--live` also prints how often the lab
 * actually fills each `expected` box.
 *
 * TWO OUTPUTS AND ONLY ONE OF THEM IS A FILE. The document is code facts and is
 * committed. The fill counts are live research data and this repository is
 * public, so they go to a terminal and nowhere else. field-needs.ts's own
 * docblock carries that argument.
 *
 * `--live` opens the database with `readonly` and `fileMustExist`, which is
 * better-sqlite3's own way of promising not to create anything. AGENTS.md's
 * `file:…?mode=ro` rule is about the `sqlite3` CLI, which creates a file on open
 * for even a read query; better-sqlite3 takes the whole string as a path, so the
 * URI form there looks for a directory named `file:` and throws. Measured on the
 * first run of this script. `data/` is the lab's only copy of its research data,
 * so the two promises have to be spelled per tool rather than copied across.
 */

const REPO = path.resolve(import.meta.dirname, "..");
const DOC = path.join(REPO, "docs/field-needs.md");

function writeDoc(): void {
  const rendered = renderFieldNeeds();
  let before = "";
  try {
    before = readFileSync(DOC, "utf8");
  } catch {
    before = "";
  }
  if (before === rendered) {
    console.log("docs/field-needs.md 그대로입니다.");
    return;
  }
  writeFileSync(DOC, rendered);
  console.log(before === "" ? "docs/field-needs.md 만들었습니다." : "docs/field-needs.md 갱신했습니다.");
}

function printLiveFill(dbPath: string): void {
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  const rows = db
    .prepare("SELECT step_type, planned_params FROM flow_steps")
    .all() as { step_type: string; planned_params: string }[];
  db.close();

  const total = new Map<string, number>();
  const filled = new Map<string, Map<string, number>>();
  for (const row of rows) {
    total.set(row.step_type, (total.get(row.step_type) ?? 0) + 1);
    const bag = filled.get(row.step_type) ?? new Map<string, number>();
    filled.set(row.step_type, bag);
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(row.planned_params) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
    for (const [key, value] of Object.entries(parsed ?? {})) {
      const empty =
        value === null ||
        value === undefined ||
        value === "" ||
        (Array.isArray(value) && value.length === 0) ||
        (typeof value === "object" &&
          !Array.isArray(value) &&
          Object.keys(value as object).length === 0);
      if (!empty) bag.set(key, (bag.get(key) ?? 0) + 1);
    }
  }

  console.log("\n라이브 채움 횟수, `expected` 칸만. 이 수치는 파일에 안 들어갑니다.");
  console.log("0회인 칸이 등급을 내릴 후보입니다. 다만 `여부`를 먼저 묻는 칸은");
  console.log("아무도 `예`를 안 골랐다는 뜻일 수도 있으니 그것부터 가려야 합니다.\n");
  for (const stepType of STEP_TYPES) {
    const expected = fieldsOf(stepType).filter((field) => field.need === "expected");
    if (expected.length === 0) continue;
    const steps = total.get(stepType) ?? 0;
    const bag = filled.get(stepType) ?? new Map<string, number>();
    console.log(`## ${stepType}  (라이브 스텝 ${steps}개)`);
    for (const field of expected) {
      const n = bag.get(field.key) ?? 0;
      console.log(`  ${String(n).padStart(2)}/${steps}  ${field.key}`);
    }
  }
  console.log("\n단계 카드 칸은 스텝마다 단계 수가 달라 비율이 안 나옵니다. 거기는 문서의 표를 보세요.");
}

const argv = process.argv.slice(2);
writeDoc();
if (argv.includes("--live")) {
  const flagged = argv.indexOf("--db");
  const dbPath =
    flagged === -1
      ? (process.env.DB_PATH ?? path.join(REPO, "data/fab_dashboard.sqlite"))
      : (argv[flagged + 1] ?? "");
  if (dbPath === "") {
    console.error("--db 뒤에 경로가 없습니다.");
    process.exit(2);
  }
  printLiveFill(path.resolve(REPO, dbPath));
}
