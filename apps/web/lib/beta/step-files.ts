import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { getDb } from "@/lib/db";
import { AccountError } from "./errors";
import type { FlowStepId } from "./flows";
import type { UserId } from "./ids";
import type { ActiveCaller } from "./session";
import { assertWithinQuota, stepRequestStorageRoot } from "./storage";
import { carriesRequestDocument, stepTypeSchema } from "./step-registry";

/**
 * The document a dicing request goes out with.
 *
 * 다이싱 의뢰 설명 PDF 업로드 기능 추가. NNFC 의뢰에 필요하다. An upload is a
 * boundary, so the three things that have to be true of every byte are stated
 * once here rather than at the route: the file is small enough to be a request
 * sheet, it is a PDF by its own leading bytes and not only by its name, and the
 * name it is stored under came from this module rather than from whoever
 * uploaded it.
 *
 * A PDF IS A MORE DANGEROUS FILE THAN A PICTURE, AND THE DIFFERENCE IS WHAT THE
 * VIEWER DOES WITH IT. 0017 refused SVG for the catalog's images because an SVG
 * served inline runs script in this site's own origin, and chose three raster
 * formats that cannot. A PDF has no safe equivalent: the format carries
 * JavaScript by design, every browser ships a viewer that will run some of it,
 * and the request sheet has to be a PDF because that is what the facility
 * takes. So the control is not the format, it is the header. The download route
 * sends `content-disposition: attachment`, which makes the browser save the
 * file rather than open it in a viewer inside this origin, beside `nosniff` so
 * it cannot decide otherwise. That is the one deliberate difference from the
 * route the spin curve uses, which serves inline because an <img> is the point.
 */

/**
 * 4 MiB.
 *
 * A judgement rather than a measurement, and the same figure the catalog's
 * images take, for the same reason: a request sheet is a page or two, and the
 * way one actually reaches this page is as an export or a scan of a printed
 * form, which is the larger of the two by an order of magnitude. Four mebibytes
 * is meant to take the scan and refuse anything that is plainly not a request
 * sheet. Raise it the first time a real upload is refused; nothing here depends
 * on the number.
 *
 * IT IS NO LONGER THE WHOLE OF THE BOUND, AND THAT WAS THE DEFECT. While 0020
 * kept this table out of the per-account allowance, one sheet per dicing step at
 * this cap was the entire exposure and the step count had no ceiling, so the
 * 3 GiB figure on /account bounded nothing. 0047 gave the table an owner
 * and storeStepRequestDocument now asserts the allowance, so this cap is a cap
 * on one upload and the allowance is the bound. The figure is in the hint beside
 * the box and in the refusal, in both languages; changing it here means changing
 * all three.
 */
export const MAX_STEP_FILE_BYTES = 4 * 1024 * 1024;

/**
 * WHAT THE CAP DOES NOT DO, measured rather than assumed. defineFormRoute
 * reads the whole multipart body with `request.formData()` before any handler
 * runs, so by the time either this module or the route compares a size the
 * bytes are already in memory. The route's early check saves the digest and the
 * sniff and answers a code that names the limit; it is not a defence against a
 * large body. /api/beta/admin/catalog/[id]/image has the same shape, and the
 * thing that would change it is a content-length refusal in defineFormRoute,
 * which is a boundary change rather than this unit's.
 */

export const STEP_FILE_TYPE = "application/pdf";

/**
 * Whether the bytes are a PDF, read from their own leading bytes.
 *
 * The extension is what somebody typed and the browser's content type is what
 * their client claimed; neither is evidence. `%PDF-` is the header the format
 * requires, and it is checked at offset zero rather than searched for: a file
 * with the marker further in is a file with something else at the front.
 */
export function looksLikePdf(bytes: Buffer): boolean {
  return bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-";
}

export function hasPdfExtension(filename: string): boolean {
  return path.extname(filename).toLowerCase() === ".pdf";
}

/**
 * One reading of one upload.
 *
 * The extension and the bytes have to agree, which is a third rule neither
 * states alone. It costs nothing to refuse a mismatch, and a mismatch is the
 * shape of the attempt that stores one thing and gets it served as another.
 */
export type RequestReading =
  | { readonly kind: "pdf" }
  | { readonly kind: "refused"; readonly reason: "empty" | "too_large" | "not_a_pdf" };

