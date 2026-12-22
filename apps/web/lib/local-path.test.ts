import { describe, expect, it } from "vitest";
import { localPath } from "./local-path";

describe("the address a login goes back to", () => {
  it("keeps an address on this site, with its query and its anchor", () => {
    expect(localPath("/")).toBe("/");
    expect(localPath("/chips/3?step=7")).toBe("/chips/3?step=7");
    expect(localPath("/slots/notices#rules")).toBe("/slots/notices#rules");
  });

  it("refuses every spelling that leaves it", () => {
    for (const away of ["https://example.com", "//example.com", "/\\example.com", "/\t/example.com", "javascript:alert(1)", "chips", "", null, undefined]) {
      expect(localPath(away), String(away)).toBeNull();
    }
  });
});
