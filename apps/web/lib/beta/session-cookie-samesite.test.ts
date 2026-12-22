import { describe, expect, it, vi } from "vitest";

/**
 * `sameSite: "strict"` IS WHAT MAKES THE SITE'S gzip SETTING SAFE, and nothing
 * said so until a compression change went in on 2026-12-16.
 *
 * nginx now compresses this site's proxied responses, so the deployed config can
 * no longer be read as "svg only". `gzip_types` never excludes text/html: nginx
 * compresses that type whenever gzip is on, whatever the list says, so turning
 * `gzip_proxied any` on for the pattern documents turned it on for every page.
 * Measured against the live site, `/login` answers `content-encoding: gzip`.
 *
 * That is the BREACH setup, except for one precondition. The attack needs the
 * victim's browser to issue AUTHENTICATED cross-origin requests whose compressed
 * size the attacker can watch. A strict cookie is sent on no cross-site request
 * at all, so what an attacker can measure is the logged-out page, which holds
 * nothing of the victim's. Relax this to "lax" or "none" and the compression
 * becomes a way to read a secret out of a page a byte at a time.
 *
 * So this is not a test about cookies. It is the tripwire on a decision taken
 * somewhere this repo cannot see, in `/etc/nginx`, and the comment in
 * `deploy/nginx/fab-dashboard.conf` is its other half. Whoever loosens this has
 * to deal with the gzip posture in the same change.
 */
describe("the session cookie stays strict, because the gzip posture rests on it", () => {
  it("sets sameSite strict and httpOnly", async () => {
    const set = vi.fn();
    vi.doMock("next/headers", () => ({ cookies: async () => ({ set, delete: vi.fn() }) }));
    const mod = await import("./session");

    await mod.writeSessionCookie("a-token" as Parameters<typeof mod.writeSessionCookie>[0]);

    expect(set).toHaveBeenCalledTimes(1);
    const options = set.mock.calls[0][2];
    expect(options.sameSite).toBe("strict");
    expect(options.httpOnly).toBe(true);
    vi.doUnmock("next/headers");
  });
});
