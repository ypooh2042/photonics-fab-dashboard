import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DESIGN_RULE_DOCUMENTS } from "./design-rule-documents";
import {
  findStepAttachment,
  isServableAttachmentName,
  stepAttachmentHref,
} from "./step-attachments";
import { stepDescriptionPath } from "./step-descriptions";

/**
 * The download registry, against the one property that makes a dynamic segment
 * holding a file name safe.
 *
 * /api/beta/step-attachments/[type]/[file] takes a name a caller typed and the
 * one name a document carries today is Korean, so the design rules' answer of a
 * Latin-only literal per row is not available here. The answer instead is the
 * photo registry's: the typed value is never joined to a path, it is matched
 * against that step type's own list and the literal found there is what reaches
 * `path.join`. These are the checks on that, written so a later edit that joined
 * the request value directly would fail here rather than in a pen test.
 *
 * THE FIXTURES BELOW ARE THE DOCUMENTS, because the markdown is gitignored. A
 * run in a fresh clone would otherwise pass every assertion on an empty
 * registry. The other half of the safety argument, that no entry can name a
 * file outside its folder, is a refusal in the parser and is gated in
 * step-descriptions.test.ts.
 */

const FORM = "Mask발주신청서_소속_이름.xls";
const SHEET = "표 1.xlsx";
const MARK = "mark.gds";

const documentOf = (title: string, lines: readonly string[]) =>
  `# ${title}\n\n${lines.join("\n\n")}\n`;

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "fab-step-attachments-"));
  process.env.STEP_DESCRIPTIONS_ROOT = root;
  for (const [name, lines] of [
    ["photolitho", [`[[${FORM}|양식 내려받기]]`, `[[${SHEET}|표]]`, "![[form-1.png|680]]", "[[메모.txt|메모]]"]],
    ["etch", ["![[dry-etch.png]]", `[[${MARK}|다이싱 마크 내려받기]]`]],
  ] as const) {
    const file = stepDescriptionPath(root, name, "ko");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, documentOf(name, lines));
  }
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  delete process.env.STEP_DESCRIPTIONS_ROOT;
});

describe("what the registry can be asked for", () => {
  it("answers with its own literal rather than the string it was handed", () => {
    const found = findStepAttachment("photolitho", FORM);
    expect(found?.file).toBe(FORM);
    expect(found?.stepType).toBe("photolitho");
    expect(found?.contentType).toBe("application/vnd.ms-excel");
  });

  /**
   * The two office rows are two formats, not one with a spelling variant, so a
   * reader who opens 발주신청서 gets BIFF and a reader who opens a sheet gets
   * OOXML. A table that collapsed them would hand the browser the wrong type for
   * whichever row it dropped.
   */
  it("gives each office extension its own type rather than one for both", () => {
    expect(findStepAttachment("photolitho", FORM)?.contentType).toBe(
      "application/vnd.ms-excel",
    );
    expect(findStepAttachment("photolitho", SHEET)?.contentType).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });

  /**
   * A LAYOUT FILE A DESCRIPTION LINKS IS SERVED, AND IT USED TO BE A 404. The
   * owner's dicing write-up links the dicing mark inline, at the paragraph that
   * says where a mark goes.
   *
   * Against the design-rule table rather than against the string, because that
   * is the property and the string is how it currently reads: the mark is
   * handed out from the layout rules too, and a reader told `octet-stream` on
   * one page and something else on the other has one of the two wrong. The two
   * modules do not import each other, so this is the only place the two answers
   * meet.
   */
  it("serves a .gds a document links, under the type the design rules use", () => {
    expect(findStepAttachment("etch", MARK)).toEqual({
      stepType: "etch",
      file: MARK,
      contentType: DESIGN_RULE_DOCUMENTS.mark_gds.contentType,
    });
  });

  /**
   * Each of these is a real request shape, and none is in any list, so each is a
   * `not_found` before a byte is read.
   */
  it("refuses a traversal, an absolute path and a name from another step type", () => {
    const refused = [
      ["photolitho", "../../../../etc/passwd"],
      ["photolitho", "/etc/passwd"],
      ["photolitho", "..%2Fpasswd"],
      ["photolitho", "양식.xlsx"],
      ["etch", FORM],
      ["photolitho", ""],
    ] as const;
    for (const [stepType, file] of refused) {
      expect(findStepAttachment(stepType, file), `${stepType}/${file}`).toBeNull();
    }
  });

  /**
   * AN EMBEDDED PICTURE IS NOT A DOWNLOAD, which is the one way the two
   * registries over one document could have come to overlap. `![[form-1.png]]`
   * is a figure the page draws inline, and asking this route for it is a
   * `not_found` rather than an attachment header on an image.
   */
  it("offers nothing for a file the document embeds rather than links", () => {
    expect(findStepAttachment("photolitho", "form-1.png")).toBeNull();
  });

  /**
   * An extension the table has no type for is refused rather than served as
   * something a browser has to guess at. The owner's document links a `.xls` and
   * the table also carries `.xlsx`; the `.txt` is in the fixture precisely
   * because nothing links one.
   */
  it("serves the types the table names and refuses an extension it does not", () => {
    expect(findStepAttachment("photolitho", "메모.txt")).toBeNull();
  });

  /**
   * A step type whose document nobody placed offers nothing, which is the state
   * a fresh clone is in. Without this the refusals above would all pass on a box
   * holding no documents at all.
   */
  it("offers nothing at all for a step type whose document is not there", () => {
    rmSync(path.dirname(stepDescriptionPath(root, "photolitho", "ko")), { recursive: true, force: true });

    expect(findStepAttachment("photolitho", FORM)).toBeNull();
  });

  it("serves a file only the English document links", () => {
    const file = stepDescriptionPath(root, "photolitho", "en");
    writeFileSync(file, documentOf("Photolithography", ["[[order-form.xlsx|Download the order form]]"]));

    expect(findStepAttachment("photolitho", "order-form.xlsx")?.file).toBe("order-form.xlsx");
    expect(findStepAttachment("photolitho", FORM)?.file).toBe(FORM);
  });
});

