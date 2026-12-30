import { getDb } from "@/lib/db";
import type { AccountStatus } from "./account-state";
import {
  deleteAccountRow,
  readAccountIdentity,
  retireAccountRow,
  revokeSlotOperator,
  type AccountIdentity,
} from "./accounts";
import { recordAudit } from "./audit";
import { clearEquipmentOwnerships } from "./equipment-owners";
import { matchesPersonDeleteConfirmPhrase } from "./confirm-phrase";
import { AccountError } from "./errors";
import type { UserId } from "./ids";
import { deleteSharesOf } from "./flow-shares";
import { deleteLayoutRows } from "./layouts";
import { deleteAllSessions, type AdminCaller } from "./session";
import { deleteStepFileRows, ownedStepFiles, removeStepFileBytes } from "./step-files";
import { countLayoutFileRows, deleteLayoutFileRows, removeLayoutStorageDir } from "./storage";
import { deleteAttemptsForUsername } from "./throttle";

/**
 * The two ways an account leaves, which are two operations and not one. The
 * line between them is approval.
 *
 * A row that was once approved keeps the person: the display name and the email
 * are the key every process record attributes work to, and that history is the
 * lab's legacy. A row that never became a member has no legacy, so it goes
 * entirely and its login id goes back into circulation.
 */

function identityOf(subject: UserId): AccountIdentity {
  const identity = readAccountIdentity(getDb(), subject);
  if (!identity) throw new AccountError("not_found");
  return identity;
}

/**
 * Retires an approved account. Keeps the id, the display name and the email;
 * clears the login id, the password, every session, the capability grant, every
 * machine they were the lab's 담당자 for, the layouts, the stored files, the
 * read-only links to their flows and the login ledger for the id being released.
 *
 * THE DICING REQUEST SHEETS GO TOO, FROM 0047, AND THAT IS A BEHAVIOUR CHANGE.
 * While the table had no owner these bytes were nobody's and the sheet outlived
 * the account, on the argument that the step survives and so should the record
 * of what was asked of the facility. They are now inside this person's 3 GiB, so
 * leaving them would leave the allowance holding bytes the account can never
 * free. The chip and the step still survive; what goes is the attachment.
 *
 * Because the row survives, slot_operator_grants.granted_by stays resolvable,
 * so a capability this person handed out is unaffected.
 */
export function retireAccount(
  admin: AdminCaller,
  subject: UserId,
  from: AccountStatus,
  confirmPhrase: string,
): void {
  const db = getDb();
  const identity = identityOf(subject);
  if (!matchesPersonDeleteConfirmPhrase(identity, confirmPhrase)) {
    throw new AccountError("confirmation_mismatch");
  }

  // Read before the transaction that deletes them, because the paths live on
  // the rows and nowhere else.
  const requestDocuments = ownedStepFiles(db, subject);

  const apply = db.transaction(() => {
    // Before the file rows, because layouts.gds_file_id restricts their delete.
    // Same transaction, so an account is never left half retired with its
    // layouts gone and its login id still answering.
    deleteLayoutRows(db, subject);
    deleteLayoutFileRows(db, subject);
    deleteStepFileRows(db, subject);
    deleteSharesOf(db, subject);
    deleteAllSessions(db, subject);
    revokeSlotOperator(db, subject);
    // Beside the grant, and for a different reason. The grant goes because the
    // account may no longer commit lab equipment; this goes because a retired
    // person is no longer somebody to write to about a machine. What it does
    // not touch is slots.owner_user_id: a slot they were already named on keeps
    // naming them, which is the attribution half and is 0002's whole point.
    clearEquipmentOwnerships(db, subject);
    if (identity.username) deleteAttemptsForUsername(db, identity.username);
    retireAccountRow(db, subject);
    recordAudit(db, { kind: "user", userId: admin.userId }, {
      action: "account.command",
      userId: subject,
      command: "delete",
      from,
      to: "deleted",
      note: null,
    });
  });
  apply.immediate();

  // After the commit, deliberately. Usage is derived from these two tables, so
  // they have to be the truth: a failure here leaves files nobody owns, which a
  // sweep can clear, where the opposite order would leave rows pointing at
  // files that are already gone. The throw reports it rather than hiding it.
  //
  // The sheets go first, and that order is the one thing to keep. Their paths
  // exist only in `requestDocuments` now that the rows are gone, where the
  // layout directory is `layouts/u<id>` and derivable from the id at any later
  // time, so a throw on the directory must not be what strands them.
  for (const file of requestDocuments) removeStepFileBytes(file);
  removeLayoutStorageDir(subject);
}

/**
 * Hard-deletes a pending row. Nothing of the person is kept, because they never
 * became one: no account was ever approved, so no process record can refer to
 * them, and leaving them in the roster of past members would make it a
 * permanent list of people the lab turned away.
 */
export function declineAccount(admin: AdminCaller, subject: UserId): void {
  const db = getDb();
  const { username, displayName, displayNameEn, email } = identityOf(subject);
  // Only legal from pending, and the schema pairs a NULL login id with the
  // retired status, so this cannot be a pending row. Named rather than coerced.
  if (!username) throw new Error(`account ${subject} has no login id and so is not pending; refusing to decline`);

  // A pending account holds no session (SESSION_CAPABILITY.pending is "none")
  // and so can never have uploaded a byte. Asserted rather than assumed: a row
  // here means that invariant broke somewhere, and deleting the account would
  // orphan a file whose owner no longer exists.
  const owned = countLayoutFileRows(db, subject);
  if (owned > 0) {
    throw new Error(
      `account ${subject} is pending but owns ${owned} layout_files row(s); declining it would orphan them`,
    );
  }

  const apply = db.transaction(() => {
    recordAudit(db, { kind: "user", userId: admin.userId }, {
      action: "account.declined",
      userId: subject,
      username,
      displayName,
      displayNameEn,
      email,
    });
    deleteAttemptsForUsername(db, username);
    deleteAccountRow(db, subject);
  });
  apply.immediate();
}
