import { describe, expect, it } from "vitest";
import { dictionary } from "@/lib/i18n";
import { FACT_SEPARATOR } from "../fact-run";
import { openDocument } from "./pdf-fonts";

/**
 * The printed faces hold what this site prints. A character a face does not hold
 * comes out of a PDF as an empty box and nothing on the way there complains, so
 * the check is here.
 */

const { faces } = openDocument("fonts");

function range(from: number, to: number): string {
  return Array.from({ length: to - from + 1 }, (_, at) => String.fromCodePoint(from + at)).join("");
}

describe("the characters the printed faces hold", () => {
  it("holds every Hangul syllable", () => {
    const syllables = range(0xac00, 0xd7a3);
    expect(syllables).toHaveLength(11_172);
    expect(faces.legible(syllables)).toBe(syllables);
  });

  it("holds the Latin alphabet, the figures and their marks", () => {
    const latin = range(0x20, 0x7e);
    expect(faces.legible(latin)).toBe(latin);
  });

  it.each([..."µμ°²³ÅÅ×→↑·–—Ω≤≥±…“”‘’"])("holds %s", (character) => {
    expect(faces.legible(character)).toBe(character.normalize("NFC"));
  });

  it("holds the no-break space a figure is kept to its unit with", () => {
    expect(faces.legible(FACT_SEPARATOR)).toBe(FACT_SEPARATOR);
  });

  it("holds every character of the words this site is written in", () => {
    const words = Object.values(dictionary).flatMap((entry) => Object.values(entry));
    const used = [...new Set([...words.join("").normalize("NFC")])].join("");
    expect(faces.legible(used).match(/\[U\+[0-9A-F]+\]/g) ?? []).toEqual([]);
  });
});

describe("a character they do not hold", () => {
  it("is spelled out by its code point, so it can be looked up", () => {
    expect(faces.legible("칩 漢字")).toBe("칩 [U+6F22][U+5B57]");
  });

  it("is put back together first where it only arrived in pieces", () => {
    expect(faces.legible("도파로".normalize("NFD"))).toBe("도파로");
  });

  it("is dropped where it draws nothing anyway", () => {
    expect(faces.legible("A\u200bB\ufe0f")).toBe("AB");
  });

  it("keeps two figures apart where what stood between them draws nothing", () => {
    expect(faces.legible("10\r20\u202830\u202940\r\n50")).toBe("10\n20\n30\n40\n50");
    expect(faces.legible("10\u000120\t30\u000b40\u008550\u007f60")).toBe("10 20 30 40 50 60");
  });

  it("drops the marks that turn the direction of a line", () => {
    expect(faces.legible("A\u202eB\u2066C\u061cD")).toBe("ABCD");
  });
});
