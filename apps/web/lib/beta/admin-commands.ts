import { z } from "zod";
import { getDb } from "@/lib/db";
import {
  ACCOUNT_STATUSES,
  decideCommand,
  isDesignationCommand,
  type AccountCommand,
  type AccountStateSnapshot,
  type AccountStatus,
  type AccountTarget,
  type DesignationCommand,
  type StatusCommand,
} from "./account-state";
import { declineAccount, retireAccount } from "./account-removal";
import { OFFERED_ACTIONS } from "./admin-row-actions";
import {
  findAccountSummary,
  grantSlotOperator,
  hasSlotOperatorGrant,
  readAccountState,
  revokeSlotOperator,
  writeAccountState,
  type AccountSummary,
} from "./accounts";
import { recordAudit } from "./audit";
import {
  clearEquipmentOwner,
  equipmentOf,
  listEquipmentOwners,
  nameEquipmentOwner,
  ownersFor,
} from "./equipment-owners";
import { AccountError } from "./errors";
import { type UserId } from "./ids";
import { hashPassword } from "./password";
import { revokeAllSessions, type AdminCaller } from "./session";
import { SLOT_STEP_TYPES, STEP_TYPE_RULES } from "./slot-step-types";

/**
 * The single admin mutation. Approve, decline, suspend, reactivate, reset the
 * password, retire, designate a slot operator and name a machine's 담당자 are
 * commands in one body rather than eight verb endpoints, because they share a
 * subject, an authority and an idempotence rule.
 */

const statusEnum = z.enum(ACCOUNT_STATUSES as unknown as [AccountStatus, ...AccountStatus[]]);

export const accountCommandSchema = z.intersection(
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("approve") }),
    z.object({ type: z.literal("decline") }),
    z.object({ type: z.literal("suspend"), note: z.string().trim().max(500).optional() }),
    z.object({ type: z.literal("reactivate") }),
    /** The admin types this and reads it out in the lab. It is never generated, never mailed and never stored in the clear. */
    z.object({ type: z.literal("reset_password"), temporaryPassword: z.string().min(1).max(512) }),
    /** Required but allowed to be empty, so an empty box answers "that phrase does not match" rather than "bad request". */
    z.object({ type: z.literal("delete"), confirmPhrase: z.string().max(256) }),
    z.object({ type: z.literal("set_slot_operator"), granted: z.boolean() }),
    /** Names somebody as the lab's 담당자 of one machine, or takes it back. Confers no authority; see account-state.ts. */
    z.object({
      type: z.literal("set_equipment_owner"),
      stepType: z.enum(SLOT_STEP_TYPES),
      named: z.boolean(),
    }),
  ]),
  /** What the admin's list said when they clicked. Absent means "apply regardless", which the shell script path uses. */
  z.object({ expectedFrom: statusEnum.optional() }),
);

export type AccountCommandInput = AccountCommand & { readonly expectedFrom?: AccountStatus };

export interface CommandResult {
  /** false when the row already held the whole target. Nothing was written and nothing was audited. */
  readonly changed: boolean;
  /** null when the command removed the row, which only a declined signup can do. */
  readonly account: AccountSummary | null;
}

function refreshed(subject: UserId): AccountSummary {
  const account = findAccountSummary(getDb(), subject);
  if (!account) throw new AccountError("not_found");
  return account;
}

function applySlotOperator(admin: AdminCaller, subject: UserId, granted: boolean): CommandResult {
  const db = getDb();
  if (hasSlotOperatorGrant(db, subject) === granted) return { changed: false, account: refreshed(subject) };

  const apply = db.transaction(() => {
    if (granted) grantSlotOperator(db, subject, admin.userId);
    else revokeSlotOperator(db, subject);
    recordAudit(db, { kind: "user", userId: admin.userId }, {
      action: "slot_operator.grant_changed",
      userId: subject,
      granted,
    });
  });
  apply.immediate();
  return { changed: true, account: refreshed(subject) };
}

/**
 * Names this account for one machine, or takes that back.
 *
 * `특별히 슬롯 권한이 있는 것은 아니므로 권한 변경은 불필요.` Nothing here
 * touches slot_operator_grants, users.status or any session, so an account that
 * holds all three machines and no grant is in exactly the state it was in
 * before the call as far as every check on this surface is concerned.
 *
 * The sole-owner refusal is a sentence over a constraint, not the constraint
 * itself. 0024's partial unique index is what makes a second oxide owner
 * impossible; this reads the registry that mirrors it so the admin is told
 * which row to clear first instead of being handed a 500.
 */
