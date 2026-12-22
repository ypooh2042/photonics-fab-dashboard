import { z } from "zod";
import type { DictKey } from "@/lib/i18n";

/**
 * The four lists on 의뢰 시 유의사항, what each one may hold, and the only
 * markup any of their sentences carries.
 *
 * 그 유의사항 페이지 내용은 관리자가 수정할 수 있도록 해줘 ... 너무 많은 자유도를
 * 줄 필요는 없어. The sentences are the lab's own procedure and change often
 * enough that a deploy per sentence is the wrong price. The shape of the page
 * is not procedure, so it is here in code: the lists, their headings, how each
 * one renders and which attachments each one may carry.
 *
 * A REGISTRY AND NOT FOUR BRANCHES, which is the same move STEP_TYPE_RULES in
 * slot-step-types.ts makes for a slot's step type. The page reads it for a
 * list's heading and its marker, the write path reads it to decide which
 * attachments a list accepts, and schema-notice-lines.test.ts checks it against
 * 0028's CHECK constraints, so the two statements of these rules cannot drift
 * apart unnoticed.
 *
 * Its own module with no database import, for the reason slot-step-types.ts has
 * one: the admin form is a client component and has to be able to import the
 * limits, the attachment list and the balance check below. lib/beta/notices.ts
 * is the half that issues SQL.
 */

export const NOTICE_LIST_KEYS = ["ebeam", "layout_rules", "oxide", "dicing"] as const;
export type NoticeListKey = (typeof NOTICE_LIST_KEYS)[number];

/**
 * The things on that page which are not a sentence.
 *
 * NONE IS TYPED BY ANYBODY. Four are documents, served out of
 * design-rule-documents.ts, and the fifth is the field pitch, read from
 * requirementSet('kanc_ebeam_v1'), which is the set a booking's preflight
 * measures a layout against. A pitch the admin could type would be a second
 * copy of that figure, free to disagree with the one being enforced, and a
 * designer would then be refused on a number the rules page does not state. So
 * what the admin chooses is which line the thing hangs off, and code renders
 * it.
 *
 * The order is the order the admin's select offers them, and each new one is
 * appended. base.gds and the pitch keep the first two places they shipped in.
 */
export const NOTICE_ATTACHMENTS = [
  "base_gds",
  "field_pitch",
  "dicing_request_example_pptx",
  "dicing_request_example_pdf",
  "mark_gds",
] as const;
export type NoticeAttachment = (typeof NOTICE_ATTACHMENTS)[number];

export interface NoticeAttachmentRule {
  /** What the admin's one select calls it, in both languages. */
  readonly labelKey: DictKey;
  /**
   * The one list it may hang on, and the paired half of the CHECK 0038 widened
   * and 0048 widened again.
   *
   * ON THE ATTACHMENT AND NOT ON THE LIST, which is the way round 0038 widened
   * the column. Each of these belongs to one sentence the lab wrote: base.gds,
   * the pitch and the dicing mark to the layout rules, because all three are
   * facts about what a designer draws, and the dicing request forms to the
   * dicing notices, where the sentence that demands a PDF of the cut plan
   * already stands. A list's `attachments` is derived from this field below, so
   * the two statements cannot drift.
   */
  readonly listKey: NoticeListKey;
}

/**
 * Keyed on the union, so a further attachment cannot be added without a name
 * for it in both languages and a list for it to hang on.
 */
export const NOTICE_ATTACHMENT_RULES: Readonly<Record<NoticeAttachment, NoticeAttachmentRule>> = {
  base_gds: {
    labelKey: "betaNoticeAttachmentBaseGds",
    listKey: "layout_rules",
  },
  field_pitch: {
    labelKey: "betaNoticeAttachmentFieldPitch",
    listKey: "layout_rules",
  },
  dicing_request_example_pptx: {
    labelKey: "betaNoticeAttachmentDicingRequestExamplePptx",
    listKey: "dicing",
  },
  dicing_request_example_pdf: {
    labelKey: "betaNoticeAttachmentDicingRequestExamplePdf",
    listKey: "dicing",
  },
  mark_gds: {
    labelKey: "betaNoticeAttachmentMarkGds",
    listKey: "layout_rules",
  },
};

function attachmentsOn(listKey: NoticeListKey): readonly NoticeAttachment[] {
  return NOTICE_ATTACHMENTS.filter((attachment) => NOTICE_ATTACHMENT_RULES[attachment].listKey === listKey);
}

