import type { SlotStepType } from "./slot-step-types";

/**
 * The account lifecycle. Pure: no database, no bcrypt, no clock. This is the
 * only file that knows which transitions exist.
 */

/**
 * Stored in users.status under a CHECK constraint listing exactly these five
 * values, so the column and this union cannot drift without a migration.
 *
 * Login lockout is deliberately not a state here. A lockout is derived from
 * login_attempts, so putting it in users.status would give one invariant two
 * owners. Nor is the slot-operator capability: that is a grant row, not a
 * lifecycle state, and the two axes are orthogonal.
 */
export type AccountStatus =
  /** Signed up, awaiting the site admin's decision. Holds no session. */
  | "pending"
  /** Approved. Holds a full session. */
  | "active"
  /** Was usable, access withdrawn. Holds no session. */
  | "suspended"
  /** Admin issued a temporary password. Holds a session restricted to the password-change route. */
  | "reset_required"
  /**
   * Retired. The account is gone and the person is kept: no login id, no
   * password, no session, no grant, no stored bytes, and the id, display name
   * and email that every process record attributes work to. Terminal.
   */
  | "deleted";

export const ACCOUNT_STATUSES: readonly AccountStatus[] = [
  "pending",
  "active",
  "suspended",
  "reset_required",
  "deleted",
];

export type SessionCapability = "none" | "password_change_only" | "full";

/**
 * The single source of truth for "may this status hold a session, and what
 * for". The session reader and the command writer both read it, so a status
 * that stops being allowed to hold a session automatically starts revoking
 * sessions on transition. Derived, not synced.
 */
export const SESSION_CAPABILITY: Readonly<Record<AccountStatus, SessionCapability>> = {
  pending: "none",
  active: "full",
  suspended: "none",
  reset_required: "password_change_only",
  deleted: "none",
};

/** What an admin asks for. Each command names the state it wants, not a delta. */
export type StatusCommand =
  | { readonly type: "approve" }
  /**
   * Hard-deletes a row that never became a member. There is no legacy to keep,
   * the login id goes back into circulation, and nothing is left in any list.
   */
  | { readonly type: "decline" }
  | { readonly type: "suspend"; readonly note?: string }
  | { readonly type: "reactivate" }
  /**
   * The admin types the temporary password and reads it out in the lab. Nothing
   * is mailed and nothing is generated server side, so no one-shot secret ever
   * appears in a response body or a database column.
   */
  | { readonly type: "reset_password"; readonly temporaryPassword: string }
  /**
   * Retires an account that was once approved. The admin types a phrase the
   * server recomputes from the stored display name, because a client-only
   * check is no check at all for anyone who can reach the route.
   */
  | { readonly type: "delete"; readonly confirmPhrase: string };

/**
 * What the admin hands out, as opposed to what they do to an account's
 * lifecycle. Neither moves a status, neither takes an expectedFrom and neither
 * is refused on the admin's own row.
 *
 * THE TWO ARE NOT THE SAME KIND OF THING AND THIS UNION IS NOT SAYING THEY ARE.
 * set_slot_operator confers authority: a holder may open and edit 공정 슬롯.
 * set_equipment_owner confers a name and an address and nothing else, so a
 * holder who has no grant still cannot open a slot. They sit together here
 * because they are both a designation the admin toggles on a live row, which is
 * the only property the command layer uses.
 */
export type DesignationCommand =
  | { readonly type: "set_slot_operator"; readonly granted: boolean }
  | { readonly type: "set_equipment_owner"; readonly stepType: SlotStepType; readonly named: boolean };

export type AccountCommand = StatusCommand | DesignationCommand;

/**
 * Named positively, over a switch rather than over a list of what it is not. The
 * negative form read `type !== "set_slot_operator"`, which silently called the
 * second designation a status command the moment one existed.
 */
export function isDesignationCommand(command: AccountCommand): command is DesignationCommand {
  switch (command.type) {
    case "set_slot_operator":
    case "set_equipment_owner":
      return true;
    default:
      return false;
  }
}

export function isStatusCommand(command: AccountCommand): command is StatusCommand {
  return !isDesignationCommand(command);
}

/**
 * The legal transition graph, as data. Adding a state or a command means
 * editing this one table; nothing else branches on status.
 *
 *   (none)          --signup---------> pending
 *   pending         --approve--------> active
 *   pending         --decline--------> (no row)
 *   active          --suspend--------> suspended
 *   pending         --suspend--------> suspended
 *   reset_required  --suspend--------> suspended
 *   suspended       --suspend--------> suspended
 *   suspended       --reactivate-----> active
 *   active          --reset_password-> reset_required
 *   reset_required  --reset_password-> reset_required
 *   reset_required  --set own password-> active
 *   active          --delete---------> deleted
 *   suspended       --delete---------> deleted
 *   reset_required  --delete---------> deleted
 *
 * Decline and delete are two operations and the line between them is approval.
 * Only a row that never became a member leaves by the first edge, so the
 * roster of past members stays a roster of people the lab worked with.
 *
 * No status appears as a source for every command, and `deleted` appears as a
 * source for none: retirement is terminal, which is why nothing has to check a
 * deleted_at column before acting.
 *
 * A command may name the state the row already holds. That edge exists so the
 * admin can correct the reason they typed, which with no mail channel is the
 * only thing a suspended person will ever be told. The same command with the
 * same reason is a noop, so the edge never costs a duplicate write.
 */
