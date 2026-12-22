import { createHmac } from "node:crypto";
import type Database from "better-sqlite3";

/**
 * Login throttling. The policy is pure; the ledger is a table, so it survives
 * a service restart with no cache, no cron and no second process.
 */

export const THROTTLE = {
  windowMinutes: 15,
  /**
   * Past this many failures for one username, attempts are spaced out rather
   * than blocked. A hard per-username lock would let anyone who knows a
   * colleague's login id deny that person access.
   */
  usernameSoftLimit: 10,
  usernameCooldownSeconds: 30,
  /**
   * Past this many failures from one address, a hard block. This can catch
   * everyone behind one NAT, which is acceptable because the whole site already
   * sits behind a shared password on a tailnet, so the attacker is a lab member
   * rather than the internet.
   */
  addressHardLimit: 30,
  addressBlockSeconds: 900,
} as const;

export type AttemptOutcome = "failure" | "success";

/** What the ledger reports for one login attempt, read before the password is checked. */
export interface AttemptWindow {
  readonly usernameFailures: number;
  readonly addressFailures: number;
  readonly secondsSinceLastUsernameFailure: number | null;
}

export type ThrottleVerdict =
  | { readonly kind: "allow" }
  | { readonly kind: "deny"; readonly retryAfterSeconds: number };

export function throttleVerdict(window: AttemptWindow): ThrottleVerdict {
  if (window.addressFailures >= THROTTLE.addressHardLimit) {
    return { kind: "deny", retryAfterSeconds: THROTTLE.addressBlockSeconds };
  }
  if (window.usernameFailures >= THROTTLE.usernameSoftLimit) {
    const since = window.secondsSinceLastUsernameFailure ?? THROTTLE.usernameCooldownSeconds;
    if (since < THROTTLE.usernameCooldownSeconds) {
      return { kind: "deny", retryAfterSeconds: THROTTLE.usernameCooldownSeconds - since };
    }
  }
  return { kind: "allow" };
}

/**
 * Keyed with SESSION_SECRET rather than stored in the clear, so login_attempts
 * is a rate limiter and not a visitor log. Falls back to the address itself
 * only when the secret is missing, which the app already refuses to start
 * without.
 */
export function hashClientAddress(address: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET env var is not set");
  return createHmac("sha256", secret).update(address).digest("hex");
}

interface WindowRow {
  username_failures: number;
  address_failures: number;
  seconds_since_last_username_failure: number | null;
}

export function readAttemptWindow(
  db: Database.Database,
  usernameLower: string,
  addressHash: string,
): AttemptWindow {
  const since = `-${THROTTLE.windowMinutes} minutes`;
  const row = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM login_attempts
           WHERE username_lower = ? AND outcome = 'failure' AND attempted_at >= datetime('now', ?))
           AS username_failures,
         (SELECT COUNT(*) FROM login_attempts
           WHERE address_hash = ? AND outcome = 'failure' AND attempted_at >= datetime('now', ?))
           AS address_failures,
         (SELECT CAST((julianday('now') - julianday(MAX(attempted_at))) * 86400 AS INTEGER)
            FROM login_attempts WHERE username_lower = ? AND outcome = 'failure')
           AS seconds_since_last_username_failure`,
    )
    .get(usernameLower, since, addressHash, since, usernameLower) as WindowRow;

  return {
    usernameFailures: row.username_failures,
    addressFailures: row.address_failures,
    secondsSinceLastUsernameFailure: row.seconds_since_last_username_failure,
  };
}

/**
 * Clears the ledger for one login id. Called when an account releases that id,
 * so the next person to take it does not inherit a stranger's cooldown.
 */
export function deleteAttemptsForUsername(db: Database.Database, usernameLower: string): void {
  db.prepare("DELETE FROM login_attempts WHERE username_lower = ?").run(usernameLower);
}

/**
 * Appends one row and deletes rows older than a day in the same call, so the
 * table stays bounded with no cron and no second process.
 */
export function recordAttempt(
  db: Database.Database,
  usernameLower: string,
  addressHash: string,
  outcome: AttemptOutcome,
): void {
  db.prepare(
    "INSERT INTO login_attempts (username_lower, address_hash, outcome) VALUES (?, ?, ?)",
  ).run(usernameLower, addressHash, outcome);
  db.prepare("DELETE FROM login_attempts WHERE attempted_at < datetime('now', '-1 day')").run();
}
