import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

/**
 * The shared site password, asked of every address but the login page itself.
 *
 * IT DOES NOT DECIDE WHO IS AN ADMINISTRATOR. It once asked for a second,
 * administrator password on anything under /admin, which belonged to pages this
 * site no longer has. The admin pages are the account's to refuse:
 * `requireAdmin` and `asAdminCaller` in lib/beta/session.ts read the office off
 * the signed-in account.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token && (await verifySession(token))) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!login|api/auth|_next/static|_next/image|favicon.ico).*)",
  ],
};
