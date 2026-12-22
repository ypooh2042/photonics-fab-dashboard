import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { checkPassword, hashPassword, verifyPassword } from "../apps/web/lib/beta/password";

/**
 * The node half of ./admin_account. It writes only data/fab_dashboard.sqlite,
 * which .gitignore excludes, so keeping a real name out of every committed file
 * is structural rather than a discipline.
 *
 * Secrets arrive through the environment and never through argv, where any
 * other user on the box could read them out of /proc.
 *
 * It imports the web application's own password policy rather than restating
 * it, which is the whole reason this half is TypeScript. The policy and the
 * signup form cannot drift.
 */

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const SCRIPT_ACTOR = "script:admin_account";
const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,31}$/;

class ScriptError extends Error {}

/**
 * Resolved the way the running service resolves it: DB_PATH out of
 * apps/web/.env.local, relative to apps/web, because that is the systemd unit's
 * WorkingDirectory. Reading the same setting is what stops this script writing
 * a different file from the one getDb() serves.
 */
function resolveDbPath(override?: string): string {
  if (override) return path.resolve(override);
  const envFile = path.join(REPO_ROOT, "apps", "web", ".env.local");
  if (existsSync(envFile)) {
    const line = readFileSync(envFile, "utf8")
      .split("\n")
      .find((candidate) => candidate.startsWith("DB_PATH="));
    if (line) {
      const value = line.slice("DB_PATH=".length).trim().replace(/^["']|["']$/g, "");
      if (value) return path.resolve(path.join(REPO_ROOT, "apps", "web"), value);
    }
  }
  return path.join(REPO_ROOT, "data", "fab_dashboard.sqlite");
}

function mask(value: string): string {
  if (value.length <= 2) return "*".repeat(value.length);
  return `${value[0]}${"*".repeat(value.length - 2)}${value[value.length - 1]}`;
}

function maskEmail(value: string): string {
  const at = value.indexOf("@");
  if (at < 1) return mask(value);
  return `${mask(value.slice(0, at))}@${mask(value.slice(at + 1))}`;
}

interface AdminRow {
  id: number;
  username: string;
  display_name: string;
  email: string;
}

function readAdmin(db: Database.Database): AdminRow | null {
  return (db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.email
         FROM site_admin a JOIN users u ON u.id = a.user_id WHERE a.id = 1`,
    )
    .get() ?? null) as AdminRow | null;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new ScriptError(`${name} 환경변수가 비어 있습니다.`);
  return value;
}

function validPassword(password: string): string {
  const problem = checkPassword(password);
  if (problem === "too_short") throw new ScriptError("비밀번호는 10자 이상이어야 합니다.");
  if (problem === "too_long") throw new ScriptError("비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.");
  return password;
}

function validUsername(raw: string): string {
  const lowered = raw.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(lowered)) {
    throw new ScriptError("로그인 ID는 소문자로 시작하고, 소문자·숫자·밑줄(_)만, 3~32자여야 합니다.");
  }
  return lowered;
}

function recordOfficeAssignment(db: Database.Database, fromUserId: number | null, toUserId: number): void {
  db.prepare(
    `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json)
     VALUES (?, 'admin.office_assigned', 'users', ?, NULL, ?)`,
  ).run(SCRIPT_ACTOR, toUserId, JSON.stringify({ fromUserId, toUserId }));
}

function printAdmin(db: Database.Database, label: string): void {
  const admin = readAdmin(db);
  if (!admin) throw new ScriptError("기록 직후 다시 읽었을 때 관리자가 없습니다. 쓰기가 반영되지 않았습니다.");
  process.stdout.write(
    `${label} ${mask(admin.display_name)} / ${maskEmail(admin.email)} / ${mask(admin.username)} (user #${admin.id})\n`,
  );
}

function create(db: Database.Database): void {
  if (readAdmin(db)) throw new ScriptError("이미 관리자가 있습니다. 권한 이전을 사용하세요.");

  const displayName = required("ADMIN_NAME").trim();
  if (!displayName) throw new ScriptError("이름을 입력해주세요.");
  const email = required("ADMIN_EMAIL").trim();
  const username = validUsername(required("ADMIN_USERNAME"));
  const passwordHash = hashPassword(validPassword(required("ADMIN_PASSWORD")));

  const apply = db.transaction(() => {
    const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username) as { id: number } | undefined;
    if (existing) throw new ScriptError("이미 사용 중인 로그인 ID입니다.");
    const result = db
      .prepare(
        `INSERT INTO users (username, display_name, email, password_hash, status)
         VALUES (?, ?, ?, ?, 'active')`,
      )
      .run(username, displayName, email, passwordHash);
    const userId = Number(result.lastInsertRowid);
    db.prepare("INSERT INTO site_admin (id, user_id) VALUES (1, ?)").run(userId);
    recordOfficeAssignment(db, null, userId);
  });
  apply.immediate();

  printAdmin(db, "생성 완료. 관리자:");
}

function edit(db: Database.Database): void {
  const admin = readAdmin(db);
  if (!admin) throw new ScriptError("관리자가 없습니다. 먼저 생성하세요.");

  const displayName = (process.env.ADMIN_NAME ?? "").trim() || admin.display_name;
  const email = (process.env.ADMIN_EMAIL ?? "").trim() || admin.email;
  const username = process.env.ADMIN_USERNAME ? validUsername(process.env.ADMIN_USERNAME) : admin.username;

  const apply = db.transaction(() => {
    const clash = db.prepare("SELECT id FROM users WHERE username = ? AND id <> ?").get(username, admin.id);
    if (clash) throw new ScriptError("이미 사용 중인 로그인 ID입니다.");
    db.prepare(
      "UPDATE users SET display_name = ?, email = ?, username = ?, updated_at = datetime('now') WHERE id = ?",
    ).run(displayName, email, username, admin.id);
  });
  apply.immediate();

  printAdmin(db, "수정 완료. 관리자:");
}

function changePassword(db: Database.Database): void {
  const admin = readAdmin(db);
  if (!admin) throw new ScriptError("관리자가 없습니다. 먼저 생성하세요.");

  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(admin.id) as { password_hash: string };
  if (!verifyPassword(required("ADMIN_CURRENT_PASSWORD"), row.password_hash)) {
    throw new ScriptError("기존 비밀번호가 올바르지 않습니다.");
  }
  const passwordHash = hashPassword(validPassword(required("ADMIN_PASSWORD")));

  const apply = db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      passwordHash,
      admin.id,
    );
    // Every session the admin holds elsewhere dies. The one in the browser they
    // are reading this from dies too, which is correct: the script cannot know
    // which one that is.
    db.prepare(
      "UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL",
    ).run(admin.id);
  });
  apply.immediate();

  const after = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(admin.id) as { password_hash: string };
  if (!verifyPassword(process.env.ADMIN_PASSWORD as string, after.password_hash)) {
    throw new ScriptError("기록 직후 확인에 실패했습니다. 쓰기가 반영되지 않았습니다.");
  }
  process.stdout.write(`비밀번호를 변경했습니다. 다른 기기의 세션은 모두 끊겼습니다. (user #${admin.id})\n`);
}

