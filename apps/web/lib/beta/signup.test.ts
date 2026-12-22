import { describe, expect, it } from "vitest";
import { signupSchema } from "./accounts";

const FILLED = {
  displayName: "김하나",
  username: "designer_one",
  email: "designer_one@lab.example",
  password: "VerifyPass_123",
  passwordConfirm: "VerifyPass_123",
};

function parse(overrides: Record<string, unknown> = {}) {
  return signupSchema.parse({ ...FILLED, ...overrides });
}

describe("the English name on the signup form", () => {
  it("is null when the field is absent, which is what every other caller sends", () => {
    expect(parse().displayNameEn).toBeNull();
  });

  it("is null when the box was left blank, so a blank and an absent field agree", () => {
    expect(parse({ displayNameEn: "" }).displayNameEn).toBeNull();
    expect(parse({ displayNameEn: "   " }).displayNameEn).toBeNull();
  });

  it("keeps a name that was typed, trimmed", () => {
    expect(parse({ displayNameEn: "  Kim Hana  " }).displayNameEn).toBe("Kim Hana");
  });

  it("is refused past 64 characters, like the name it sits beside", () => {
    expect(signupSchema.safeParse({ ...FILLED, displayNameEn: "a".repeat(65) }).success).toBe(false);
    expect(signupSchema.safeParse({ ...FILLED, displayNameEn: "a".repeat(64) }).success).toBe(true);
  });
});
