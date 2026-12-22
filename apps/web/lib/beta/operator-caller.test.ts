import { describe, expect, it } from "vitest";
import { AccountError } from "./errors";
import { asOperatorCaller, type ActiveCaller, type OperatorCaller } from "./session";

/**
 * The slot-operator brand. The runtime half is three lines, so the cases below
 * are not the real proof; the compile-time case at the bottom is, and it is
 * enforced by `tsc --noEmit`, which this repo runs over its test files.
 */

function activeCaller(isSlotOperator: boolean, office: "admin" | "none" = "none"): ActiveCaller {
  return {
    userId: 1,
    username: "op_one",
    displayName: "Operator One",
    displayNameEn: null,
    status: "active",
    office,
    isSlotOperator,
  } as unknown as ActiveCaller;
}

describe("asOperatorCaller", () => {
  it("refuses an active account that holds no grant", () => {
    expect(() => asOperatorCaller(activeCaller(false))).toThrow(AccountError);
    expect(() => asOperatorCaller(activeCaller(false))).toThrow("forbidden");
  });

  /**
   * The capability is not the office. 0001 keeps the grant in its own table for
   * this reason, and the admin holds it only if they granted it to themselves.
   */
  it("refuses the site admin when the admin never granted themselves the capability", () => {
    expect(() => asOperatorCaller(activeCaller(false, "admin"))).toThrow("forbidden");
  });

  it("hands back the caller it was given once the grant is there", () => {
    const caller = activeCaller(true);
    expect(asOperatorCaller(caller)).toBe(caller);
  });
});

describe("the brand", () => {
  /**
   * What the brand buys. `openSlot(operator: OperatorCaller, ...)` cannot be
   * reached from a plain ActiveCaller, so a future route that resolves a
   * session and forgets the grant check fails to build rather than opening a
   * slot for a designer. Deleting the @ts-expect-error below is how you watch
   * that protection disappear.
   */
  it("will not let an unchecked ActiveCaller stand in for an operator", () => {
    const takesOperator = (operator: OperatorCaller) => operator.userId;

    // @ts-expect-error an ActiveCaller has not been through the grant check
    expect(() => takesOperator(activeCaller(true))).not.toThrow();
  });
});