function transfer(db: Database.Database): void {
  const admin = readAdmin(db);
  if (!admin) throw new ScriptError("관리자가 없습니다. 먼저 생성하세요.");

  const username = validUsername(required("ADMIN_TARGET_USERNAME"));
  const target = db.prepare("SELECT id, status FROM users WHERE username = ?").get(username) as
    | { id: number; status: string }
    | undefined;
  if (!target) throw new ScriptError("그 로그인 ID의 계정이 없습니다.");
  if (target.status !== "active") {
    throw new ScriptError(`그 계정은 상태가 '${target.status}' 입니다. 사용 중인 계정에만 넘길 수 있습니다.`);
  }
  if (target.id === admin.id) {
    process.stdout.write("이미 그 계정이 관리자입니다. 바뀐 것은 없습니다.\n");
    return;
  }

  const apply = db.transaction(() => {
    // One UPDATE of one column. A session carries an identity and never an
    // office, so this takes effect on the next request with no session surgery
    // and the outgoing admin keeps an ordinary active account, along with any
    // slot-operator grant.
    db.prepare("UPDATE site_admin SET user_id = ?, assigned_at = datetime('now') WHERE id = 1").run(target.id);
    recordOfficeAssignment(db, admin.id, target.id);
  });
  apply.immediate();

  printAdmin(db, "권한을 이전했습니다. 관리자:");
}

const COMMANDS: Readonly<Record<string, (db: Database.Database) => void>> = {
  create,
  edit,
  password: changePassword,
  transfer,
};

function status(db: Database.Database): void {
  const admin = readAdmin(db);
  process.stdout.write(admin ? `admin ${admin.id} ${mask(admin.username)}\n` : "none\n");
}

function main(argv: readonly string[]): number {
  const command = argv[0] ?? "";
  const dbIndex = argv.indexOf("--db");
  const dbPath = resolveDbPath(dbIndex === -1 ? undefined : argv[dbIndex + 1]);

  if (!existsSync(dbPath)) {
    process.stderr.write(`데이터베이스를 찾을 수 없습니다: ${dbPath}\n`);
    return 1;
  }

  const db = new Database(dbPath);
  try {
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'site_admin'").get()) {
      process.stderr.write("site_admin 테이블이 없습니다. 먼저 npm run db:migrate 를 실행하세요.\n");
      return 1;
    }
    if (command === "status") {
      status(db);
      return 0;
    }
    const run = COMMANDS[command];
    if (!run) {
      process.stderr.write(`알 수 없는 명령입니다: ${command}\n`);
      return 1;
    }
    run(db);
    return 0;
  } catch (error) {
    if (error instanceof ScriptError) {
      process.stderr.write(`${error.message}\n`);
      return 1;
    }
    throw error;
  } finally {
    db.close();
  }
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}
