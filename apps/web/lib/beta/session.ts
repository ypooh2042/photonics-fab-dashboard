import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import { SESSION_CAPABILITY, type AccountStatus } from "./account-state";
import { AccountError } from "./errors";
import type { SessionToken, UserId, Username } from "./ids";
import type { PersonNames } from "./person-name";

/**
 * The only module that touches user_sessions, and the only module that
 * constructs a branded caller.
 *
 * This sits inside the shared site-password gate that proxy.ts already applies
 * to every path except /login and /api/auth. The account layer is the second,
 * authoritative check, and it lives here rather than in the proxy: the proxy
 * runs on every prefetch, and Next's own guidance is that authorization is
 * re-verified where the data is read.
 */

export const USER_COOKIE = "fab_user";

/** Absolute, with no sliding renewal, so an expiry can be reasoned about from created_at alone. */
export const SESSION_TTL_DAYS = 14;

export type Office = "admin" | "none";

/**
 * A resolved identity with no capability of its own. The weakest useful
 * caller: the password-change route is the only thing that accepts a bare
 * Caller, because that is the only action a reset_required account may take.
 */
export interface Caller extends PersonNames {
  readonly userId: UserId;
  readonly username: Username;
  readonly status: AccountStatus;
  readonly office: Office;
  readonly isSlotOperator: boolean;
}

// Declared here and never exported as values, so requireActive, requireAdmin
// and resolveSession are the only honest producers. A function that reads or
// writes owned data declares ActiveCaller in its signature, which turns "I
// forgot the auth check" into a compile error rather than a silent hole.
declare const activeBrand: unique symbol;
declare const adminBrand: unique symbol;
declare const operatorBrand: unique symbol;
declare const noticeEditorBrand: unique symbol;
declare const equipmentEditorBrand: unique symbol;
declare const catalogEditorBrand: unique symbol;

/**
 * A caller whose account status grants full session capability. The status is
 * narrowed to the literal, so a page holding one of these cannot branch on a
 * status it can never see.
 */
export type ActiveCaller = Caller & { readonly status: "active" } & { readonly [activeBrand]: true };

/** An ActiveCaller that also holds the site admin office. Narrower, so an admin-only function cannot be handed a designer. */
export type AdminCaller = ActiveCaller & { readonly [adminBrand]: true };

/**
 * An ActiveCaller holding the slot-operator grant. A separate brand from
 * AdminCaller rather than a narrowing of it, because the capability is not the
 * office: the admin hands the grant out and holds it only if they gave it to
 * themselves. Opening a slot commits lab equipment, so openSlot declares this
 * type and a route that skipped the grant check cannot call it.
 */
export type OperatorCaller = ActiveCaller & { readonly [operatorBrand]: true };

/**
 * 공정 관리자는 유의사항 페이지에서 "내용 수정" 버튼을 눌러서 내용을 수정할 수
 * 있도록 하는게 나을 듯.
 *
 * Any holder may edit any list. Scoping each one to the 담당자 of its machine is
 * the tighter rule and was rejected: 레이아웃 디자인 규약 belongs to no machine
 * and would end up with nobody who could write it.
 */
export type NoticeEditorCaller = ActiveCaller & { readonly [noticeEditorBrand]: true };

/**
 * The read view asks this to decide whether to offer 내용 수정 and the write
 * boundary asks it to decide whether to accept the save, so a page offering a
 * control the route refuses is not a state this surface can reach.
 */
export function canEditNotices(caller: Caller): boolean {
  return caller.isSlotOperator || caller.office === "admin";
}

/**
 * 그냥 공정 운영 권한 있는 사람은 다 상태를 바꿀 수 있도록 하자. 정보 공유에 의의가
 * 있는거라. The machine registry answers to the notices' rule, and is defined by
 * the same predicate so the two cannot drift apart.
 */
export type EquipmentEditorCaller = ActiveCaller & { readonly [equipmentEditorBrand]: true };

export function canEditEquipment(caller: Caller): boolean {
  return canEditNotices(caller);
}

