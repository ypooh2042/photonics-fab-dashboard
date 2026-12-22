import { attachmentNamesOf, type DescribedStepType } from "./step-description-markup";
import { placedStepDescriptionsOf } from "./step-descriptions";

/**
 * What a browser is told the bytes are, per extension, as a closed table.
 *
 * THE CLOSED SHAPE IS THE POINT RATHER THAN THE LENGTH. A linked file is
 * served from a route a signed-in reader reaches, and the one thing that must
 * not happen is a name the owner typed deciding what the browser treats the
 * bytes as. So the extension picks a row or the request is `not_found`, and
 * `nosniff` goes out beside the answer. The day the owner links a `.pdf` order
 * form, adding the row is the review.
 *
 * `.pdf` AND `.pptx` ARE THAT REVIEW, DONE. 칩 다이싱 links both at the sentence
 * telling a reader to work from the example, because that reader is writing
 * their 의뢰서 right then and the alternative was a trip to 레이아웃 디자인 규약.
 * The question a `.pdf` raises is that a browser renders one inline and a PDF
 * can carry script, and the answer is that it never gets the chance here: the
 * route sends `content-disposition: attachment` for every row in this table,
 * so the bytes land in a folder rather than in a viewer. Both strings are
 * copied from `DESIGN_RULE_DOCUMENTS`, whose rows serve the same two files, so
 * a reader is told the same thing whichever page hands them over.
 *
 * `.gds` IS ONE OF THOSE REVIEWS, AND IT IS INERT UNTIL `dicing` IS A DESCRIBED
 * STEP TYPE. The owner's dicing write-up links `[[mark.gds|…]]` at the paragraph
 * that explains where a mark goes, so the file arrives beside the sentence about
 * it rather than a page away; the write-up is a draft and `DESCRIBED_STEP_TYPES`
 * does not hold `dicing`, so nothing reaches this row today. The type is the one
 * `DESIGN_RULE_DOCUMENTS.mark_gds` answers with, so a reader is told the same
 * thing about the mark whichever page hands it over. The bytes are two files,
 * the owner's own under `docs/dicing/` and the operator's copy under the data
 * root, and nothing here makes them equal.
 *
 * AND THE CHECK ASKS THIS TABLE, WHICH IS WHY `isServableAttachmentName` IS
 * EXPORTED. `existsSync` and "has a row here" are two different questions, so
 * before the export the owner could link `[[메모.pdf]]`, place the bytes, watch
 * `npm run docs:check-step-descriptions` pass, and still get a 404 when they
 * clicked — the exact failure the check was added to prevent, reached through a
 * second door. The parser cannot hold this property instead: it would have to
 * import this module, which imports the parser.
 *
 * `.xls` IS THE SUPPLIER'S OWN FORMAT AND NOT A FALLBACK FOR `.xlsx`. 포토마스크
 * 발주신청서 양식 is BIFF, because that is what 엘엠텍 hands out and what the
 * owner fills in and sends back. This route served a LibreOffice conversion of
 * it first, and the owner replaced that with the `.xls` they had blanked
 * themselves, so the row is here to serve the file a reader will actually
 * return to the supplier. Converting is not free: the conversion is what the
 * reader opens, so a cell the converter moves is a cell the reader gets wrong.
 * .claude/tools/strip-xls-pii.py clears the names BIFF hides outside the cells,
 * in place and at the same byte length, and is the reason no conversion is
 * needed to make the bytes publishable. `.xlsx` stays because the lab's other
 * forms are already in it.
 */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".gds": "application/octet-stream",
  ".pdf": "application/pdf",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/**
 * Whether this route could serve a file of that name at all, which is a
 * question about its extension and nothing else.
 *
 * It exists for `scripts/check-step-descriptions.ts` rather than for the route,
 * which asks `CONTENT_TYPES` directly on its way to the content type it has to
 * send. The docblock above says why the check has to ask.
 */