/** Which marker a list draws, which is the whole of how its lines render. */
export type NoticeMarker =
  /** Separate facts about one machine. Nothing numbers them. */
  | "disc"
  /** Rules a designer works down in order and names by number in a conversation about a refused file. */
  | "decimal";

export interface NoticeListRule {
  readonly key: NoticeListKey;
  /**
   * The heading over the list, which stays in the dictionary and stays
   * code-owned. There are three equipment sections because the lab has three
   * machines, and a fourth machine starts at slot-step-types.ts. A form that
   * could rename or add a heading is the freedom the owner said not to give.
   */
  readonly headingKey: DictKey;
  readonly marker: NoticeMarker;
  /**
   * Derived from NOTICE_ATTACHMENT_RULES rather than written here, so the
   * question "which attachments does this list take" has one answer. Empty for
   * the two machines whose notices are only facts about a cadence: a GDS file
   * is not a fact about the oxide furnace.
   */
  readonly attachments: readonly NoticeAttachment[];
}

/**
 * The lists in the order the page reads them. 레이아웃 디자인 규약 sits second
 * because it is the disclosure under the e-beam bullet that requires it, which
 * is the one piece of nesting on the page and is the page's own structure rather
 * than a field here.
 */
export const NOTICE_LISTS: Readonly<Record<NoticeListKey, NoticeListRule>> = {
  ebeam: {
    key: "ebeam",
    headingKey: "betaSlotNoticeEbeamHeading",
    marker: "disc",
    attachments: attachmentsOn("ebeam"),
  },
  layout_rules: {
    key: "layout_rules",
    headingKey: "betaLayoutRulesHeading",
    marker: "decimal",
    attachments: attachmentsOn("layout_rules"),
  },
  oxide: {
    key: "oxide",
    headingKey: "betaSlotNoticeOxideHeading",
    marker: "disc",
    attachments: attachmentsOn("oxide"),
  },
  dicing: {
    key: "dicing",
    headingKey: "betaSlotNoticeDicingHeading",
    marker: "disc",
    attachments: attachmentsOn("dicing"),
  },
};

export const NOTICE_LIST_RULES: readonly NoticeListRule[] = NOTICE_LIST_KEYS.map(
  (key) => NOTICE_LISTS[key],
);

const MARKER_CLASS: Readonly<Record<NoticeMarker, string>> = {
  disc: "slot-notice-list",
  decimal: "layout-rules",
};

export function noticeListClass(marker: NoticeMarker): string {
  return MARKER_CLASS[marker];
}

export function noticeListAllows(listKey: NoticeListKey, attachment: NoticeAttachment): boolean {
  return NOTICE_LISTS[listKey].attachments.includes(attachment);
}

/**
 * How many sentences one list holds, and how long one may be.
 *
 * Both are the shape of the surface rather than anything about the lab.
 * Eighteen sentences across four lists is what the page ships with and the
 * longest of them is 221 characters, so these are room to grow rather than a
 * ceiling anybody is near. 0028's CHECK constraints mirror both.
 */
export const MAX_NOTICE_LINES = 20;
export const MAX_NOTICE_BODY = 600;

/**
 * The only markup there is.
 *
 * Two of the owner's sentences have a bold run in them: 반드시 in the e-beam
 * bullet and base.gds의 패턴은 수정하지 마세요. in the second rule. Plain text
 * loses both, and a markdown parser is more freedom than he asked for and an
 * HTML injection surface on a page any signed-in designer reads.
 */
const EMPHASIS_MARKER = "**";

export interface NoticeSpan {
  readonly bold: boolean;
  readonly text: string;
}

/**
 * One stored sentence as the runs a reader sees.
 *
 * SPANS AND NEVER HTML. The renderer emits a text node per span and a <strong>
 * around the bold ones, so React escapes every character of stored content and
 * nothing on this path can produce markup. That is what makes it safe by
 * construction rather than by sanitising, and it is why there is no
 * dangerouslySetInnerHTML anywhere near this surface.
 *
 * An empty run is dropped rather than rendered, so `a****b` is two text nodes
 * instead of two text nodes around an empty <strong>, and a marker at either
 * end of the sentence leaves no empty span behind it.
 */