export function readRequestDocument(filename: string, bytes: Buffer): RequestReading {
  if (bytes.byteLength === 0) return { kind: "refused", reason: "empty" };
  if (bytes.byteLength > MAX_STEP_FILE_BYTES) return { kind: "refused", reason: "too_large" };
  if (!hasPdfExtension(filename)) return { kind: "refused", reason: "not_a_pdf" };
  if (!looksLikePdf(bytes)) return { kind: "refused", reason: "not_a_pdf" };
  return { kind: "pdf" };
}

export interface StepFile {
  readonly id: number;
  readonly flowStepId: FlowStepId;
  readonly relativePath: string;
  readonly byteSize: number;
  readonly originalFilename: string;
}

interface FileRow {
  id: number;
  flow_step_id: number;
  relative_path: string;
  byte_size: number;
  original_filename: string;
}

const SELECT_FILE = `SELECT id, flow_step_id, relative_path, byte_size, original_filename FROM step_files`;

function fileFrom(row: FileRow): StepFile {
  return {
    id: row.id,
    flowStepId: row.flow_step_id as FlowStepId,
    relativePath: row.relative_path,
    byteSize: row.byte_size,
    originalFilename: row.original_filename,
  };
}

/** The document one step carries, or null. Used by the editor's read. */
export function stepFileOf(db: Database.Database, stepId: FlowStepId): StepFile | null {
  const row = db.prepare(`${SELECT_FILE} WHERE flow_step_id = ?`).get(stepId) as FileRow | undefined;
  return row === undefined ? null : fileFrom(row);
}

/** Every step on one chip that has one, so the editor's read is one statement rather than one per step. */
export function stepFilesOfChip(db: Database.Database, chipId: number): ReadonlyMap<number, StepFile> {
  const rows = db
    .prepare(
      `${SELECT_FILE} WHERE flow_step_id IN (SELECT id FROM flow_steps WHERE chip_id = ?)`,
    )
    .all(chipId) as FileRow[];
  return new Map(rows.map((row) => [row.flow_step_id, fileFrom(row)]));
}

/**
 * Every document the members of one commission carry, which is what deleting a
 * body has to unlink.
 *
 * THE INTERSECTION IS EMPTY TODAY AND THIS FUNCTION IS STILL THE RIGHT ONE.
 * Measured: CARRIES_A_REQUEST_DOCUMENT is `["dicing"]` and COMMISSION_BODY is
 * `["resist_coating", "ebeam_litho", "etch"]`, and appendCommission and
 * duplicateStep are the only writers of a non-null commission_id, so no step
 * that can hold a sheet can be a member and this returns nothing. Those two
 * lists live in two modules with no reference between them, so the day somebody
 * adds `etch` to the first one is the day deleteCommission starts leaking, and
 * nothing in either file would say so. A query that costs one statement is
 * cheaper than that coupling.
 *
 * Read for the paths, like ownedStepFiles and for its reason: the stored name is
 * `s<stepId>-<digest>.pdf` in one flat root, so once the rows have cascaded away
 * nothing in the database says where the bytes were.
 */
export function stepFilesOfCommission(
  db: Database.Database,
  commissionId: number,
): readonly StepFile[] {
  return (
    db
      .prepare(`${SELECT_FILE} WHERE flow_step_id IN (SELECT id FROM flow_steps WHERE commission_id = ?)`)
      .all(commissionId) as FileRow[]
  ).map(fileFrom);
}

/**
 * One document and the person who may read it, or null.
 *
 * The ownership check is still the join to the chip, although 0047 put the same
 * answer in a column: the chip is where owning a step's document is decided and
 * `owner_user_id` is a copy of that decision for the SUM to read, so reading
 * authority off the copy would be asking the derived figure to police the thing
 * it derives from. Returning null for somebody else's document rather than
 * throwing forbidden keeps the two cases, missing and not yours,
 * indistinguishable to the caller, exactly as findOwnedLayoutFile does.
 */
export function findOwnedStepFile(
  db: Database.Database,
  caller: ActiveCaller,
  id: number,
): StepFile | null {
  const row = db
    .prepare(
      `SELECT f.id, f.flow_step_id, f.relative_path, f.byte_size, f.original_filename
         FROM step_files f
         JOIN flow_steps s ON s.id = f.flow_step_id
         JOIN chips c ON c.id = s.chip_id
        WHERE f.id = ? AND c.owner_user_id = ?`,
    )
    .get(id, caller.userId) as FileRow | undefined;
  return row === undefined ? null : fileFrom(row);
}

