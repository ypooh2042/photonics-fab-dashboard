import { describe, expect, it } from "vitest";
import {
  ACCOUNT_STATUSES,
  LEGAL_SOURCES,
  SESSION_CAPABILITY,
  decideCommand,
  decideSetOwnPassword,
  targetOf,
  type AccountStatus,
  type StatusCommand,
} from "./account-state";

function at(status: AccountStatus, statusNote: string | null = null) {
  return { status, statusNote };
}

describe("session capability", () => {
  it("lets only an active account act, and a reset_required one only change its password", () => {
    expect(SESSION_CAPABILITY).toEqual({
      pending: "none",
      active: "full",
      suspended: "none",
      reset_required: "password_change_only",
      deleted: "none",
    });
  });
});

describe("approve", () => {
  it("activates a pending account", () => {
    expect(decideCommand(at("pending"), { type: "approve" })).toEqual({
      kind: "apply",
      from: "pending",
      target: { effect: "status", status: "active", statusNote: null },
    });
  });

  it("is a no-op the second time, so a double click writes nothing", () => {
    const first = decideCommand(at("pending"), { type: "approve" });
    expect(first.kind).toBe("apply");

    expect(decideCommand(at("active"), { type: "approve" })).toEqual({ kind: "noop" });
  });

  it("refuses to activate a suspended account, which is what reactivate is for", () => {
    expect(decideCommand(at("suspended"), { type: "approve" })).toEqual({
      kind: "illegal",
      current: "suspended",
      command: "approve",
    });
  });
});

describe("decline", () => {
  it("removes the row of an account that never became a member", () => {
    expect(decideCommand(at("pending"), { type: "decline" })).toEqual({
      kind: "apply",
      from: "pending",
      target: { effect: "remove_row" },
    });
  });

  it("is refused once the account was approved, where delete is the operation that keeps the person", () => {
    for (const status of ["active", "suspended", "reset_required", "deleted"] as const) {
      expect(decideCommand(at(status), { type: "decline" }).kind, status).toBe("illegal");
    }
  });
});

describe("delete", () => {
  const phrase = "김하나를 삭제합니다.";

  it("retires an approved account and carries the phrase the admin typed", () => {
    expect(decideCommand(at("active"), { type: "delete", confirmPhrase: phrase })).toEqual({
      kind: "apply",
      from: "active",
      target: { effect: "retire", status: "deleted", statusNote: null, confirmPhrase: phrase },
    });
  });

  it("retires a suspended or reset_required account too, since both were once approved", () => {
    for (const status of ["suspended", "reset_required"] as const) {
      expect(decideCommand(at(status), { type: "delete", confirmPhrase: phrase }).kind, status).toBe("apply");
    }
  });

  it("is refused before approval, where decline is the operation", () => {
    expect(decideCommand(at("pending"), { type: "delete", confirmPhrase: phrase })).toEqual({
      kind: "illegal",
      current: "pending",
      command: "delete",
    });
  });

  it("is refused a second time rather than called a no-op, because retirement is terminal", () => {
    expect(decideCommand(at("deleted"), { type: "delete", confirmPhrase: phrase })).toEqual({
      kind: "illegal",
      current: "deleted",
      command: "delete",
    });
  });
});

describe("suspend and reactivate", () => {
  it("records the reason, treats the same reason as a no-op, and applies a corrected one", () => {
    expect(decideCommand(at("active"), { type: "suspend", note: "left the lab" })).toEqual({
      kind: "apply",
      from: "active",
      target: { effect: "status", status: "suspended", statusNote: "left the lab" },
    });
    expect(decideCommand(at("suspended", "left the lab"), { type: "suspend", note: "left the lab" })).toEqual({
      kind: "noop",
    });
    expect(decideCommand(at("suspended", "old reason"), { type: "suspend", note: "new reason" })).toEqual({
      kind: "apply",
      from: "suspended",
      target: { effect: "status", status: "suspended", statusNote: "new reason" },
    });
  });

  it("suspends an active account and clears the note when none is given", () => {
    expect(decideCommand(at("active"), { type: "suspend" })).toEqual({
      kind: "apply",
      from: "active",
      target: { effect: "status", status: "suspended", statusNote: null },
    });
  });

  it("reactivates a suspended account and clears the suspension reason", () => {
    expect(decideCommand(at("suspended", "left the lab"), { type: "reactivate" })).toEqual({
      kind: "apply",
      from: "suspended",
      target: { effect: "status", status: "active", statusNote: null },
    });
  });

  it("refuses to reactivate an account that was never suspended", () => {
    expect(decideCommand(at("pending"), { type: "reactivate" })).toEqual({
      kind: "illegal",
      current: "pending",
      command: "reactivate",
    });
  });
});

