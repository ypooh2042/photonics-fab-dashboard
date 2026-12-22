import { describe, expect, it } from "vitest";
import {
  MAX_STEP_FILE_BYTES,
  hasPdfExtension,
  looksLikePdf,
  readRequestDocument,
} from "./step-files";
import { STEP_TYPES, carriesRequestDocument } from "./step-registry";

/**
 * What the upload boundary accepts, read without an instance.
 *
 * The three rules are here rather than at the route, so they are tested here
 * too. storeStepRequestDocument's own rules, which are that the step exists,
 * belongs to this caller's chip and is a kind that carries a document, are
 * driven against the real surface instead: they are a question about rows.
 * step-file-storage.test.ts takes the one of them that is a question about
 * numbers, which is what a sheet costs its owner's allowance.
 */

function pdf(extra = 0): Buffer {
  return Buffer.concat([Buffer.from("%PDF-1.7\n", "latin1"), Buffer.alloc(extra, 0x20)]);
}

describe("which step types carry a request document", () => {
  it("is dicing and nothing else, because that is the step the facility runs", () => {
    expect(STEP_TYPES.filter(carriesRequestDocument)).toEqual(["dicing"]);
  });
});

describe("what the bytes have to be", () => {
  it("reads a PDF by its own header rather than by its name", () => {
    expect(looksLikePdf(pdf())).toBe(true);
    expect(looksLikePdf(Buffer.from("not a pdf at all", "latin1"))).toBe(false);
    // The marker further in is a file with something else at the front, which
    // is why the check is at offset zero rather than a search.
    expect(looksLikePdf(Buffer.concat([Buffer.from("GIF89a"), pdf()]))).toBe(false);
    expect(looksLikePdf(Buffer.alloc(0))).toBe(false);
  });

  it("takes a .pdf name in any case and refuses every other extension", () => {
    expect(hasPdfExtension("request.pdf")).toBe(true);
    expect(hasPdfExtension("REQUEST.PDF")).toBe(true);
    expect(hasPdfExtension("다이싱 의뢰서.pdf")).toBe(true);
    expect(hasPdfExtension("request.pdf.exe")).toBe(false);
    expect(hasPdfExtension("request")).toBe(false);
    expect(hasPdfExtension("request.svg")).toBe(false);
  });

  it("accepts a real PDF under the cap", () => {
    expect(readRequestDocument("request.pdf", pdf(1024))).toEqual({ kind: "pdf" });
  });

  it("refuses an empty file, naming that rather than the format", () => {
    expect(readRequestDocument("request.pdf", Buffer.alloc(0))).toEqual({
      kind: "refused",
      reason: "empty",
    });
  });

  it("refuses a file past the cap before it looks at the bytes", () => {
    expect(readRequestDocument("request.pdf", pdf(MAX_STEP_FILE_BYTES))).toEqual({
      kind: "refused",
      reason: "too_large",
    });
    expect(readRequestDocument("request.pdf", pdf(MAX_STEP_FILE_BYTES - 9))).toEqual({ kind: "pdf" });
  });

  it("refuses a name that does not end in .pdf however the bytes read", () => {
    expect(readRequestDocument("request.svg", pdf())).toEqual({
      kind: "refused",
      reason: "not_a_pdf",
    });
  });

  it("refuses bytes that are not a PDF however the name reads, which is the attempt that matters", () => {
    expect(readRequestDocument("request.pdf", Buffer.from("<svg onload=alert(1)>"))).toEqual({
      kind: "refused",
      reason: "not_a_pdf",
    });
  });
});