export function stepFileAbsolutePath(file: StepFile): string {
  return path.join(stepRequestStorageRoot(), file.relativePath);
}

/**
 * Every request document charged to one person, which is what retirement has to
 * unlink.
 *
 * Read for the paths and not only for the count: the stored name is
 * `s<stepId>-<digest>.pdf` in one flat root, so there is no directory a
 * retirement could remove the way removeLayoutStorageDir removes
 * `layouts/u<id>`, and after the rows are deleted nothing in the database says
 * where the bytes were.
 */
export function ownedStepFiles(db: Database.Database, userId: UserId): readonly StepFile[] {
  return (db.prepare(`${SELECT_FILE} WHERE owner_user_id = ?`).all(userId) as FileRow[]).map(fileFrom);
}

/**
 * Drops the rows, not the files, which is deleteLayoutFileRows' shape and its
 * reason: usage is derived from this table, so it has to be the truth, and the
 * caller unlinks the bytes once the transaction has committed.
 */
export function deleteStepFileRows(db: Database.Database, userId: UserId): void {
  db.prepare("DELETE FROM step_files WHERE owner_user_id = ?").run(userId);
}

const REFUSALS = {
  empty: "step_file_unreadable",
  too_large: "step_file_too_large",
  not_a_pdf: "step_file_unreadable",
} as const;

/**
 * Stores the request document for one step, replacing whatever it had.
 *
 * NO UNBOOKED CHECK, DELIBERATELY. setStep refuses a booked step because a
 * booking froze how many of an operator's minutes the work takes and that
 * figure came from the step's own values. A request sheet is not one of those
 * values, and a dicing slot rations no minutes at all from 0013 on, so there is
 * nothing a later upload could invalidate. It is also the order the work
 * actually happens in: the designer takes the dicing date and then sends the
 * facility the sheet. StepDetail leaves the card editable for the same reason
 * and says so.
 *
 * THE STEP IS CHECKED BEFORE A BYTE IS WRITTEN, which is the lesson
 * storeCatalogImage records: an id naming nothing wrote four mebibytes to disk
 * and then died on the foreign key, answering 500 and leaving a file nothing
 * references. The three things the row has to say are that the step exists,
 * that this caller's chip owns it, and that it is a step type that carries a
 * document at all.
 *
 * THE ALLOWANCE IS ASSERTED BEFORE A BYTE IS WRITTEN, which is 0047's half of
 * F4 and the half that makes the figure on /account a bound rather than a
 * report. Counting these bytes and refusing them are two different changes, and
 * counting alone would have left the allowance just as walkable.
 *
 * ONLY THE DIFFERENCE IS CHARGED, because this write replaces rather than adds.
 * The row it is about to delete is already inside the allowance, so a 4 MiB
 * sheet swapped for another 4 MiB sheet must not be refused by an allowance it
 * does not grow, and a smaller replacement credits the difference back.
 *
 * The stored name is built here out of the step's id and the digest of the
 * bytes, so nothing a caller sent ever reaches a path. The uploaded name is
 * kept in a column instead, because the designer needs to recognise which sheet
 * they attached and the facility asked for it by name. The old file is unlinked
 * after the row is replaced, not before: a crash between the two leaves a file
 * nothing references, which costs disk, where the other order leaves a row
 * pointing at nothing, which costs a broken download on every reader's page.
 */
