import { describe, expect, it } from "vitest";
import { displayNameFor } from "./person-name";

describe("the name a reader sees", () => {
  it("is the primary name in Korean, whether or not an English name exists", () => {
    expect(displayNameFor({ displayName: "김하나", displayNameEn: "Kim Hana" }, "ko")).toBe("김하나");
    expect(displayNameFor({ displayName: "김하나", displayNameEn: null }, "ko")).toBe("김하나");
  });

  it("is the English name in English", () => {
    expect(displayNameFor({ displayName: "김하나", displayNameEn: "Kim Hana" }, "en")).toBe("Kim Hana");
  });

  it("falls back to the primary name in English when there is no English one", () => {
    expect(displayNameFor({ displayName: "김하나", displayNameEn: null }, "en")).toBe("김하나");
  });
});
