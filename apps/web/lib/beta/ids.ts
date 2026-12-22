import { z } from "zod";

// Declared, never exported as values, so no file can assemble a branded value
// by hand. The parsers below are the only honest producers.
declare const userIdBrand: unique symbol;
declare const usernameBrand: unique symbol;
declare const sessionTokenBrand: unique symbol;

export type UserId = number & { readonly [userIdBrand]: true };

/**
 * The only login key in the system. Lowercase, matching the GLOB that
 * users.username carries as a CHECK constraint. A Username is therefore always
 * safe as a path segment, a filename prefix and a URL segment, and
 * nothing downstream sanitizes it a second time.
 */
export type Username = string & { readonly [usernameBrand]: true };

/**
 * 32 random bytes, base64url. Never logged, never put in an audit payload,
 * never returned in a response body. Only ever set as a cookie.
 */
export type SessionToken = string & { readonly [sessionTokenBrand]: true };

export const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,31}$/;

export function parseUsername(raw: string): Username | null {
  const lowered = raw.trim().toLowerCase();
  return USERNAME_PATTERN.test(lowered) ? (lowered as Username) : null;
}

export function parseUserId(raw: unknown): UserId | null {
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) return null;
  return value as UserId;
}

export const usernameSchema: z.ZodType<Username> = z
  .string()
  .transform((raw) => parseUsername(raw))
  .refine((parsed): parsed is Username => parsed !== null, {
    error: "username must be 3 to 32 characters, lowercase letter first, then letters, digits or _",
  });

/**
 * One account id off the wire, wherever it arrives from. Exported so no route
 * file and no command body casts a number to a UserId by hand, which is the
 * only way a branded id could be forged by code that is not deliberately lying.
 */
export const userIdSchema: z.ZodType<UserId> = z
  .unknown()
  .transform((raw) => parseUserId(raw))
  .refine((parsed): parsed is UserId => parsed !== null, { error: "id must be a positive integer" });

/** The `[id]` route segment, which is the same id in the one place it is a path. */
export const userIdParamSchema: z.ZodType<{ id: UserId }> = z.object({ id: userIdSchema });