export function storeStepRequestDocument(
  caller: ActiveCaller,
  stepId: FlowStepId,
  filename: string,
  bytes: Buffer,
): StepFile {
  const db = getDb();
  const step = db
    .prepare(
      `SELECT s.step_type, c.owner_user_id
         FROM flow_steps s JOIN chips c ON c.id = s.chip_id
        WHERE s.id = ?`,
    )
    .get(stepId) as { step_type: string; owner_user_id: number } | undefined;
  if (step === undefined || step.owner_user_id !== caller.userId) throw new AccountError("not_found");
  if (!carriesRequestDocument(stepTypeSchema.parse(step.step_type))) {
    throw new AccountError("step_file_wrong_step", { stepType: step.step_type });
  }

  const reading = readRequestDocument(filename, bytes);
  if (reading.kind === "refused") {
    throw new AccountError(REFUSALS[reading.reason], {
      byteSize: bytes.byteLength,
      maxBytes: MAX_STEP_FILE_BYTES,
    });
  }

  const previous = stepFileOf(db, stepId);
  assertWithinQuota(caller, bytes.byteLength - (previous?.byteSize ?? 0));

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const relativePath = `s${stepId}-${sha256.slice(0, 16)}.pdf`;
  // Trimmed and capped to what the column takes, and never used as a path. A
  // name longer than the column would otherwise abort after the bytes landed.
  const storedName = filename.trim().slice(0, 255) || "request.pdf";

  mkdirSync(stepRequestStorageRoot(), { recursive: true });
  writeFileSync(path.join(stepRequestStorageRoot(), relativePath), bytes);

  const stored = db.transaction(() => {
    db.prepare("DELETE FROM step_files WHERE flow_step_id = ?").run(stepId);
    // owner_user_id is bound from the row this function authorized against
    // rather than from the caller, so the column cannot come to say anything
    // the chip does not.
    db.prepare(
      `INSERT INTO step_files (flow_step_id, relative_path, byte_size, sha256, content_type,
                               original_filename, owner_user_id, uploaded_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      stepId,
      relativePath,
      bytes.byteLength,
      sha256,
      STEP_FILE_TYPE,
      storedName,
      step.owner_user_id,
      caller.userId,
    );
    const row = stepFileOf(db, stepId);
    if (row === null) throw new Error("the step file row vanished inside its own transaction");
    return row;
  })();

  if (previous !== null && previous.relativePath !== relativePath) removeStepFileBytes(previous);
  return stored;
}

/**
 * Takes the document off a step, which until now only a replacement could do.
 *
 * D25. There was an upload and a replace and no way back to nothing, so a sheet
 * attached to the wrong step could only be covered by another sheet. The row
 * disappearing with the step is not the same thing: deleting the step is a
 * larger act and the designer may want to keep the step.
 *
 * WHICH CONFIRMATION, WHICH WAS THE OPEN QUESTION AND HAD A FALSE FORK IN IT.
 * The ledger offered two patterns and rejected both: the layouts page deletes
 * on one press with nothing in between, which is the wrong weight for somebody
 * else's uploaded file, and a typed phrase is what retiring an account asks
 * for, which is far too heavy for a one page PDF. The surface has a third, and
 * it is its most common: the can arms, a warning appears, a second press
 * commits. `SlotControls` chose it for closing a slot and wrote down the test
 * it applied, which is whether there is anything to type back. There is not
 * here either: the file has a name but losing it costs one upload, and a
 * designer who removes the wrong sheet attaches it again.
 *
 * Idempotent on a step with no document, and that is deliberate rather than
 * incidental: two tabs on one step both offering the control is the ordinary
 * case, and the second press has nothing left to do rather than something to
 * refuse. It answers the same `not_found` as a step that is not the caller's
 * only when the step itself is not theirs.
 *
 * The row goes before the bytes, which is the order `storeStepRequestDocument`
 * argues for from the other end: a crash between the two leaves a file nothing
 * references, which costs disk, where the other order leaves a row pointing at
 * nothing, which costs a broken download on every reader's page.
 */
export function removeStepRequestDocument(caller: ActiveCaller, stepId: FlowStepId): void {
  const db = getDb();
  const step = db
    .prepare(
      `SELECT c.owner_user_id
         FROM flow_steps s JOIN chips c ON c.id = s.chip_id
        WHERE s.id = ?`,
    )
    .get(stepId) as { owner_user_id: number } | undefined;
  if (step === undefined || step.owner_user_id !== caller.userId) throw new AccountError("not_found");

  const file = stepFileOf(db, stepId);
  if (file === null) return;
  db.prepare("DELETE FROM step_files WHERE flow_step_id = ?").run(stepId);
  removeStepFileBytes(file);
}

/**
 * Unlinks one stored document, after checking the path is a direct child of the
 * root it is supposed to be in.
 *
 * The path is built by this module and never by a caller, and it is still
 * checked, for the reason removeLayoutStorageDir gives: `s${stepId}` is string
 * interpolation, so an id that is not the number the type claims turns it into
 * a traversal, and deleteSubmission on the old surface is the bug this must not
 * repeat.
 */
export function removeStepFileBytes(file: StepFile): void {
  const root = path.resolve(stepRequestStorageRoot());
  const target = path.resolve(path.join(root, file.relativePath));
  if (path.dirname(target) !== root) {
    throw new Error(`refusing to remove ${target}: it is not a direct child of ${root}`);
  }
  rmSync(target, { force: true });
}
