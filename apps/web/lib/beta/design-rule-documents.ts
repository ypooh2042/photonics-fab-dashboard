import type { DictKey } from "@/lib/i18n";
import type { NoticeAttachment } from "./notice-lists";

/**
 * Every file 의뢰 시 유의사항 hands a designer, and the three things the route
 * has to know about each one.
 *
 * A TABLE AND ONE ROUTE, NOT A ROUTE PER FILE. base.gds shipped as its own
 * directory under app/api/beta/design-rules, and the dicing request example
 * arriving as two files would have made that three directories whose handlers
 * differ in a filename and a content type. The route is
 * design-rules/[document] and reads a row out of here, so a further document is
 * a row and nothing else: no directory, no handler, no second answer to what a
 * missing file means.
 *
 * KEYED ON THE ATTACHMENT VALUE, WHICH IS ALSO THE URL SEGMENT AND THE STEM OF
 * THE FILE ON DISK. One spelling is the stored `notice_lines.attachment`, the
 * key of this table, the last segment of the path and the name the operator
 * types, so nothing translates between four names for one document. That is why
 * the segment carries an underscore rather than the hyphen the rest of the
 * surface uses; the alternative was a `slug` field whose only job is to
 * disagree with its own key.
 *
 * `_example` is in those names on purpose. A 다이싱 의뢰서 in this codebase is
 * already the designer's OWN document, the one they upload against their dicing
 * step (betaFlowDicingRequestUpload and the keys beside it), and these two are
 * the lab's blank form. A bare `dicing_request` would have read as the first
 * thing in a tree where the first thing exists.
 *
 * NONE OF THESE BYTES ARE IN GIT. This repository is public and all four are
 * the owner's own documents, so they are placed on the live box by hand and
 * deploy/README.md says where. A document nobody has placed is `not_found`
 * from the route and a sentence on the page, which is an ordinary state here
 * rather than a broken invariant.
 *
 * ITS OWN MODULE AND NOT PART OF notice-lists.ts, which the admin's editor
 * imports as a client component. A disk name and a content type are not facts
 * about a notice list, and keeping them here keeps them out of the browser
 * bundle. The filesystem half is designRuleStorageRoot in storage.ts, and this
 * module imports no node module of its own, so the page can read the table to
 * decide whether to offer a control.
 */
export interface DesignRuleDocument {
  /**
   * What the file is called on disk, in Latin characters only.
   *
   * A Korean name survives neither the path nor the shell reliably: the
   * operator copies these by hand over ssh, and a name that depends on the
   * terminal's encoding is a file the route cannot find for a reason nothing
   * reports. The name a person reads is `downloadName`, which the header
   * carries instead.
   */
  readonly diskName: string;
  readonly contentType: string;
  /**
   * The name the browser saves it as, and the name the page prints beside the
   * download, in the reader's language.
   *
   * Korean for a Korean reader, because that is what these documents are called
   * in the lab, and the disk name for an English one, because a Korean name is
   * Korean on the English site. contentDispositionFor puts it in `filename*`
   * and leaves a transliterated `filename` behind it, so the real name arrives
   * on a current browser and an ASCII one arrives anywhere else.
   */
  readonly downloadName: DictKey;
}

/**
 * The attachments that are a file. The rest of NOTICE_ATTACHMENTS is the field
 * pitch, which code renders from the slot rules rather than serving.
 *
 * `satisfies` rather than a type annotation, so this stays a tuple of literals
 * the route can hand to `z.enum` and the page can switch over exhaustively,
 * while still failing to compile if a key here is not an attachment the column
 * accepts.
 */
export const DESIGN_RULE_DOCUMENT_KEYS = [
  "base_gds",
  "dicing_request_example_pptx",
  "dicing_request_example_pdf",
  "mark_gds",
] as const satisfies readonly NoticeAttachment[];

export type DesignRuleDocumentKey = (typeof DESIGN_RULE_DOCUMENT_KEYS)[number];

export const DESIGN_RULE_DOCUMENTS: Readonly<Record<DesignRuleDocumentKey, DesignRuleDocument>> = {
  base_gds: {
    diskName: "base.gds",
    /**
     * A GDSII stream has no registered media type, and `octet-stream` is what
     * the layout download on this surface already answers with, so a designer
     * gets one behavior from both places the lab hands out a .gds.
     */
    contentType: "application/octet-stream",
    downloadName: "betaDesignRuleDocumentBaseGds",
  },
  dicing_request_example_pptx: {
    diskName: "dicing_request_example.pptx",
    contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    downloadName: "betaDesignRuleDocumentDicingExamplePptx",
  },
  dicing_request_example_pdf: {
    diskName: "dicing_request_example.pdf",
    contentType: "application/pdf",
    downloadName: "betaDesignRuleDocumentDicingExamplePdf",
  },
  mark_gds: {
    diskName: "mark.gds",
    /** base.gds's row above says why a .gds answers as a stream; this is the same file format. */
    contentType: "application/octet-stream",
    downloadName: "betaDesignRuleDocumentMarkGds",
  },
};

/** Named once, here, so the page's link and the route's path cannot be spelled differently. */
export function designRuleDocumentHref(key: DesignRuleDocumentKey): string {
  return `/api/beta/design-rules/${key}`;
}