function applyEquipmentOwner(
  admin: AdminCaller,
  subject: UserId,
  current: AccountStateSnapshot,
  command: Extract<DesignationCommand, { type: "set_equipment_owner" }>,
): CommandResult {
  const db = getDb();
  const owners = listEquipmentOwners(db);
  const held = equipmentOf(owners, subject).includes(command.stepType);
  if (held === command.named) return { changed: false, account: refreshed(subject) };

  if (command.named) {
    // Only an account that exists as a member can be named, which is the set
    // the roster already offers the button on.
    //
    // A retired person keeps their name on the slots they were already named
    // on and stops being somebody to write to, so naming one reaches no state
    // that means anything; retireAccount clears these rows for the same
    // reason, and this is the door it leaves shut. A pending one is worse than
    // meaningless: declineAccount hard-deletes the row, the foreign key
    // refuses while this row points at it, and the account becomes
    // undeclinable until somebody clears the table by hand. That is the shape
    // declineAccount already guards against for layout_files, and this is the
    // cheaper end of it, because a row that cannot be written cannot strand
    // anything.
    if (!OFFERED_ACTIONS[current.status].designationToggle) {
      throw new AccountError("illegal_transition", { current: current.status });
    }
    if (STEP_TYPE_RULES[command.stepType].owners === "sole" && ownersFor(owners, command.stepType).length > 0) {
      throw new AccountError("equipment_owner_taken", { stepType: command.stepType });
    }
  }

  const apply = db.transaction(() => {
    if (command.named) nameEquipmentOwner(db, command.stepType, subject, admin.userId);
    else clearEquipmentOwner(db, command.stepType, subject);
    recordAudit(db, { kind: "user", userId: admin.userId }, {
      action: "equipment_owner.changed",
      userId: subject,
      stepType: command.stepType,
      named: command.named,
    });
  });
  apply.immediate();
  return { changed: true, account: refreshed(subject) };
}

function applyDesignation(
  admin: AdminCaller,
  subject: UserId,
  current: AccountStateSnapshot,
  command: DesignationCommand,
): CommandResult {
  switch (command.type) {
    case "set_slot_operator":
      return applySlotOperator(admin, subject, command.granted);
    case "set_equipment_owner":
      return applyEquipmentOwner(admin, subject, current, command);
  }
}

function writeStatus(
  admin: AdminCaller,
  subject: UserId,
  commandType: StatusCommand["type"],
  from: AccountStatus,
  target: Extract<AccountTarget, { effect: "status" | "set_password" }>,
): void {
  const db = getDb();
  // bcrypt at cost 12 takes a quarter of a second, so the hash is computed
  // before the write transaction opens rather than inside it.
  const passwordHash = target.effect === "set_password" ? hashPassword(target.plaintextPassword) : undefined;

  const apply = db.transaction(() => {
    writeAccountState(db, subject, {
      status: target.status,
      statusNote: target.statusNote,
      passwordHash,
    });
    // Every status other than active kills the live sessions, in this same
    // transaction, so the status and the session state cannot disagree at any
    // point a reader could observe. A password reset is included: the person
    // has to come back through the login with the temporary password.
    if (target.status !== "active") revokeAllSessions(db, subject);
    recordAudit(db, { kind: "user", userId: admin.userId }, {
      action: "account.command",
      userId: subject,
      command: commandType,
      from,
      to: target.status,
      note: target.statusNote,
    });
  });
  apply.immediate();
}

export function runAccountCommand(
  admin: AdminCaller,
  subject: UserId,
  command: AccountCommandInput,
): CommandResult {
  const db = getDb();
  const current = readAccountState(db, subject);
  if (!current) throw new AccountError("not_found");

  if (isDesignationCommand(command)) return applyDesignation(admin, subject, current, command);

  // The designations above are deliberately not covered by this guard:
  // the admin hands themselves that capability in the UI like anyone else. A
  // status change aimed at their own account is refused, because suspending or
  // retiring the one office holder would leave the admin surface unreachable
  // until somebody with shell access ran ./admin_account. site_admin.user_id
  // restricts the delete as well, so the database refuses it a second time.
  if (subject === admin.userId) throw new AccountError("admin_self_target");

  const decision = decideCommand(current, command, command.expectedFrom);
  switch (decision.kind) {
    case "noop":
      return { changed: false, account: refreshed(subject) };
    case "stale":
      throw new AccountError("stale_state", { current: decision.current, expected: decision.expected });
    case "illegal":
      throw new AccountError("illegal_transition", { current: decision.current });
    case "apply":
      break;
  }

  switch (decision.target.effect) {
    case "remove_row":
      declineAccount(admin, subject);
      return { changed: true, account: null };
    case "retire":
      retireAccount(admin, subject, decision.from, decision.target.confirmPhrase);
      return { changed: true, account: refreshed(subject) };
    case "status":
    case "set_password":
      writeStatus(admin, subject, command.type, decision.from, decision.target);
      return { changed: true, account: refreshed(subject) };
  }
}
