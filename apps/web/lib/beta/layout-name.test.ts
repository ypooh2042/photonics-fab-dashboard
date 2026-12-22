import { describe, expect, it } from "vitest";
import { AccountError } from "./errors";
import {
  MAX_LAYOUT_NAME_LENGTH,
  contentDispositionFor,
  displayLayoutName,
  marksLayoutName,
  parseLayoutName,
  positiveLayoutName,
} from "./layout-name";

/**
 * The name is the one value on this surface a person types and the server then
 * hands back inside an HTTP header, so these cases are about what a name may
 * be and what the header does with it. Both halves are asserted from outside:
 * what gets stored, and the exact header a download carries.
 */

function refusalFor(raw: string, currentName = "chip.gds"): string {
  try {
    parseLayoutName(raw, currentName);
  } catch (error) {
    return error instanceof AccountError ? error.code : "not-an-account-error";
  }
  return "accepted";
}

describe("what a designer may call a layout", () => {
  it("takes the name as typed once it carries a layout extension", () => {
    expect(parseLayoutName("ring resonator v2.gds", "chip.gds")).toBe("ring resonator v2.gds");
    expect(parseLayoutName("  링 공진기.oas  ", "chip.gds")).toBe("링 공진기.oas");
  });

  it("keeps the extension the file already had when the designer types none", () => {
    expect(parseLayoutName("test chip", "pattern.oas")).toBe("test chip.oas");
    expect(parseLayoutName("test chip", "pattern.GDS2")).toBe("test chip.gds2");
  });

  it("lets the designer change the extension to another the analyzer reads", () => {
    expect(parseLayoutName("pattern.oas", "pattern.gds")).toBe("pattern.oas");
  });

  it("refuses a name that is nothing, so the column's CHECK is never what fires", () => {
    expect(refusalFor("")).toBe("invalid_input");
    expect(refusalFor("   ")).toBe("invalid_input");
  });

  it("refuses a name long enough to break a card's heading", () => {
    expect(refusalFor(`${"a".repeat(MAX_LAYOUT_NAME_LENGTH)}.gds`)).toBe("invalid_input");
    expect(parseLayoutName(`${"a".repeat(MAX_LAYOUT_NAME_LENGTH - 4)}.gds`, "chip.gds")).toHaveLength(
      MAX_LAYOUT_NAME_LENGTH,
    );
  });

  it("refuses the characters that would end a Content-Disposition header", () => {
    expect(refusalFor('chip.gds"; filename="owned.sh')).toBe("invalid_input");
    expect(refusalFor("chip.gds\r\nX-Injected: 1")).toBe("invalid_input");
    expect(refusalFor("chip\u0000.gds")).toBe("invalid_input");
  });

  it("refuses every spelling of a path", () => {
    expect(refusalFor("../../etc/passwd.gds")).toBe("invalid_input");
    expect(refusalFor("..\\..\\windows\\system32.gds")).toBe("invalid_input");
    expect(refusalFor("..")).toBe("invalid_input");
    expect(refusalFor(".")).toBe("invalid_input");
  });

  it("refuses what the designer's own machine could not save", () => {
    for (const name of ["a:b.gds", "a*b.gds", "a?b.gds", "a<b.gds", "a>b.gds", "a|b.gds"]) {
      expect(refusalFor(name)).toBe("invalid_input");
    }
  });
});

describe("the name a designer reads", () => {
  it("drops a layout extension in any of the three spellings", () => {
    expect(displayLayoutName("ring resonator.gds")).toBe("ring resonator");
    expect(displayLayoutName("ring resonator.gds2")).toBe("ring resonator");
    expect(displayLayoutName("ring resonator.oas")).toBe("ring resonator");
  });

  it("drops it however it was cased, because the analyzer takes it either way", () => {
    expect(displayLayoutName("ring resonator.GDS")).toBe("ring resonator");
    expect(displayLayoutName("ring resonator.Oas")).toBe("ring resonator");
  });

  it("drops only the extension, so a dot inside the name survives", () => {
    expect(displayLayoutName("ring 1.5um pitch.gds")).toBe("ring 1.5um pitch");
    expect(displayLayoutName("ring 1.5um pitch")).toBe("ring 1.5um pitch");
  });

  it("leaves a name carrying some other dot suffix alone", () => {
    expect(displayLayoutName("ring resonator.txt")).toBe("ring resonator.txt");
    expect(displayLayoutName("ring resonator")).toBe("ring resonator");
  });

  it("round-trips, which is why renaming through the box stores the name unchanged", () => {
    for (const stored of [
      "ring resonator.gds",
      "ring resonator.gds2",
      "ring resonator.oas",
      "ring 1.5um pitch.gds",
      "ring resonator.txt",
      "ring resonator",
    ]) {
      expect(parseLayoutName(displayLayoutName(stored), stored)).toBe(stored);
    }
  });

  it("round-trips an uppercase extension to its lowercase spelling, which is all parseLayoutName ever wrote", () => {
    expect(parseLayoutName(displayLayoutName("ring resonator.GDS"), "ring resonator.GDS")).toBe(
      "ring resonator.gds",
    );
  });
});

