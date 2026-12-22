import { describe, expect, it } from "vitest";
import { localPath } from "./local-path";

describe("the address a login goes back to", () => {
  it("keeps an address on this site, with its query and its anchor", () => {
    expect(localPath("/")).toBe("/");
    expect(localPath("/chips/3?step=7")).toBe("/chips/3?step=7");
    expect(localPath("/slots/notices#rules")).toBe("/slots/notices#rules");
  });

  it("keeps an address that ends in an empty query or anchor", () => {
    expect(localPath("/chips/1?step=1#")).toBe("/chips/1?step=1#");
    expect(localPath("/chips?")).toBe("/chips?");
  });

  it("reads the first when the address bar names two", () => {
    expect(localPath(["/chips", "/account"])).toBe("/chips");
    expect(localPath(["//lab.example", "/account"])).toBeNull();
    expect(localPath([])).toBeNull();
  });

  it("refuses every spelling that leaves it", () => {
    for (const away of ["https://example.com", "//example.com", "/\\example.com", "/\t/example.com", "javascript:alert(1)", "chips", "", null, undefined]) {
      expect(localPath(away), String(away)).toBeNull();
    }
  });

  it("refuses an address whose cleaned spelling would lead somewhere else", () => {
    const away = ["/..//lab.example/x", "/.//lab.example/x", "/chips/..//lab.example", "/..\\/lab.example", "/%2e%2e//lab.example", "/..////lab.example", "/..//here.invalid/x", "/.//"];
    for (const next of away) expect(localPath(next), next).toBeNull();
  });

  it("keeps a dotted address that stays here", () => {
    expect(localPath("/chips/../slots?day=1#top")).toBe("/slots?day=1#top");
    expect(localPath("/chips//3")).toBe("/chips//3");
  });
});
