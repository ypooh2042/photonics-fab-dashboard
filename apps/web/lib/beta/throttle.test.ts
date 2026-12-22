import { describe, expect, it } from "vitest";
import { THROTTLE, throttleVerdict, type AttemptWindow } from "./throttle";

function window(overrides: Partial<AttemptWindow> = {}): AttemptWindow {
  return { usernameFailures: 0, addressFailures: 0, secondsSinceLastUsernameFailure: null, ...overrides };
}

describe("throttleVerdict", () => {
  it("allows a first attempt", () => {
    expect(throttleVerdict(window())).toEqual({ kind: "allow" });
  });

  it("allows attempts right up to the per-username soft limit", () => {
    const verdict = throttleVerdict(
      window({ usernameFailures: THROTTLE.usernameSoftLimit - 1, secondsSinceLastUsernameFailure: 0 }),
    );

    expect(verdict).toEqual({ kind: "allow" });
  });

  it("spaces attempts out past the soft limit rather than locking the account", () => {
    const verdict = throttleVerdict(
      window({ usernameFailures: THROTTLE.usernameSoftLimit, secondsSinceLastUsernameFailure: 5 }),
    );

    expect(verdict).toEqual({ kind: "deny", retryAfterSeconds: THROTTLE.usernameCooldownSeconds - 5 });
  });

  it("lets a throttled username through again once the cooldown has passed, so nobody can lock a colleague out", () => {
    const verdict = throttleVerdict(
      window({
        usernameFailures: THROTTLE.usernameSoftLimit * 100,
        secondsSinceLastUsernameFailure: THROTTLE.usernameCooldownSeconds,
      }),
    );

    expect(verdict).toEqual({ kind: "allow" });
  });

  it("blocks hard once one address has spent the address budget", () => {
    const verdict = throttleVerdict(
      window({ addressFailures: THROTTLE.addressHardLimit, secondsSinceLastUsernameFailure: 10_000 }),
    );

    expect(verdict).toEqual({ kind: "deny", retryAfterSeconds: THROTTLE.addressBlockSeconds });
  });

  it("prefers the address block when both budgets are spent", () => {
    const verdict = throttleVerdict(
      window({
        usernameFailures: THROTTLE.usernameSoftLimit,
        addressFailures: THROTTLE.addressHardLimit,
        secondsSinceLastUsernameFailure: 1,
      }),
    );

    expect(verdict).toEqual({ kind: "deny", retryAfterSeconds: THROTTLE.addressBlockSeconds });
  });
});
