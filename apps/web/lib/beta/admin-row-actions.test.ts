import { describe, expect, it } from "vitest";
import { ACCOUNT_STATUSES, LEGAL_SOURCES } from "./account-state";
import { OFFERED_ACTIONS, ROW_ACTION } from "./admin-row-actions";

describe("the admin list's offer against the server's rules", () => {
  it("offers no command the server would refuse from that status", () => {
    for (const status of ACCOUNT_STATUSES) {
      for (const command of OFFERED_ACTIONS[status].commands) {
        expect(LEGAL_SOURCES[command], `${command} from ${status}`).toContain(status);
      }
    }
  });

  it("offers at least one command from every status a command is legal from", () => {
    for (const status of ACCOUNT_STATUSES) {
      const anyLegal = Object.values(LEGAL_SOURCES).some((sources) => sources.includes(status));
      expect(OFFERED_ACTIONS[status].commands.length > 0, status).toBe(anyLegal);
    }
  });

  it("names a label for every command it can offer", () => {
    for (const status of ACCOUNT_STATUSES) {
      for (const command of OFFERED_ACTIONS[status].commands) {
        expect(ROW_ACTION[command].label, command).toBeTruthy();
      }
    }
  });
});

describe("what the admin is offered before a decision", () => {
  it("withholds on a pending row the suspend the server would allow", () => {
    expect(OFFERED_ACTIONS.pending.commands).toEqual(["approve", "decline"]);
    expect(LEGAL_SOURCES.suspend).toContain("pending");
  });

  it("offers decline before approval and delete only after it, because they are not the same operation", () => {
    expect(OFFERED_ACTIONS.pending.commands).not.toContain("delete");
    for (const status of ["active", "suspended", "reset_required"] as const) {
      expect(OFFERED_ACTIONS[status].commands, status).toContain("delete");
      expect(OFFERED_ACTIONS[status].commands, status).not.toContain("decline");
    }
  });

  it("offers nothing but the decision until the account is approved", () => {
    expect(OFFERED_ACTIONS.pending.designationToggle).toBe(false);
    for (const status of ["active", "suspended", "reset_required"] as const) {
      expect(OFFERED_ACTIONS[status].designationToggle, status).toBe(true);
    }
  });

  it("offers a retired row nothing at all, so the roster of past members is read-only", () => {
    expect(OFFERED_ACTIONS.deleted).toEqual({ commands: [], designationToggle: false });
  });
});
