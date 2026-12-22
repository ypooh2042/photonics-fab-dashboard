import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import type { AccountStateSnapshot, AccountStatus } from "./account-state";
import { recordAudit } from "./audit";
import { equipmentOf, listEquipmentOwners, type EquipmentOwner } from "./equipment-owners";
import { AccountError } from "./errors";
import { usernameSchema, type UserId, type Username } from "./ids";
import { checkPassword, hashPassword } from "./password";
import type { PersonNames } from "./person-name";
import type { AdminCaller } from "./session";
import type { SlotStepType } from "./slot-step-types";
import { DEFAULT_QUOTA_BYTES, readUsageByOwner } from "./storage";

/**
 * The only module that issues SQL against users, site_admin and
 * slot_operator_grants.
 *
 * site_admin is read here and written nowhere in the web application. Every
 * write to it comes from ./admin_account, which needs shell access to the box,
 * so no request path can move the admin office however wrong it gets.
 */

export const signupSchema = z.object({
  displayName: z.string().trim().min(1).max(64),
  /**
   * Optional, and normalized here so NULL is the only stored representation of
   * "no English name". A blank box and an absent field are the same answer.
   */
  displayNameEn: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((name) => (name === undefined || name.length === 0 ? null : name)),
  username: usernameSchema,
  /** Contact information only, never a login key and never verified, so a strict pattern could only reject a working address. */
  email: z
    .string()
    .trim()
    .min(3)
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+$/, { error: "email must contain one @ and no whitespace" }),
  password: z.string(),
  passwordConfirm: z.string(),
});

export type SignupInput = z.infer<typeof signupSchema>;

export interface AccountSummary extends PersonNames {
  readonly userId: UserId;
  /** null once the account is retired. The person stays in the list; their login id does not exist any more. */
  readonly username: Username | null;
  readonly email: string;
  readonly status: AccountStatus;
  readonly statusNote: string | null;
  readonly isAdmin: boolean;
  readonly isSlotOperator: boolean;
  /**
   * The machines this person is the lab's 담당자 for, in registry order. A
   * designation, not a capability: a row here lets a designer find who to write
   * to and lets nobody past any check.
   */
  readonly equipment: readonly SlotStepType[];
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
  /** Derived by SUM over the owned-byte tables, never read from a counter column. */
  readonly storageUsedBytes: number;
  readonly storageQuotaBytes: number;
}

export interface AccountCredentials {
  readonly userId: UserId;
  readonly passwordHash: string;
  readonly status: AccountStatus;
  readonly statusNote: string | null;
}

export interface AccountWrite {
  readonly status: AccountStatus;
  readonly statusNote: string | null;
  /** Already hashed. bcrypt at cost 12 takes long enough that hashing inside the write transaction would hold the lock. */
  readonly passwordHash?: string;
}

interface AccountRow {
  id: number;
  username: string | null;
  display_name: string;
  display_name_en: string | null;
  email: string;
  status: AccountStatus;
  status_note: string | null;
  created_at: string;
  last_login_at: string | null;
  storage_quota_bytes: number;
  is_admin: number;
  is_slot_operator: number;
}

/**
 * Creates a pending account. A repeat submit of the same username raises
 * username_taken off the UNIQUE constraint rather than a read-then-write race,
 * and the answer is identical whether or not the email was seen before,
 * because email is not a key.
 */
