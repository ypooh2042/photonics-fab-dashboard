import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DESIGN_RULE_DOCUMENTS,
  DESIGN_RULE_DOCUMENT_KEYS,
  designRuleDocumentHref,
} from "./design-rule-documents";
import { contentDispositionFor } from "./layout-name";
import { NOTICE_ATTACHMENTS } from "./notice-lists";
import { translate, type Lang } from "@/lib/i18n";

const LANGS: readonly Lang[] = ["ko", "en"];

/**
 * The four documents 의뢰 시 유의사항 hands out, against the two things that
 * decide whether a designer gets a usable file: the name on disk, which the
 * operator types over ssh and the route joins to a path, and the name the
 * browser saves it as, which is Korean.
 */

const documents = DESIGN_RULE_DOCUMENT_KEYS.map((key) => [key, DESIGN_RULE_DOCUMENTS[key]] as const);

describe("the name on disk", () => {
  /**
   * The operator places these by hand over ssh. A Korean filename depends on
   * the terminal's encoding to arrive intact, and a name that arrives as
   * something else is a 404 whose cause nothing reports.
   */
  it("is printable ASCII, so nothing about it depends on an encoding", () => {
    for (const [key, document] of documents) {
      expect(document.diskName, key).toMatch(/^[\x21-\x7e]+$/);
    }
  });

  it("is one path component, so no document can name a file outside the root", () => {
    for (const [key, document] of documents) {
      expect(path.basename(document.diskName), key).toBe(document.diskName);
      expect(path.join("/root", document.diskName), key).toBe(`/root/${document.diskName}`);
    }
  });

  it("is distinct per document, so two of them cannot be one file", () => {
    const names = documents.map(([, document]) => document.diskName);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("the name the browser saves", () => {
  /**
   * The disk name and the download name are two names for one file, so they
   * have to end the same way. A .pptx arriving as a .pdf is a file the
   * designer's machine opens in the wrong application, or in none.
   */
  it("keeps the extension the file on disk has", () => {
    for (const [key, document] of documents) {
      for (const lang of LANGS) {
        expect(path.extname(translate(document.downloadName, lang)), key).toBe(path.extname(document.diskName));
      }
    }
  });

  /**
   * THE WHOLE POINT OF THE LATIN DISK NAME. The readable name lives in the
   * header instead, and `filename*` is the half every current browser reads.
   */
  it("reaches the header as the name a person reads, Korean included", () => {
    for (const [key, document] of documents) {
      for (const lang of LANGS) {
        const name = translate(document.downloadName, lang);
        const header = contentDispositionFor(name);
        const extended = /filename\*=UTF-8''(\S+)$/.exec(header);
        expect(extended, key).not.toBeNull();
        expect(decodeURIComponent(extended![1]), key).toBe(name);
      }
    }
  });

  it("leaves an ASCII fallback behind it for a reader that understands nothing else", () => {
    const header = contentDispositionFor(
      translate(DESIGN_RULE_DOCUMENTS.dicing_request_example_pptx.downloadName, "ko"),
    );
    // Ten characters in 다이싱_의뢰서_예시, eight of them Korean, each one
    // replaced by an underscore. The extension survives because it is ASCII.
    expect(header).toContain(`filename="${"_".repeat(10)}.pptx"`);
  });
});

describe("what the page links to", () => {
  /**
   * The route directory on disk, because the href agreeing with a literal in
   * this file proves nothing. The one bug worth catching is the link pointing
   * somewhere Next.js serves nothing from, and that is a question about the
   * tree rather than about the string.
   */
  it("is a path the route directory actually answers on", () => {
    const segment = "[document]";
    const directory = path.resolve(import.meta.dirname, "../../app/api/beta/design-rules", segment);
    expect(existsSync(path.join(directory, "route.ts"))).toBe(true);

    for (const [key] of documents) {
      const href = designRuleDocumentHref(key);
      expect(href.endsWith(`/${key}`), key).toBe(true);
      expect(href.slice(0, -key.length)).toBe("/api/beta/design-rules/");
    }
  });

  /**
   * The key is the stored `notice_lines.attachment` as well as the URL segment
   * and this table's key, which is what keeps a document from having three
   * names. `satisfies` makes it a compile error; this is the same statement at
   * runtime, so it reads in a failure message rather than only in tsc.
   */
  it("keys every document on an attachment a notice line can carry", () => {
    for (const [key] of documents) {
      expect(NOTICE_ATTACHMENTS, key).toContain(key);
    }
  });

  /** The field pitch is a figure code renders, so no row here may claim to serve it. */
  it("leaves the field pitch out, because nothing serves it", () => {
    expect(DESIGN_RULE_DOCUMENT_KEYS).not.toContain("field_pitch");
  });
});
