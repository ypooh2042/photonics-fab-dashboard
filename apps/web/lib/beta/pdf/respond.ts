import { contentDispositionFor } from "../layout-name";
import type { PdfDocument } from "./doc-model";
import { renderPdf } from "./render";

/** Marks a file system keeps for itself, and what ends a line. A name is free text and may hold any of them. */
const NOT_IN_A_FILE_NAME = /[\u0000-\u001f\u007f-\u009f\u2028\u2029/\\:*?"<>|]+/g;
/** Marks that turn the direction of a line, with which a name can be made to read as another kind of file. */
const TURNS_THE_LINE = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
/** Room for a name and still under the 255 bytes a file system takes, where a Hangul syllable is three. */
const LONGEST_NAME = 70;

/**
 * What the file is saved as: what the document is, in one name, with nothing in
 * it a file system refuses. The parts are joined with an underscore because the
 * mark the page uses between two facts is one some systems will not store.
 */
export function pdfFileName(parts: readonly string[]): string {
  const said = parts
    .map((part) => part.normalize("NFC").replace(TURNS_THE_LINE, "").replace(NOT_IN_A_FILE_NAME, " ").replace(/\s+/g, " ").trim())
    .filter((part) => part !== "");
  const [first = "document", ...rest] = said;
  return `${[[...first].slice(0, LONGEST_NAME).join("").trim(), ...rest].join("_")}.pdf`;
}

/** A document as a download only its reader's own browser may hold, and only for this once. */
export async function pdfResponse(document: PdfDocument, fileName: string): Promise<Response> {
  const bytes = await renderPdf(document);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-length": String(bytes.byteLength),
      "content-disposition": contentDispositionFor(fileName),
      "cache-control": "private, no-store",
    },
  });
}
