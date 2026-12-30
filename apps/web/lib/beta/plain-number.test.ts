import { describe, expect, it } from "vitest";
import { inThousands, midpoint, plainNumber, span } from "./plain-number";

/** A stored figure in digits, for a person who types it into a machine. */

describe("a figure in digits", () => {
  it.each([
    [0, "0"],
    [-0, "0"],
    [12.5, "12.5"],
    [-0.0005, "-0.0005"],
    [0.0000004, "0.0000004"],
    [-1.5e-9, "-0.0000000015"],
    [5.12345678, "5.12345678"],
    [1e21, "1000000000000000000000"],
    [-1.25e25, "-12500000000000000000000000"],
  ])("writes %d as %s", (value, text) => {
    expect(plainNumber(value)).toBe(text);
  });

  it("never loses the stored value", () => {
    for (const value of [Number.MIN_VALUE, Number.MAX_VALUE, 0.1 + 0.2, 1 / 3, 123456789.123456]) {
      expect(plainNumber(value)).not.toContain("e");
      expect(Number(plainNumber(value))).toBe(value);
    }
  });
});

describe("a figure worked out from stored ones", () => {
  it("is moved three places and not divided", () => {
    expect(inThousands(-11_000.5)).toBe("-11.0005");
    expect(inThousands(-0.0005)).toBe("-0.0000005");
    expect(inThousands(20_000)).toBe("20");
    expect(inThousands(0)).toBe("0");
  });

  it("gives back the millimetres a width was typed in", () => {
    for (const typed of [1.005, 4.35, 12.345678, 8.2, 0.0007]) expect(inThousands(typed * 1000)).toBe(String(typed));
  });

  it("is exact where a binary fraction is not", () => {
    expect(span(0.1, 0.4)).toBe("0.3");
    expect(span(-1500.5, 1500)).toBe("3000.5");
    expect(midpoint(-1500.5, 1500)).toBe("-0.25");
    expect(midpoint(0.1, 0.2)).toBe("0.15");
    expect(midpoint(-1e25, 1e25)).toBe("0");
  });
});