describe("the href the page writes", () => {
  it("escapes a name the segment cannot carry raw", () => {
    expect(stepAttachmentHref("photolitho", FORM)).toBe(
      `/api/beta/step-attachments/photolitho/${encodeURIComponent(FORM)}`,
    );
  });

  it("round-trips a name whatever is in it", () => {
    for (const file of [FORM, "order form.xlsx", "표 1.xlsx"]) {
      const segment = stepAttachmentHref("photolitho", file).split("/").at(-1) ?? "";
      expect(decodeURIComponent(segment), file).toBe(file);
    }
  });
});

/**
 * The predicate the check script asks, which is what keeps a link the route
 * cannot serve from drawing on a page and passing a gate that only asked
 * `existsSync`. lib/beta/step-attachments.ts says why the check has to ask it
 * rather than infer it.
 */
describe("whether a name is servable at all", () => {
  it("says yes for every extension with a row, case and name aside", () => {
    // `.pdf` and `.pptx` joined the table when 칩 다이싱 linked the 의뢰서
    // example at the sentence that tells a reader to work from it, so the
    // case below that used to prove a missing row now proves a present one.
    const servable = [FORM, "a.xlsx", "A.XLSX", "표 1.xlsx", "a.pdf.xlsx", "a.xls", "A.XLS", MARK, "A.GDS"];
    for (const file of [...servable, "memo.pdf", "A.PDF", "예시 양식.pptx", "A.PPTX"]) {
      expect(isServableAttachmentName(file), file).toBe(true);
    }
  });

  it("says no for an extension with no row, and for a name with none", () => {
    // `.ppt` sits beside `.pptx` the way `.xlsb` sits beside `.xlsx`: a real
    // office format a row could plausibly have, and does not.
    for (const file of ["deck.ppt", "sheet.xlsb", "form.XLSM", "a.png", "a.pdfx", "pdf", "pptx", "xlsx", "xls", "a.gds2", "gds", ""]) {
      expect(isServableAttachmentName(file), file).toBe(false);
    }
  });

  /**
   * The two answers cannot disagree: whatever this refuses, the route refuses
   * too, which is the property that makes one predicate enough. `메모.txt` is
   * the case that matters, because the fixture document links it, so it IS in
   * the registry and the extension is the only thing refusing it.
   */
  it("agrees with the route it stands in for", () => {
    expect(isServableAttachmentName("메모.txt")).toBe(false);
    expect(findStepAttachment("photolitho", "메모.txt")).toBeNull();
    expect(isServableAttachmentName(FORM)).toBe(true);
    expect(findStepAttachment("photolitho", FORM)?.file).toBe(FORM);
  });
});