describe("reset_password", () => {
  it("moves an active account to reset_required and carries the password the admin typed", () => {
    expect(decideCommand(at("active"), { type: "reset_password", temporaryPassword: "temp-secret-1" })).toEqual({
      kind: "apply",
      from: "active",
      target: { effect: "set_password", status: "reset_required", statusNote: null, plaintextPassword: "temp-secret-1" },
    });
  });

  it("applies again from reset_required, because re-issuing converges on the same end state", () => {
    const decision = decideCommand(at("reset_required"), {
      type: "reset_password",
      temporaryPassword: "temp-secret-2",
    });

    expect(decision.kind).toBe("apply");
  });

  it("refuses to reset a pending account, which has no access to lose", () => {
    expect(
      decideCommand(at("pending"), { type: "reset_password", temporaryPassword: "temp-secret-3" }),
    ).toEqual({ kind: "illegal", current: "pending", command: "reset_password" });
  });
});

describe("expectedFrom", () => {
  it("reports a stale list when the row moved under the admin", () => {
    expect(decideCommand(at("suspended"), { type: "approve" }, "pending")).toEqual({
      kind: "stale",
      current: "suspended",
      expected: "pending",
    });
  });

  it("still reports a no-op when the row already holds the target, however stale the list is", () => {
    expect(decideCommand(at("active"), { type: "approve" }, "pending")).toEqual({ kind: "noop" });
  });
});

describe("the account holder's own password change", () => {
  it("takes a reset_required account back to active", () => {
    expect(decideSetOwnPassword("reset_required")).toEqual({
      kind: "apply",
      from: "reset_required",
      target: { effect: "status", status: "active", statusNote: null },
    });
  });

  it("keeps an active account active", () => {
    expect(decideSetOwnPassword("active")).toEqual({
      kind: "apply",
      from: "active",
      target: { effect: "status", status: "active", statusNote: null },
    });
  });

  it("refuses an account that may not hold a session at all", () => {
    for (const status of ["pending", "suspended", "deleted"] as const) {
      expect(decideSetOwnPassword(status).kind).toBe("illegal");
    }
  });
});

describe("the whole command grid", () => {
  const commands: StatusCommand[] = [
    { type: "approve" },
    { type: "decline" },
    { type: "suspend" },
    { type: "reactivate" },
    { type: "reset_password", temporaryPassword: "temp-secret-4" },
    { type: "delete", confirmPhrase: "Delete Designer One." },
  ];

  it("leaves no command legal from a retired row, so retirement is terminal", () => {
    for (const command of commands) {
      expect(LEGAL_SOURCES[command.type], command.type).not.toContain("deleted");
      expect(decideCommand(at("deleted"), command).kind, command.type).toBe("illegal");
    }
  });

  it("decides every status and command pair without throwing, and only ever applies a legal edge", () => {
    for (const status of ACCOUNT_STATUSES) {
      for (const command of commands) {
        const decision = decideCommand(at(status), command);

        expect(["noop", "apply", "illegal"]).toContain(decision.kind);
        if (decision.kind === "apply") {
          expect(LEGAL_SOURCES[command.type]).toContain(status);
          expect(decision.target).toEqual(targetOf(command));
        }
      }
    }
  });

  it("never applies a command twice in a row with a changed outcome", () => {
    for (const status of ACCOUNT_STATUSES) {
      for (const command of commands) {
        const first = decideCommand(at(status), command);
        if (first.kind !== "apply" || first.target.effect === "remove_row") continue;

        const second = decideCommand(at(first.target.status, first.target.statusNote), command);
        const converged =
          second.kind === "noop" ||
          second.kind === "illegal" ||
          (second.kind === "apply" && second.target.effect !== "remove_row" && second.target.status === first.target.status);
        expect(converged).toBe(true);
      }
    }
  });
});
