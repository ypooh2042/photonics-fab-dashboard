import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "fab_session";

/**
 * Which of the two shared passwords opened the site. Both open the same door:
 * what an administrator may do is decided by the account, in
 * lib/beta/session.ts, and nothing reads this role to grant anything.
 */
export type Role = "viewer" | "admin";

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET env var is not set");
  return new TextEncoder().encode(secret);
}

export async function signSession(role: Role): Promise<string> {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey());
}

export async function verifySession(token: string): Promise<{ role: Role } | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (payload.role === "viewer" || payload.role === "admin") {
      return { role: payload.role };
    }
    return null;
  } catch {
    return null;
  }
}