export const LEGAL_SOURCES: Readonly<Record<StatusCommand["type"], readonly AccountStatus[]>> = {
  approve: ["pending"],
  decline: ["pending"],
  suspend: ["active", "pending", "reset_required", "suspended"],
  reactivate: ["suspended"],
  reset_password: ["active", "reset_required"],
  delete: ["active", "suspended", "reset_required"],
};

/**
 * What a command does to the row, independent of where the row is now. A pure
 * status move is the only effect a row can already be satisfying, so it is the
 * only one a repeated click can decide is a noop; the other three always write.
 */
export type AccountTarget =
  | {
      readonly effect: "status";
      readonly status: AccountStatus;
      /** The reason shown to that person on their next login attempt. Belongs to the status it was set with, so every command states it. */
      readonly statusNote: string | null;
    }
  | {
      readonly effect: "set_password";
      readonly status: "reset_required";
      readonly statusNote: null;
      /** Hashed before it reaches the database. */
      readonly plaintextPassword: string;
    }
  | {
      /** Keeps the person and drops the account: credentials, sessions, the capability grant and the stored bytes. */
      readonly effect: "retire";
      readonly status: "deleted";
      readonly statusNote: null;
      readonly confirmPhrase: string;
    }
  | {
      /** Removes the users row itself. No status, because nothing survives to hold one. */
      readonly effect: "remove_row";
    };

export interface AccountStateSnapshot {
  readonly status: AccountStatus;
  readonly statusNote: string | null;
}

export function targetOf(command: StatusCommand): AccountTarget {
  switch (command.type) {
    case "approve":
    case "reactivate":
      return { effect: "status", status: "active", statusNote: null };
    case "suspend":
      return { effect: "status", status: "suspended", statusNote: command.note ?? null };
    case "reset_password":
      return {
        effect: "set_password",
        status: "reset_required",
        statusNote: null,
        plaintextPassword: command.temporaryPassword,
      };
    case "delete":
      return { effect: "retire", status: "deleted", statusNote: null, confirmPhrase: command.confirmPhrase };
    case "decline":
      return { effect: "remove_row" };
  }
}

/**
 * - `noop`: the row already holds the whole target. A double-clicked Approve
 *   lands here. No write, no audit row, and a response identical to the first.
 * - `apply`: write the target. Running the same command twice converges, which
 *   is what makes reset_password safe to repeat.
 * - `stale`: the caller's expectedFrom disagrees with the row and the row is
 *   not already at the target, so the admin was looking at an outdated list.
 * - `illegal`: no legal edge from `current` for this command.
 */
export type CommandDecision =
  | { readonly kind: "noop" }
  | { readonly kind: "apply"; readonly from: AccountStatus; readonly target: AccountTarget }
  | { readonly kind: "stale"; readonly current: AccountStatus; readonly expected: AccountStatus }
  | { readonly kind: "illegal"; readonly current: AccountStatus; readonly command: StatusCommand["type"] };

export function decideCommand(
  current: AccountStateSnapshot,
  command: StatusCommand,
  expectedFrom?: AccountStatus,
): CommandDecision {
  const target = targetOf(command);
  const alreadyThere =
    target.effect === "status" && current.status === target.status && current.statusNote === target.statusNote;
  if (alreadyThere) return { kind: "noop" };

  if (expectedFrom !== undefined && expectedFrom !== current.status) {
    return { kind: "stale", current: current.status, expected: expectedFrom };
  }
  if (!LEGAL_SOURCES[command.type].includes(current.status)) {
    return { kind: "illegal", current: current.status, command: command.type };
  }
  return { kind: "apply", from: current.status, target };
}

/** Narrower than CommandDecision: setting your own password lands on active or is refused, with nothing else to dispatch on. */
export type OwnPasswordDecision =
  | { readonly kind: "apply"; readonly from: AccountStatus; readonly target: Extract<AccountTarget, { effect: "status" }> }
  | { readonly kind: "illegal"; readonly current: AccountStatus; readonly command: StatusCommand["type"] };

/** The account holder's own way out of reset_required, and the ordinary change from active. */
export function decideSetOwnPassword(current: AccountStatus): OwnPasswordDecision {
  if (current !== "active" && current !== "reset_required") {
    return { kind: "illegal", current, command: "reset_password" };
  }
  return { kind: "apply", from: current, target: { effect: "status", status: "active", statusNote: null } };
}
