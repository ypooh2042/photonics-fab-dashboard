import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE, signSession } from "@/lib/auth";
import { proxy } from "@/proxy";

const ORIGIN = "http://fab.test";

function visit(path: string, token?: string) {
  return proxy(
    new NextRequest(new URL(path, ORIGIN), {
      headers: token === undefined ? {} : { cookie: `${SESSION_COOKIE}=${token}` },
    }),
  );
}

beforeAll(() => {
  vi.stubEnv("SESSION_SECRET", "a-secret-for-this-test-only");
});

describe("the shared site password", () => {
  it("sends a page visitor without it to /login, and brings them back after", async () => {
    const response = await visit("/chips/4");
    const target = new URL(response.headers.get("location") ?? "", ORIGIN);
    expect(target.pathname).toBe("/login");
    expect(target.searchParams.get("next")).toBe("/chips/4");
  });

  it("answers an API call without it with 401 rather than a page", async () => {
    expect((await visit("/api/beta/flows")).status).toBe(401);
  });

  it("refuses a cookie this site did not sign", async () => {
    expect((await visit("/api/beta/flows", "not-a-token")).status).toBe(401);
  });

  it("lets the member password through to the admin pages, which the account answers for", async () => {
    const token = await signSession("viewer");
    for (const path of ["/", "/admin/accounts", "/admin/catalog?tab=unit", "/api/beta/admin/catalog"]) {
      const response = await visit(path, token);
      expect(response.headers.get("location"), path).toBeNull();
      expect(response.headers.get("x-middleware-next"), path).toBe("1");
    }
  });
});
