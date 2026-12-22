import { getRedirectUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

async function follow(address: string) {
  const response = await unstable_getResponseFromNextConfig({ url: `http://fab.test${address}`, nextConfig });
  const target = getRedirectUrl(response);
  return { status: response.status, to: target === null ? null : target.replace("http://fab.test", "") };
}

describe("an address from when the site lived under /beta", () => {
  it.each([
    ["/beta", "/"],
    ["/beta/chips", "/chips"],
    ["/beta/chips/3?step=7", "/chips/3?step=7"],
    ["/beta/slots/holdings/12", "/slots/holdings/12"],
    ["/beta/login?next=%2Fbeta%2Fpassword", "/signin?next=%2Fbeta%2Fpassword"],
  ])("%s goes to %s", async (from, to) => {
    expect((await follow(from)).to).toBe(to);
  });

  it("is sent on temporarily, so no browser keeps the answer after a rollback", async () => {
    expect((await follow("/beta/chips")).status).toBe(307);
  });

  it("leaves every other address alone, the API's among them", async () => {
    for (const address of ["/", "/chips", "/login", "/api/beta/flows", "/betamax"]) {
      expect((await follow(address)).to, address).toBeNull();
    }
  });
});
