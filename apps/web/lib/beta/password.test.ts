import { describe, expect, it } from "vitest";
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_CHARS,
  checkPassword,
  dummyPasswordHash,
  hashPassword,
  verifyPassword,
} from "./password";

/**
 * This is the policy ./admin_account enforces too: its node half imports this
 * module rather than restating the rule in bash, so these cases cover both.
 */

describe("checkPassword", () => {
  it("accepts a password at the minimum length", () => {
    expect(checkPassword("a".repeat(PASSWORD_MIN_CHARS))).toBeNull();
  });

  it("rejects one character short", () => {
    expect(checkPassword("a".repeat(PASSWORD_MIN_CHARS - 1))).toBe("too_short");
  });

  it("counts characters, not bytes, at the floor, so a short Korean password is still short", () => {
    expect(checkPassword("가".repeat(PASSWORD_MIN_CHARS - 1))).toBe("too_short");
    expect(checkPassword("가".repeat(PASSWORD_MIN_CHARS))).toBeNull();
  });

  it("accepts a password at bcrypt's truncation point", () => {
    expect(checkPassword("a".repeat(PASSWORD_MAX_BYTES))).toBeNull();
  });

  it("rejects one byte past bcrypt's truncation point, where the tail would be decorative", () => {
    expect(checkPassword("a".repeat(PASSWORD_MAX_BYTES + 1))).toBe("too_long");
    // 24 Korean characters are 72 UTF-8 bytes; 25 are 75 and must be refused.
    expect(checkPassword("가".repeat(24))).toBeNull();
    expect(checkPassword("가".repeat(25))).toBe("too_long");
  });
});

describe("hashing", () => {
  it("verifies a password against its own hash and nothing else", () => {
    const hash = hashPassword("correct-horse-1");

    expect(verifyPassword("correct-horse-1", hash)).toBe(true);
    expect(verifyPassword("correct-horse-2", hash)).toBe(false);
  });

  it("salts, so the same password hashes differently every time", () => {
    expect(hashPassword("correct-horse-1")).not.toBe(hashPassword("correct-horse-1"));
  });

  it("verifies a hash made at the same cost as the existing password_change script", () => {
    expect(hashPassword("correct-horse-1").startsWith("$2a$12$")).toBe(true);
  });

  it("gives a stable dummy hash that no password matches", () => {
    const first = dummyPasswordHash();

    expect(dummyPasswordHash()).toBe(first);
    expect(verifyPassword("", first)).toBe(false);
    expect(verifyPassword("correct-horse-1", first)).toBe(false);
  });
});