export function signup(input: SignupInput): { readonly status: "pending" } {
  if (input.password !== input.passwordConfirm) throw new AccountError("password_mismatch");
  const problem = checkPassword(input.password);
  if (problem) throw new AccountError("password_policy", { problem });

  const db = getDb();
  const passwordHash = hashPassword(input.password);
  try {
    const insert = db.prepare(
      // storage_quota_bytes is named rather than left to the column's DEFAULT, so
      // DEFAULT_QUOTA_BYTES is the one place the allowance lives. 0001 set that
      // default to 2 GiB and 0012 raised the allowance to 3; while this INSERT
      // stayed silent the schema decided and the constant was unreachable.
      `INSERT INTO users (username, display_name, display_name_en, email, password_hash, status, storage_quota_bytes)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    );
    const create = db.transaction(() => {
      const result = insert.run(
        input.username,
        input.displayName,
        input.displayNameEn,
        input.email,
        passwordHash,
        DEFAULT_QUOTA_BYTES,
      );
      const userId = Number(result.lastInsertRowid) as UserId;
      recordAudit(db, { kind: "user", userId }, {
        action: "account.signup",
        userId,
        username: input.username,
      });
    });
    create.immediate();
  } catch (error) {
    if (isUniqueViolation(error)) throw new AccountError("username_taken");
    throw error;
  }
  return { status: "pending" };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code.startsWith("SQLITE_CONSTRAINT_")
  );
}

/**
 * A retired account can never be found here. Its username is NULL and no
 * parameter equals NULL in SQL, so the row is unreachable by construction
 * rather than by a status check somebody has to remember to write. The schema
 * pairs the two columns, so a row with a username always has a password hash.
 */
export function findCredentialsByUsername(db: Database.Database, usernameLower: string): AccountCredentials | null {
  const row = db
    .prepare("SELECT id, password_hash, status, status_note FROM users WHERE username = ?")
    .get(usernameLower) as
    | { id: number; password_hash: string; status: AccountStatus; status_note: string | null }
    | undefined;
  if (!row) return null;
  return {
    userId: row.id as UserId,
    passwordHash: row.password_hash,
    status: row.status,
    statusNote: row.status_note,
  };
}

export function findPasswordHash(db: Database.Database, userId: UserId): string | null {
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId) as
    | { password_hash: string }
    | undefined;
  return row?.password_hash ?? null;
}

export function readAccountState(db: Database.Database, userId: UserId): AccountStateSnapshot | null {
  const row = db.prepare("SELECT status, status_note FROM users WHERE id = ?").get(userId) as
    | { status: AccountStatus; status_note: string | null }
    | undefined;
  return row ? { status: row.status, statusNote: row.status_note } : null;
}

export function writeAccountState(db: Database.Database, userId: UserId, write: AccountWrite): void {
  db.prepare(
    `UPDATE users
        SET status = ?,
            status_note = ?,
            password_hash = COALESCE(?, password_hash),
            status_changed_at = datetime('now'),
            updated_at = datetime('now')
      WHERE id = ?`,
  ).run(write.status, write.statusNote, write.passwordHash ?? null, userId);
}

export interface AccountIdentity extends PersonNames {
  /** null once retired, which is also what makes the login id reusable. */
  readonly username: Username | null;
  readonly email: string;
}

/** The person, as opposed to the account. Read before a removal, because one of the two is about to stop existing. */
export function readAccountIdentity(db: Database.Database, userId: UserId): AccountIdentity | null {
  const row = db
    .prepare("SELECT username, display_name, display_name_en, email FROM users WHERE id = ?")
    .get(userId) as
    | { username: string | null; display_name: string; display_name_en: string | null; email: string }
    | undefined;
  if (!row) return null;
  return {
    username: row.username === null ? null : (row.username as Username),
    displayName: row.display_name,
    displayNameEn: row.display_name_en,
    email: row.email,
  };
}

/**
 * Retires the account and keeps the person. The display name and the email
 * stay, because they are what every process record attributes work to; the
 * login id, the password and the admin's note go, because they are the account.
 * The schema pairs these columns, so there is no way to write half of this.
 */
export function retireAccountRow(db: Database.Database, userId: UserId): void {
  db.prepare(
    `UPDATE users
        SET username = NULL,
            password_hash = NULL,
            status = 'deleted',
            status_note = NULL,
            deleted_at = datetime('now'),
            status_changed_at = datetime('now'),
            updated_at = datetime('now')
      WHERE id = ?`,
  ).run(userId);
}

/**
 * Removes the row itself, for an account that never became a member. Every
 * table that points at users either cascades or restricts, so this throws
 * rather than orphaning anything.
 */
export function deleteAccountRow(db: Database.Database, userId: UserId): void {
  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
}

export function recordLogin(db: Database.Database, userId: UserId): void {
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(userId);
}

/** The single place the admin office is determined. */
export function adminUserId(db: Database.Database): UserId | null {
  const row = db.prepare("SELECT user_id FROM site_admin WHERE id = 1").get() as
    | { user_id: number }
    | undefined;
  return row ? (row.user_id as UserId) : null;
}

/**
 * Who a reader is told to ask, which the long process descriptions need and
 * nothing else does yet.
 *
 * READ AT RENDER TIME SO THE VALUE NEVER REACHES GIT. The NNFC procedure in
 * `docs/chip_prep/step-descriptions.md` tells a designer to ask the site admin
 * for the shared facility account, by name and by address, and that document is
 * committed to a public repository. It writes `{{adminName}}` and
 * `{{adminEmail}}` instead, step-description-markup.ts parses each into a span of
 * its own, and this is where the two words come from. No new column and no new
 * table: `users` already holds both, and the office is one row in `site_admin`.
 *
 * `null` when the office is vacant, which is a real state: `site_admin` ships
 * empty and only ./admin_account fills it. Both columns are NOT NULL with a
 * non-blank CHECK, so a row that exists answers both.
 */
export interface AdminContact {
  readonly displayName: string;
  readonly email: string;
}

export function findAdminContact(db: Database.Database): AdminContact | null {
  const row = db
    .prepare(
      `SELECT u.display_name, u.email
         FROM site_admin a JOIN users u ON u.id = a.user_id
        WHERE a.id = 1`,
    )
    .get() as { display_name: string; email: string } | undefined;
  return row === undefined ? null : { displayName: row.display_name, email: row.email };
}

export function hasSlotOperatorGrant(db: Database.Database, userId: UserId): boolean {
  return db.prepare("SELECT 1 FROM slot_operator_grants WHERE user_id = ?").get(userId) !== undefined;
}

export function grantSlotOperator(db: Database.Database, userId: UserId, grantedBy: UserId): void {
  db.prepare("INSERT INTO slot_operator_grants (user_id, granted_by) VALUES (?, ?)").run(userId, grantedBy);
}

export function revokeSlotOperator(db: Database.Database, userId: UserId): void {
  db.prepare("DELETE FROM slot_operator_grants WHERE user_id = ?").run(userId);
}

function summaryFrom(
  row: AccountRow,
  usedBytes: number,
  owners: readonly EquipmentOwner[],
): AccountSummary {
  return {
    userId: row.id as UserId,
    username: row.username === null ? null : (row.username as Username),
    displayName: row.display_name,
    displayNameEn: row.display_name_en,
    email: row.email,
    status: row.status,
    statusNote: row.status_note,
    isAdmin: row.is_admin === 1,
    isSlotOperator: row.is_slot_operator === 1,
    equipment: equipmentOf(owners, row.id as UserId),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    storageUsedBytes: usedBytes,
    storageQuotaBytes: row.storage_quota_bytes,
  };
}

const SUMMARY_SELECT = `SELECT u.id, u.username, u.display_name, u.display_name_en, u.email, u.status, u.status_note,
              u.created_at, u.last_login_at, u.storage_quota_bytes,
              EXISTS (SELECT 1 FROM site_admin a WHERE a.user_id = u.id)           AS is_admin,
              EXISTS (SELECT 1 FROM slot_operator_grants g WHERE g.user_id = u.id) AS is_slot_operator
         FROM users u`;

export function findAccountSummary(db: Database.Database, userId: UserId): AccountSummary | null {
  const row = db.prepare(`${SUMMARY_SELECT} WHERE u.id = ?`).get(userId) as AccountRow | undefined;
  if (!row) return null;
  return summaryFrom(row, readUsageByOwner(db).get(row.id) ?? 0, listEquipmentOwners(db));
}

/**
 * Taking an AdminCaller is the authorization. There is no overload that takes
 * nothing, and AdminCaller has no constructor outside lib/beta/session.ts, so
 * no version of a page that forgets the check compiles.
 *
 * Pending first, because the queue the admin came to clear is what they want
 * at the top, and retired accounts last, because they are history rather than
 * a list to act on. The admin's own row is included, so they can grant themselves the
 * slot-operator capability like anyone else; the command layer is what refuses
 * a status change aimed at their own account.
 */
export function listAccounts(admin: AdminCaller): readonly AccountSummary[] {
  // The parameter is the authorization and has no other use. void keeps the
  // compiler from reporting it unused without weakening the signature.
  void admin;
  const db = getDb();
  const rows = db
    .prepare(
      `${SUMMARY_SELECT}
        ORDER BY CASE u.status WHEN 'pending' THEN 0 WHEN 'deleted' THEN 2 ELSE 1 END,
                 u.created_at DESC, u.id DESC`,
    )
    .all() as AccountRow[];

  const usage = readUsageByOwner(db);
  const owners = listEquipmentOwners(db);
  return rows.map((row) => summaryFrom(row, usage.get(row.id) ?? 0, owners));
}