export function isServableAttachmentName(file: string): boolean {
  const dot = file.lastIndexOf(".");
  return dot !== -1 && CONTENT_TYPES[file.slice(dot).toLowerCase()] !== undefined;
}

export interface StepAttachment {
  readonly stepType: DescribedStepType;
  /** A literal out of the registry, which is what makes it safe to join to a path. */
  readonly file: string;
  readonly contentType: string;
}

/**
 * The registry row for one request, or `null` when the pair names no file that
 * step type's document links.
 *
 * THE REGISTRY IS THE DOCUMENT AND IS NOT WRITTEN DOWN. This is
 * lib/beta/step-photos.ts's decision and this module is its second consumer, so
 * the argument is worth repeating rather than cross-referencing: a hand-kept
 * list would be a second answer to what a document offers, and it would be
 * wrong the first time the owner wrote another `[[…]]` in Obsidian. A step type
 * whose document nobody has placed offers nothing at all.
 *
 * WHY A ROUTE OVER A REGISTRY RATHER THAN FILES UNDER `public/`, which holds
 * here for the two reasons measured for the photos. This repository is public,
 * so bytes in `public/` are published on the next push, and the order form is a
 * supplier's document filled in with a previous order's values. And
 * `next start` reads the `public/` listing once at boot, so a file dropped
 * there on the live box 404s until the service is restarted.
 *
 * WHY NOT `DESIGN_RULE_DOCUMENT_KEYS`, WHICH ALREADY SERVES THE LAB'S FORMS.
 * Those keys are `satisfies readonly NoticeAttachment[]`, tied to the CHECK
 * constraint 0038 and 0048 widened, and the files they name hang off the 의뢰 시
 * 유의사항 list. A photomask order placed directly with an outside supplier has
 * no entry on that list to hang from, so joining it would mean a migration to
 * widen a constraint for a document no notice names.
 *
 * The dicing mark is in both, which is this argument holding rather than
 * failing: it earns a row over there because a layout rule names it, and it is
 * linked from here because a description's paragraph does. A link in a document
 * is not an entry on a notice list, and neither registry can tell the other
 * what a reader asked for.
 *
 * HOW A DYNAMIC SEGMENT IS SAFE WITH A FILE NAME IN IT, which is the photo
 * route's own paragraph and the reason this module exists at all. The step type
 * is parsed against `DESCRIBED_STEP_TYPES` at the route's boundary, so only the
 * eight described values reach the handler. The file name is not joined to a
 * path: it is looked up in that step type's own list and the literal that was
 * found there is what reaches `path.join`. So the set of paths the route can
 * open is exactly the names that document links, and nothing a caller typed is
 * ever part of one. A name that is not in the list is `not_found` and never a
 * read. The other half of that argument is `attachmentFileOf` in
 * step-description-markup.ts, which refuses a link naming a folder or a `..`,
 * and which is why a document arriving from outside git cannot write a
 * traversal into this list.
 *
 * The returned `file` is the registry's own string. A caller that joins the
 * value it was given instead has reintroduced the traversal this function
 * exists to remove, which is why the row carries the name rather than only
 * confirming it.
 */
export function findStepAttachment(
  stepType: DescribedStepType,
  requested: string,
): StepAttachment | null {
  const file = placedStepDescriptionsOf(stepType)
    .flatMap(attachmentNamesOf)
    .find((name) => name === requested);
  if (file === undefined) return null;
  const dot = file.lastIndexOf(".");
  const contentType = CONTENT_TYPES[file.slice(dot).toLowerCase()];
  if (contentType === undefined) return null;
  return { stepType, file, contentType };
}

/** Named once, here, so the page's `<a>` and the route's path cannot be spelled differently. */
export function stepAttachmentHref(stepType: DescribedStepType, file: string): string {
  return `/api/beta/step-attachments/${stepType}/${encodeURIComponent(file)}`;
}
