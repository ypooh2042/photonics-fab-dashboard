import { describe, expect, it } from "vitest";
import { pdfFileName } from "./respond";

/** The name a document is saved under, which is typed text and has to be a file name everywhere. */

describe("the name of the file", () => {
  it("joins what the document is and takes out what a file system refuses", () => {
    expect(pdfFileName(["시험 칩 1/2", "공정 플로우"])).toBe("시험 칩 1 2_공정 플로우.pdf");
    expect(pdfFileName(["a\r\nb:c\u2028d\u0085e"])).toBe("a b c d e.pdf");
  });

  it("holds nothing that turns the direction of the line, which can hide what a file is", () => {
    expect(pdfFileName(["chip\u202efdp\u2066.\u200f\u061cx"])).toBe("chipfdp.x.pdf");
  });
});
