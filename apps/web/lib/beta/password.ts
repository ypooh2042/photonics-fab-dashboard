import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

/**
 * The password policy, in one place. ./admin_account calls into this module
 * through tsx rather than reimplementing the rule in bash, so the shell and the
 * web cannot drift. That is why this file imports nothing but bcryptjs and node
 * builtins: it has to load outside the Next module graph.
 */

/** Matches scripts/hash-password.ts and the existing password_change script, so a hash made by either path verifies in the other. */
export const BCRYPT_COST = 12;

/**
 * Deliberately stricter than the existing root password_change script's 8. That
 * password is one shared site credential the operator rotates; this one is per
 * person, is read out loud during an admin reset, and is never rotated on a
 * schedule.
 */
export const PASSWORD_MIN_CHARS = 10;

/** bcrypt ignores everything past byte 72, so a longer password would appear to be set and then not be checked. */
export const PASSWORD_MAX_BYTES = 72;

export type PasswordProblem = "too_short" | "too_long";

export function checkPassword(password: string): PasswordProblem | null {
  if (password.length < PASSWORD_MIN_CHARS) return "too_short";
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) return "too_long";
  return null;
}

export function describePasswordPolicy(): string {
  return `${PASSWORD_MIN_CHARS}-${PASSWORD_MAX_BYTES}`;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

let dummy: string | null = null;

/**
 * A hash of a value nobody knows, at the same cost as a real one. Login
 * verifies against this when the username does not exist, so the response time
 * of a login attempt does not reveal whether an account exists. Computed once
 * at first use rather than committed as a constant, since a public repo should
 * carry no password hash at all.
 */
export function dummyPasswordHash(): string {
  if (dummy === null) dummy = hashPassword(randomBytes(24).toString("base64url"));
  return dummy;
}