export function noticeSpans(body: string): readonly NoticeSpan[] {
  return body
    .split(EMPHASIS_MARKER)
    .map((text, index) => ({ bold: index % 2 === 1, text }))
    .filter((span) => span.text !== "");
}

/**
 * Whether the markers in a sentence pair up.
 *
 * Read off the same split noticeSpans uses, so the check and the renderer
 * cannot disagree about what a marker is. An odd count is refused at the write
 * boundary, which is what keeps a half-bolded page from ever being storable.
 */
export function markersBalanced(body: string): boolean {
  return body.split(EMPHASIS_MARKER).length % 2 === 1;
}

const bodySchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NOTICE_BODY)
  .refine(markersBalanced, { error: `emphasis markers must pair up, as in ${EMPHASIS_MARKER}like this${EMPHASIS_MARKER}` });

/**
 * One line as the form sends it.
 *
 * Both languages are required and neither may be blank. The reader's language
 * is a cookie, so a sentence saved in one of them is a page that is blank for
 * half the lab, which is a worse outcome than a refusal naming the empty box.
 *
 * `attachment` is nullable with no default, so a form that forgot the field is
 * refused rather than silently dropping the base.gds button off the rules page.
 */
export const noticeLineSchema = z.object({
  bodyKo: bodySchema,
  bodyEn: bodySchema,
  attachment: z.enum(NOTICE_ATTACHMENTS).nullable(),
});

/**
 * A list's entire ordered content, which is the only write shape there is.
 *
 * NO ADD, NO DELETE AND NO REORDER ROUTE. The array is the list, so its index
 * is the stored position: reordering needs no endpoint, cannot leave a gap or a
 * duplicate, and sending the same body twice leaves the same rows.
 *
 * An empty array is allowed, and a list with no lines renders no section at all
 * on the page, heading included. A heading with nothing under it is the one
 * state this would otherwise make reachable.
 */
export const noticeLinesSchema = z.object({
  lines: z.array(noticeLineSchema).max(MAX_NOTICE_LINES),
});

export type NoticeLineInput = z.infer<typeof noticeLineSchema>;

export const noticeListKeySchema = z.enum(NOTICE_LIST_KEYS);

/** The `[listKey]` route segment, so no route file casts a URL segment by hand. */
export const noticeListParamSchema = z.object({
  listKey: noticeListKeySchema,
});

/** Why a list cannot be stored. */
export type NoticeProblem =
  | "blank"
  | "unbalanced"
  | "attachment_not_allowed"
  | "attachment_twice"
  | "too_many";

/**
 * The one statement of what a storable list is.
 *
 * It exists because the rules were written out five times: twice in this
 * module's schemas, once in `checkAttachments` beside the transaction, and twice
 * more in the browser so the form could refuse a sentence without a round trip.
 * Nothing failed when those copies drifted, and a comment holding them in the
 * reader's head is not a mechanism.
 *
 * So the store calls it to decide what to refuse and the editor calls it to
 * decide what not to send, and a rule changed here changes both. It returns a
 * code rather than throwing, which is what lets it live in this module: the
 * client half cannot import the database or the error class, and the two halves
 * want different words for the same refusal anyway.
 *
 * TWO RULES ARE STILL THE SCHEMA'S AND NOT HERE, because a schema is where a
 * shape is parsed: that a body is a string and that it is at most
 * MAX_NOTICE_BODY long. Those cannot drift from a second copy, since there is
 * none, and 0028's CHECK constraints are the third gate under both.
 */
export function noticeListProblem(
  listKey: NoticeListKey,
  lines: readonly NoticeLineInput[],
): NoticeProblem | null {
  if (lines.length > MAX_NOTICE_LINES) return "too_many";

  for (const line of lines) {
    // Both languages, because the reader's language is a cookie and a sentence
    // saved in one of them is a blank line for half the lab.
    if (line.bodyKo.trim() === "" || line.bodyEn.trim() === "") return "blank";
    if (!markersBalanced(line.bodyKo) || !markersBalanced(line.bodyEn)) return "unbalanced";
  }

  const seen = new Set<NoticeAttachment>();
  for (const line of lines) {
    if (line.attachment === null) continue;
    if (!noticeListAllows(listKey, line.attachment)) return "attachment_not_allowed";
    if (seen.has(line.attachment)) return "attachment_twice";
    seen.add(line.attachment);
  }

  return null;
}
