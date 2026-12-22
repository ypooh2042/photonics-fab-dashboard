/**
 * What the admin list offers on one account row. Pure data, so the client
 * component that renders the row reads the same table this file's test checks
 * against LEGAL_SOURCES.
 */

import type { AccountStatus, StatusCommand } from "./account-state";
import type { LabelledWeight } from "./action-weight";
import type { DictKey } from "@/lib/i18n";

export type StatusCommandType = StatusCommand["type"];

/** What the admin types before a command sends. */
export type RowPrompt =
  /** A free line: the reason that person will read, or a temporary password. */
  | { readonly kind: "text"; readonly placeholder: DictKey; readonly secret: boolean }
  /**
   * The exact phrase naming the person. The server recomputes it from the
   * stored display name and compares there, so this is a confirmation the admin
   * reads rather than the check itself.
   */
  | { readonly kind: "phrase" };

/** How one status command is presented. The command's own payload is the caller's job. */
export interface AdminRowAction {
  readonly label: DictKey;
  /** null sends on click. */
  readonly prompt: RowPrompt | null;
  /**
   * This table already sorted a destructive command to the end of the row, so
   * it knew about tone before the surface had a scale. What it was missing was
   * prominence, and conflating the two into one field is why `suspend` and
   * `delete` could only differ by being a different colour of the same weight.
   */
  readonly weight: LabelledWeight;
}

export const ROW_ACTION: Readonly<Record<StatusCommandType, AdminRowAction>> = {
  approve: { label: "betaAdminApprove", prompt: null, weight: { form: "labelled", prominence: "primary", tone: "neutral" } },
  /**
   * No confirmation, deliberately. A pending row never became a member, so
   * declining it destroys no history: there is nothing for a second question to
   * protect.
   *
   * QUIET, AND IT WAS `secondary` UNTIL D148. 반려 and 삭제 were the identical
   * red-outlined pill on the same page at wildly different severity, which
   * `design-review.md` names as the sibling of its own tier-1 question: not
   * "does the destructive action look different from the benign one beside it"
   * but "do two destructive actions of very different weight look identical".
   * They did. The axis that separates them is the one this table already has,
   * because the amount of red is a function of the prominence: quiet spends the
   * hue as ink and secondary spends it as a border. So declining a signup that
   * destroys no history reads as red words, and retiring an account that is
   * terminal and asks for a typed phrase reads as a red-ringed pill. The two
   * fields right above this line already knew the difference. One takes a
   * `phrase` prompt and the other takes none, and the screen did not.
   */
  decline: { label: "betaAdminDecline", prompt: null, weight: { form: "labelled", prominence: "quiet", tone: "danger" } },
  suspend: {
    label: "betaAdminSuspend",
    prompt: { kind: "text", placeholder: "betaAdminReasonPlaceholder", secret: false },
    weight: { form: "labelled", prominence: "quiet", tone: "neutral" },
  },
  reactivate: { label: "betaAdminReactivate", prompt: null, weight: { form: "labelled", prominence: "quiet", tone: "neutral" } },
  reset_password: {
    label: "betaAdminResetPassword",
    prompt: { kind: "text", placeholder: "betaAdminTempPasswordPlaceholder", secret: true },
    weight: { form: "labelled", prominence: "quiet", tone: "neutral" },
  },
  delete: { label: "betaAdminDelete", prompt: { kind: "phrase" }, weight: { form: "labelled", prominence: "secondary", tone: "danger" } },
};

export interface OfferedActions {
  readonly commands: readonly StatusCommandType[];
  /**
   * The designations, which are not lifecycle states: the slot-operator grant
   * and the 담당자 of each machine. One flag for both, because the question it
   * answers is whether this row is a live account the admin can hand anything
   * to, and that answer is the same for the capability and the contact. What
   * each one confers is the command layer's business and they differ there.
   *
   * It was `capabilityToggle` while the capability was the only designation,
   * and the name was the thing that would mislead the next reader into
   * narrowing one of the two and taking the other with it. The command layer
   * reads this same flag to decide which statuses may be named at all, so the
   * screen and the route offer exactly the same set.
   */
  readonly designationToggle: boolean;
}

/**
 * A strict subset of LEGAL_SOURCES: the server accepts everything offered here
 * and refuses nothing else, which admin-row-actions.test.ts pins.
 *
 * `suspend` is legal from `pending` but is not offered, because the only
 * decision to make before approval is approve or decline.
 *
 * A retired row offers nothing. It is the person's history with no account
 * attached, so there is no command left to run against it.
 */
export const OFFERED_ACTIONS: Readonly<Record<AccountStatus, OfferedActions>> = {
  pending: { commands: ["approve", "decline"], designationToggle: false },
  active: { commands: ["suspend", "reset_password", "delete"], designationToggle: true },
  suspended: { commands: ["reactivate", "delete"], designationToggle: true },
  reset_required: { commands: ["suspend", "reset_password", "delete"], designationToggle: true },
  deleted: { commands: [], designationToggle: false },
};