describe("the header a download carries", () => {
  it("names an ASCII file once and identically in both forms", () => {
    expect(contentDispositionFor("ring resonator.gds")).toBe(
      `attachment; filename="ring resonator.gds"; filename*=UTF-8''ring%20resonator.gds`,
    );
  });

  it("carries a Korean name in the extended form and a readable fallback in the plain one", () => {
    expect(contentDispositionFor("링 공진기.gds")).toBe(
      `attachment; filename="_ ___.gds"; filename*=UTF-8''%EB%A7%81%20%EA%B3%B5%EC%A7%84%EA%B8%B0.gds`,
    );
  });

  it("escapes the characters RFC 5987 does not allow and encodeURIComponent leaves alone", () => {
    expect(contentDispositionFor("a'b(c)d*e.gds")).toContain(
      `filename*=UTF-8''a%27b%28c%29d%2Ae.gds`,
    );
  });

  it("is safe on a name no parse ever cleared, because it answers for stored paths too", () => {
    const header = contentDispositionFor('evil"\r\nX-Injected: 1.gds');

    expect(header).not.toContain("\r");
    expect(header).not.toContain("\n");
    // The quoted token has to end where the header says it ends, so the only
    // two quotes in it are the pair this regex anchors on.
    expect(header).toMatch(/^attachment; filename="[^"]*"; filename\*=UTF-8''[^"]*$/);
  });
});

describe("what the tone conversion calls its output", () => {
  it("keeps the base and the extension and puts the suffix between them", () => {
    expect(positiveLayoutName("ring.gds")).toBe("ring_positive.gds");
    expect(positiveLayoutName("링 공진기.oas")).toBe("링 공진기_positive.oas");
  });

  it("keeps a dot that is not a layout extension, because displayLayoutName does", () => {
    expect(positiveLayoutName("ring 1.5um pitch.gds")).toBe("ring 1.5um pitch_positive.gds");
  });

  it("leaves a name with no layout extension without one, like the stored name it came off", () => {
    expect(positiveLayoutName("ring")).toBe("ring_positive");
  });

  /**
   * THE REFUSAL IS WHAT THIS AVOIDS. The output's name goes through
   * `parseLayoutName` on the way to any rename and is bounded by the same
   * length, so a conversion of a layout already at the ceiling would otherwise
   * produce a name the surface refuses, and the designer would meet a refusal
   * about a name they never typed.
   */
  it("truncates the base rather than overrunning the length a name may be", () => {
    const longest = `${"r".repeat(MAX_LAYOUT_NAME_LENGTH - 4)}.gds`;

    const converted = positiveLayoutName(longest);

    expect(converted.length).toBe(MAX_LAYOUT_NAME_LENGTH);
    expect(converted.endsWith("_positive.gds")).toBe(true);
    expect(() => parseLayoutName(converted, longest)).not.toThrow();
  });

  /**
   * NOT IDEMPOTENT, ON PURPOSE. A second pass draws a moat around the first
   * moat, which is a different file, so collapsing the suffix would name two
   * different GDSs the same.
   */
  it("suffixes again on a layout that already carries one", () => {
    expect(positiveLayoutName("ring_positive.gds")).toBe("ring_positive_positive.gds");
  });
});

describe("what 정렬 마크 추가 calls its output", () => {
  it("puts _marks before the extension, the way the conversion puts _positive", () => {
    expect(marksLayoutName("foo.gds")).toBe("foo_marks.gds");
    expect(marksLayoutName("링 공진기.oas")).toBe("링 공진기_marks.oas");
  });

  it("truncates the base rather than overrunning the length a name may be", () => {
    const longest = `${"r".repeat(MAX_LAYOUT_NAME_LENGTH - 4)}.gds`;

    const marked = marksLayoutName(longest);

    expect(marked.length).toBe(MAX_LAYOUT_NAME_LENGTH);
    expect(marked.endsWith("_marks.gds")).toBe(true);
  });
});