/**
 * 아니 레시피 단위 보관하고 약품 레지스트 공정항목 관리도 운영 권한자가 쓸수있게
 * 해줘. The process items, the recipes and the units answer to the notices' rule
 * too. The site admin was the only one who could write them until then, and the
 * accounts still are the site admin's alone: 계정 관리는 관리자 메뉴에서만.
 */
export type CatalogEditorCaller = ActiveCaller & { readonly [catalogEditorBrand]: true };

export function canEditCatalog(caller: Caller): boolean {
  return canEditNotices(caller);
}

export type SessionOutcome =
  | { readonly kind: "no_cookie" }
  /** Unknown, expired or revoked token. The cookie should be cleared. */
  | { readonly kind: "dead_token" }
  /** The token is live but the account may not hold a session. */
  | { readonly kind: "blocked"; readonly status: AccountStatus; readonly statusNote: string | null }
  | { readonly kind: "password_change_only"; readonly caller: Caller; readonly token: SessionToken }
  | { readonly kind: "active"; readonly caller: ActiveCaller; readonly token: SessionToken };

interface SessionRow {
  user_id: number;
  username: string;
  display_name: string;
  display_name_en: string | null;
  status: AccountStatus;
  status_note: string | null;
  is_admin: number;
  is_slot_operator: number;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function readSessionRow(db: Database.Database, token: string): SessionRow | undefined {
  return db
    .prepare(
      `SELECT u.id              AS user_id,
              u.username        AS username,
              u.display_name    AS display_name,
              u.display_name_en AS display_name_en,
              u.status          AS status,
              u.status_note     AS status_note,
              EXISTS (SELECT 1 FROM site_admin a WHERE a.user_id = u.id)             AS is_admin,
              EXISTS (SELECT 1 FROM slot_operator_grants g WHERE g.user_id = u.id)   AS is_slot_operator
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_sha256 = ?
          AND s.revoked_at IS NULL
          AND s.expires_at > datetime('now')`,
    )
    .get(hashSessionToken(token)) as SessionRow | undefined;
}

function callerFrom(row: SessionRow): Caller {
  return {
    userId: row.user_id as UserId,
    username: row.username as Username,
    displayName: row.display_name,
    displayNameEn: row.display_name_en,
    status: row.status,
    office: row.is_admin === 1 ? "admin" : "none",
    isSlotOperator: row.is_slot_operator === 1,
  };
}

/**
 * Reads the fab_user cookie, hashes it, joins users, the admin office and the
 * slot-operator grant, and consults SESSION_CAPABILITY at read time. Because
 * the status is re-read on every request, withdrawing approval takes effect
 * immediately even when no revocation row was written; revocation rows carry
 * the other fact, that one particular token is dead.
 *
 * React.cache memoizes this per request, so a layout, its page and any nested
 * server component share one database read. There is no cache that outlives a
 * request, deliberately, because that is what makes revocation a lie.
 */
export const resolveSession: () => Promise<SessionOutcome> = cache(async (): Promise<SessionOutcome> => {
  const token = (await cookies()).get(USER_COOKIE)?.value;
  if (!token) return { kind: "no_cookie" };

  const row = readSessionRow(getDb(), token);
  if (!row) return { kind: "dead_token" };

  const caller = callerFrom(row);
  switch (SESSION_CAPABILITY[caller.status]) {
    case "none":
      return { kind: "blocked", status: caller.status, statusNote: row.status_note };
    case "password_change_only":
      return { kind: "password_change_only", caller, token: token as SessionToken };
    case "full":
      return { kind: "active", caller: caller as ActiveCaller, token: token as SessionToken };
  }
});

/** For server components. Redirects rather than throwing, because a page's answer to "who are you" is a navigation. */
export async function requireActive(next: string): Promise<ActiveCaller> {
  const outcome = await resolveSession();
  switch (outcome.kind) {
    case "active":
      return outcome.caller;
    case "password_change_only":
      redirect("/password");
    case "blocked":
      redirect("/pending");
    default:
      redirect(`/signin?next=${encodeURIComponent(next)}`);
  }
}

export async function requireAdmin(next: string): Promise<AdminCaller> {
  const caller = await requireActive(next);
  if (caller.office !== "admin") redirect("/");
  return caller as AdminCaller;
}

/** The page half of asCatalogEditorCaller. A reader who may not edit goes home, which is requireAdmin's answer. */
export async function requireCatalogEditor(next: string): Promise<CatalogEditorCaller> {
  const caller = await requireActive(next);
  if (!canEditCatalog(caller)) redirect("/");
  return caller as CatalogEditorCaller;
}

/** The admin narrowing for route handlers, which answer with a status code rather than a navigation. */
export function asAdminCaller(caller: ActiveCaller): AdminCaller {
  if (caller.office !== "admin") throw new AccountError("forbidden");
  return caller as AdminCaller;
}

/** The slot-operator narrowing for route handlers. */
export function asOperatorCaller(caller: ActiveCaller): OperatorCaller {
  if (!caller.isSlotOperator) throw new AccountError("forbidden");
  return caller as OperatorCaller;
}

export function asNoticeEditorCaller(caller: ActiveCaller): NoticeEditorCaller {
  if (!canEditNotices(caller)) throw new AccountError("forbidden");
  return caller as NoticeEditorCaller;
}

export function asEquipmentEditorCaller(caller: ActiveCaller): EquipmentEditorCaller {
  if (!canEditEquipment(caller)) throw new AccountError("forbidden");
  return caller as EquipmentEditorCaller;
}

export function asCatalogEditorCaller(caller: ActiveCaller): CatalogEditorCaller {
  if (!canEditCatalog(caller)) throw new AccountError("forbidden");
  return caller as CatalogEditorCaller;
}

/**
 * Mints a token and stores only its SHA-256, so a copy of the sqlite file
 * yields no live sessions. The plaintext is returned for the caller to set as
 * a cookie and never persisted.
 */
export function createSession(db: Database.Database, userId: UserId): SessionToken {
  const token = randomBytes(32).toString("base64url");
  db.prepare(
    `INSERT INTO user_sessions (token_sha256, user_id, expires_at)
     VALUES (?, ?, datetime('now', ?))`,
  ).run(hashSessionToken(token), userId, `+${SESSION_TTL_DAYS} days`);
  return token as SessionToken;
}

export function revokeSession(db: Database.Database, token: SessionToken): void {
  db.prepare(
    "UPDATE user_sessions SET revoked_at = datetime('now') WHERE token_sha256 = ? AND revoked_at IS NULL",
  ).run(hashSessionToken(token));
}

/**
 * Revokes every live session for a user. Always called inside the same
 * transaction as the status change that caused it, never on its own, so status
 * and session state cannot disagree at any point a reader could observe.
 */
export function revokeAllSessions(db: Database.Database, userId: UserId, keepToken?: SessionToken): void {
  const keep = keepToken ? hashSessionToken(keepToken) : "";
  db.prepare(
    `UPDATE user_sessions SET revoked_at = datetime('now')
      WHERE user_id = ? AND revoked_at IS NULL AND token_sha256 <> ?`,
  ).run(userId, keep);
}

/**
 * Drops every session row for a user, rather than revoking them. Called only
 * when the account itself is going away, where a revoked row would keep token
 * material around for an account that no longer exists.
 */
export function deleteAllSessions(db: Database.Database, userId: UserId): void {
  db.prepare("DELETE FROM user_sessions WHERE user_id = ?").run(userId);
}

// Set in one place so no route can get httpOnly or sameSite wrong. secure is
// tied to COOKIE_SECURE rather than NODE_ENV for the same reason the old
// session cookie is: the deployment is plain HTTP on a tailnet, and browsers
// silently refuse to store a Secure cookie on an insecure origin.
export async function writeSessionCookie(token: SessionToken): Promise<void> {
  (await cookies()).set(USER_COOKIE, token, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(USER_COOKIE);
}
