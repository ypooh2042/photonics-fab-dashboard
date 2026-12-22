import { headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { SESSION_CAPABILITY, decideSetOwnPassword } from "./account-state";
import {
  findCredentialsByUsername,
  findPasswordHash,
  recordLogin,
  writeAccountState,
} from "./accounts";
import { recordAudit } from "./audit";
import { AccountError } from "./errors";
import type { SessionToken } from "./ids";
import { checkPassword, dummyPasswordHash, hashPassword, verifyPassword } from "./password";
import { createSession, revokeAllSessions, revokeSession, type Caller } from "./session";
import { hashClientAddress, readAttemptWindow, recordAttempt, throttleVerdict } from "./throttle";

/**
 * Credential flows. The order of operations inside logIn is part of the
 * contract, not an implementation detail, and is commented where it matters.
 */

export const loginSchema = z.object({
  /** Not validated against the username pattern: a login answer must not depend on whether the id could have existed. */
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(512),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(512),
  newPassword: z.string().min(1).max(512),
  newPasswordConfirm: z.string().min(1).max(512),
});

export interface LoginGrant {
  readonly token: SessionToken;
  readonly next: "/account" | "/password";
}

/**
 * The client address, keyed-hashed. Behind nginx these headers come from nginx;
 * served directly they are client-controlled, which is why the address budget
 * is the secondary limiter and the per-username one carries the policy.
 */
export async function currentAddressHash(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for")?.split(",")[0]?.trim();
  return hashClientAddress(headerList.get("x-real-ip") ?? forwarded ?? "unknown");
}

export function logIn(input: z.infer<typeof loginSchema>, addressHash: string): LoginGrant {
  const db = getDb();
  const usernameLower = input.username.toLowerCase();

  // Throttle first, so a flood costs one indexed read rather than a bcrypt
  // compare. A denied attempt is not recorded, or the block would extend
  // itself forever.
  const verdict = throttleVerdict(readAttemptWindow(db, usernameLower, addressHash));
  if (verdict.kind === "deny") {
    throw new AccountError("throttled", { retryAfterSeconds: verdict.retryAfterSeconds }, verdict.retryAfterSeconds);
  }

  // Exactly one bcrypt compare always runs, against a hash of a value nobody
  // knows when the username does not exist, so the response time of an attempt
  // does not reveal whether an account exists. The fallback is resolved before
  // the lookup rather than inside the ?? that uses it: it is memoized on first
  // use, and resolving it in the branch made the first unknown login id after a
  // restart pay for one extra hash and answer measurably slower than a known
  // one. Measured at 495ms against 253ms before this line moved.
  const fallbackHash = dummyPasswordHash();
  const credentials = findCredentialsByUsername(db, usernameLower);
  const matches = verifyPassword(input.password, credentials?.passwordHash ?? fallbackHash);

  if (!credentials || !matches) {
    recordAttempt(db, usernameLower, addressHash, "failure");
    throw new AccountError("invalid_credentials");
  }

  const capability = SESSION_CAPABILITY[credentials.status];
  if (capability === "none") {
    recordAttempt(db, usernameLower, addressHash, "success");
    // The reason reaches the person only after they proved the password, which
    // with no mail channel is the only way they will ever be told.
    throw new AccountError("account_blocked", {
      status: credentials.status,
      ...(credentials.statusNote ? { note: credentials.statusNote } : {}),
    });
  }

  const grant = db.transaction((): SessionToken => {
    recordAttempt(db, usernameLower, addressHash, "success");
    recordLogin(db, credentials.userId);
    recordAudit(db, { kind: "user", userId: credentials.userId }, {
      action: "account.login",
      userId: credentials.userId,
    });
    return createSession(db, credentials.userId);
  });

  return {
    token: grant.immediate(),
    next: capability === "password_change_only" ? "/password" : "/account",
  };
}

export function logOut(token: SessionToken): void {
  revokeSession(getDb(), token);
}

/**
 * The account holder's own way out of reset_required, and the ordinary change
 * from active. currentPassword is required in both cases; from reset_required
 * it is the temporary password the admin read out.
 *
 * Every other session for the account dies, and the one in hand survives, in
 * the same transaction as the hash update.
 */
export function setOwnPassword(
  caller: Caller,
  currentToken: SessionToken,
  input: z.infer<typeof passwordChangeSchema>,
): void {
  if (input.newPassword !== input.newPasswordConfirm) throw new AccountError("password_mismatch");
  const problem = checkPassword(input.newPassword);
  if (problem) throw new AccountError("password_policy", { problem });

  const db = getDb();
  const currentHash = findPasswordHash(db, caller.userId);
  if (!currentHash || !verifyPassword(input.currentPassword, currentHash)) {
    throw new AccountError("invalid_credentials");
  }

  const decision = decideSetOwnPassword(caller.status);
  if (decision.kind !== "apply") throw new AccountError("illegal_transition", { status: caller.status });

  const newHash = hashPassword(input.newPassword);
  const apply = db.transaction(() => {
    writeAccountState(db, caller.userId, {
      status: decision.target.status,
      statusNote: decision.target.statusNote,
      passwordHash: newHash,
    });
    revokeAllSessions(db, caller.userId, currentToken);
    recordAudit(db, { kind: "user", userId: caller.userId }, {
      action: "account.password_set",
      userId: caller.userId,
    });
  });
  apply.immediate();
}
