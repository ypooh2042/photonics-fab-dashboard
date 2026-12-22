import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { recordNoticeAudit } from "./audit";
import { AccountError } from "./errors";
import {
  NOTICE_ATTACHMENTS,
  NOTICE_LIST_KEYS,
  noticeListKeySchema,
  noticeListProblem,
  type NoticeAttachment,
  type NoticeListKey,
} from "./notice-lists";
import type { NoticeEditorCaller } from "./session";

/**
 * The only module that issues SQL against notice_lines.
 *
 * Two operations, because the surface has two: the page reads every list, and
 * the admin replaces one list's entire content. notice-lists.ts's
 * `noticeLinesSchema` is where the whole-list write is argued for.
 */

export interface NoticeLine {
  readonly bodyKo: string;
  readonly bodyEn: string;
  /** Which of the two code-rendered things hangs off this sentence, or nothing. */
  readonly attachment: NoticeAttachment | null;
}

/**
 * Every list present, with an empty array for one nobody has written a sentence
 * for.
 *
 * A full record rather than a sparse map, for the reason PresetListing is one:
 * the admin page renders the empty lists too, and a list that only appeared
 * once it held a line would be a list nobody could write the first line for.
 */
export type NoticeListing = Readonly<Record<NoticeListKey, readonly NoticeLine[]>>;

interface NoticeRow {
  list_key: string;
  body_ko: string;
  body_en: string;
  attachment: string | null;
}

const SELECT_LINES = `
  SELECT list_key, body_ko, body_en, attachment
    FROM notice_lines`;

const storedAttachmentSchema = z.enum(NOTICE_ATTACHMENTS).nullable();

/** Both stored vocabularies are parsed rather than cast, which is presetFrom's move in step-presets.ts. */
function lineFrom(row: NoticeRow): NoticeLine {
  return {
    bodyKo: row.body_ko,
    bodyEn: row.body_en,
    attachment: storedAttachmentSchema.parse(row.attachment),
  };
}

function linesOf(db: Database.Database, listKey: NoticeListKey): readonly NoticeLine[] {
  const rows = db
    .prepare(`${SELECT_LINES} WHERE list_key = ? ORDER BY position`)
    .all(listKey) as NoticeRow[];
  return rows.map(lineFrom);
}

/**
 * Every list, each in its stored order.
 *
 * It takes no caller. The one page that reads it is already behind
 * requireActive and nothing here is filtered by who is asking: the notices are
 * the lab's procedure and every signed-in designer reads the same ones.
 */
export function readNotices(): NoticeListing {
  const rows = getDb()
    .prepare(`${SELECT_LINES} ORDER BY list_key, position`)
    .all() as NoticeRow[];

  const listing = Object.fromEntries(NOTICE_LIST_KEYS.map((key) => [key, [] as NoticeLine[]])) as Record<
    NoticeListKey,
    NoticeLine[]
  >;
  // The list key is parsed rather than cast, which is group()'s move in
  // step-presets.ts: a row naming a list this build has never heard of fails
  // here, at the module boundary, rather than reaching a page that cannot draw
  // it. The column's CHECK is what keeps one from being written at all.
  for (const row of rows) listing[noticeListKeySchema.parse(row.list_key)].push(lineFrom(row));
  return listing;
}

/**
 * The rules zod never sees, because every one of them depends on the list and
 * the list arrives as a path segment while the lines arrive in the body.
 *
 * noticeListProblem is the only statement of them and the editor's form asks it
 * the same question before it sends, so the two cannot drift. Here it becomes
 * invalid_input like every other refusal on this route, which is what keeps the
 * admin reading one sentence whichever rule they broke.
 */
function checkStorable(listKey: NoticeListKey, lines: readonly NoticeLine[]): void {
  const problem = noticeListProblem(listKey, lines);
  if (problem !== null) throw new AccountError("invalid_input", { listKey, problem });
}

/**
 * Replaces one list's entire ordered content.
 *
 * DELETE THEN INSERT IN ONE TRANSACTION, which is what makes the write
 * idempotent: the array index is the stored position, so sending the same body
 * twice leaves the same rows and a reorder is the same call as an edit. There is
 * nothing here for a second press to double.
 *
 * The audit row carries the whole list on both sides rather than a count,
 * because audit_log is the only record of what this page used to say. 0028
 * deliberately gave the table no updated_at for that reason.
 */
export function replaceNoticeLines(
  editor: NoticeEditorCaller,
  listKey: NoticeListKey,
  lines: readonly NoticeLine[],
): readonly NoticeLine[] {
  checkStorable(listKey, lines);

  const db = getDb();
  const insert = db.prepare(
    `INSERT INTO notice_lines (list_key, position, body_ko, body_en, attachment)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const replace = db.transaction(() => {
    const before = linesOf(db, listKey);
    db.prepare("DELETE FROM notice_lines WHERE list_key = ?").run(listKey);
    lines.forEach((line, position) => {
      insert.run(listKey, position, line.bodyKo, line.bodyEn, line.attachment);
    });
    recordNoticeAudit(db, { kind: "user", userId: editor.userId }, { listKey, before, after: lines });
  });
  replace();

  return linesOf(db, listKey);
}
