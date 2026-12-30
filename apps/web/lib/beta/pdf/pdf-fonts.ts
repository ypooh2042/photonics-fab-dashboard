import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import type { Faces, Weight } from "./page-ops";
import type { Measure } from "./text-fit";

/**
 * The two faces a document is printed in, off the disk and never off the
 * network. They are the static cuts of the screen's own Pretendard, under the
 * licence beside them in app/fonts/Pretendard-OFL.txt; only the characters a
 * document uses go into its file.
 *
 * A CHARACTER THE FACE DOES NOT HAVE IS SPELLED OUT AS ITS CODE POINT. Pretendard
 * has every Hangul syllable and no hanja, and a PDF draws a missing one as an
 * empty box, which on a machine-side printout reads as a name that was never
 * typed. `[U+6F22]` is ugly and can be looked up. How a hanja is read is not
 * something this can answer: one has several readings and the choice is the
 * person's own.
 */

const FILES: Readonly<Record<Weight, string>> = {
  regular: "Pretendard-Regular.ttf",
  semibold: "Pretendard-SemiBold.ttf",
};

/** `apps/web` under the service, and the repository root under the test runner. */
function fontFile(name: string): string {
  const root = /*turbopackIgnore: true*/ process.cwd();
  const candidates = [path.join(root, "app", "fonts", name), path.join(root, "apps", "web", "app", "fonts", name)];
  const found = candidates.find((file) => existsSync(file));
  if (found === undefined) throw new Error(`PDF font ${name} is not in app/fonts`);
  return found;
}

/** Read once a process. The file is part of the deployed tree and does not change under it. */
const buffers = new Map<Weight, Buffer>();

function fontBuffer(weight: Weight): Buffer {
  const held = buffers.get(weight);
  if (held !== undefined) return held;
  const read = readFileSync(fontFile(FILES[weight]));
  buffers.set(weight, read);
  return read;
}

type Document = InstanceType<typeof PDFDocument>;

/** The one thing asked of the face that pdfkit's own types do not offer. */
interface GlyphSource {
  readonly hasGlyphForCodePoint: (codePoint: number) => boolean;
}

function glyphsOf(document: Document, weight: Weight): GlyphSource {
  document.font(weight);
  const held = (document as unknown as { readonly _font?: { readonly font?: GlyphSource } })._font?.font;
  if (typeof held?.hasGlyphForCodePoint !== "function") {
    throw new Error("pdfkit no longer offers the glyph lookup the PDF font check reads");
  }
  return held;
}

/** What ends a line, however it was typed. */
const LINE_ENDS = /\r\n|[\r\u2028\u2029]/g;
/**
 * Controls that draw nothing and stood between two things. A space takes their
 * place: dropped, they leave `10` and `20` on the page as `1020`.
 */
const CONTROLS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;
/**
 * Characters that draw nothing by themselves and part nothing: joiners,
 * direction marks and variation selectors. Dropped rather than spelled out,
 * because a name pasted from a messenger carries them unseen.
 */
const UNSEEN = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe00-\ufe0f\ufeff]/g;

const spelledOut = (codePoint: number) => `[U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}]`;

/** A document with both faces registered, and those faces as laying it out reads them. */
export function openDocument(title: string): { readonly document: Document; readonly faces: Faces } {
  const document = new PDFDocument({
    size: "A4",
    margin: 0,
    autoFirstPage: false,
    // Given here as well as registered below, because pdfkit otherwise opens
    // its own Helvetica off the disk before the first line of ours runs.
    font: fontBuffer("regular") as unknown as string,
    info: { Title: title },
  });
  document.registerFont("regular", fontBuffer("regular"));
  document.registerFont("semibold", fontBuffer("semibold"));
  const glyphs = [glyphsOf(document, "regular"), glyphsOf(document, "semibold")];
  const known = new Map<string, string>();

  const drawn = (character: string): string => {
    const held = known.get(character);
    if (held !== undefined) return held;
    const codePoint = character.codePointAt(0) ?? 0;
    const text =
      character === "\n" || glyphs.every((face) => face.hasGlyphForCodePoint(codePoint))
        ? character
        : spelledOut(codePoint);
    known.set(character, text);
    return text;
  };

  /** At one size, because a width is proportional to it. */
  const widths = new Map<string, number>();
  const unitWidth = (weight: Weight, text: string): number => {
    const key = `${weight}\n${text}`;
    const held = widths.get(key);
    if (held !== undefined) return held;
    const width = document.font(weight).fontSize(100).widthOfString(text);
    widths.set(key, width);
    return width;
  };

  return {
    document,
    faces: {
      measure:
        (weight: Weight, size: number): Measure =>
        (text) =>
          (unitWidth(weight, text) * size) / 100,
      // NFC, because a file name off a Mac arrives with every syllable taken
      // apart into its letters, and the face has no way to put them together.
      legible: (text) =>
        [...text.normalize("NFC").replace(LINE_ENDS, "\n").replace(CONTROLS, " ").replace(UNSEEN, "")].map(drawn).join(""),
    },
  };
}
