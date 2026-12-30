import { randomBytes } from "node:crypto";
import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import type { Lang } from "@/lib/i18n";
import { recordFlowShareAudit } from "./audit";
import { AccountError } from "./errors";
import { flowReadoutOf, substrateNameOf, type StepText } from "./flow-readout";
import {
  assertChipSeen,
  chipIdSchema,
  readChipFlowAsReader,
  type ChipFlow,
  type ChipId,
  type ChipSeen,
} from "./flows";
import { FLOW_SHARE_DAYS, type FlowShareView } from "./flow-shares-link";
import type { UserId } from "./ids";
import { formatLabTime } from "./lab-time";
import { layoutAsReader, type SharedLayout } from "./layouts";
import type { PersonNames } from "./person-name";
import type { ActiveCaller } from "./session";
import { findPreviewFileAsReader, type LayoutFile } from "./storage";

/**
 * The only module that writes flow_shares, and the only one that makes a
 * `FlowReader`. 0078 holds what the row is and why. One reader is elsewhere:
 * listChips in flows.ts asks whether each row of 내 공정 has a link that opens.
 *
 * A link has two states and no third: it opens, or it does not. Which of the
 * reasons it does not open for is never said, so every reader here answers null
 * for a token nobody made, one that ran out, one that was stopped and one whose
 * flow or whose owner's account is gone.
 */

declare const flowReaderBrand: unique symbol;

/**
 * Proof that a live link to one flow was presented, in the shape of
 * `SlotRunner`: it names its subject, and the readers that take it have nothing
 * else to ask. Branded, so `underLink` is its only producer.
 */
export interface FlowReader {
  readonly [flowReaderBrand]: true;
  readonly chipId: ChipId;
}

const TOKEN_BYTES = 32;

/** What `randomBytes(TOKEN_BYTES).toString("base64url")` spells. */
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/** SQLite's clock on both sides of the comparison, as user_sessions does it. */
const LIVE = "expires_at > datetime('now')";

interface ShareRow {
  token: string;
  expires_at: string;
}

function viewOf(row: ShareRow): FlowShareView {
  return { token: row.token, endsAt: formatLabTime(row.expires_at) };
}

function liveShareOf(db: Database.Database, chipId: ChipId): ShareRow | undefined {
  return db
    .prepare(`SELECT token, expires_at FROM flow_shares WHERE chip_id = ? AND ${LIVE}`)
    .get(chipId) as ShareRow | undefined;
}

/** The link a flow has right now, for its owner. 공유 asks as it opens, because the page may be hours old. */
export function readOwnShare(caller: ActiveCaller, seen: ChipSeen): FlowShareView | null {
  const db = getDb();
  return db.transaction((): FlowShareView | null => {
    assertChipSeen(db, caller, seen);
    const row = liveShareOf(db, seen.chipId);
    return row === undefined ? null : viewOf(row);
  })();
}

/**
 * The flow's link, made if it has none that opens. A second press, or two at
 * once, answers with the link the first one made, and its month does not start
 * again.
 */
export function shareFlow(caller: ActiveCaller, seen: ChipSeen): FlowShareView {
  const db = getDb();
  const { chipId } = seen;
  const apply = db.transaction((): FlowShareView => {
    assertChipSeen(db, caller, seen);
    const held = liveShareOf(db, chipId);
    if (held !== undefined) return viewOf(held);
    const made = db
      .prepare(
        `INSERT INTO flow_shares (chip_id, token, created_at, expires_at)
         VALUES (?, ?, datetime('now'), datetime('now', ?))
         ON CONFLICT (chip_id) DO UPDATE
           SET token = excluded.token, created_at = excluded.created_at, expires_at = excluded.expires_at
         RETURNING token, expires_at`,
      )
      .get(chipId, randomBytes(TOKEN_BYTES).toString("base64url"), `+${FLOW_SHARE_DAYS} days`) as ShareRow;
    recordFlowShareAudit(db, { kind: "user", userId: caller.userId }, {
      chipId,
      change: "created",
      expiresAt: made.expires_at,
    });
    return viewOf(made);
  });
  return apply.immediate();
}

/**
 * 공유 중단, for the link whose token the page was showing.
 *
 * A page left open while the link was stopped and made again elsewhere shows the
 * old one, and its press would shut a link the designer has only just sent out.
 * So another live link is left alone and the press refused. Where none is live
 * the one shown is already shut, which is what was asked for.
 */
export function stopSharingFlow(caller: ActiveCaller, seen: ChipSeen, token: string): void {
  const db = getDb();
  const { chipId } = seen;
  const apply = db.transaction(() => {
    assertChipSeen(db, caller, seen);
    const live = liveShareOf(db, chipId);
    if (live === undefined) return;
    if (live.token !== token) throw new AccountError("stale_state");
    db.prepare("DELETE FROM flow_shares WHERE chip_id = ?").run(chipId);
    recordFlowShareAudit(db, { kind: "user", userId: caller.userId }, {
      chipId,
      change: "stopped",
      expiresAt: live.expires_at,
    });
  });
  apply.immediate();
}

/**
 * Shuts every link this person made, for retireAccount to run inside its own
 * transaction: the flows stay as the lab's record, and nobody else can press
 * 공유 중단 on them. Not recorded as stopped, because the retirement is the row
 * that says why. A suspended account keeps its links, since it may come back.
 */
export function deleteSharesOf(db: Database.Database, ownerUserId: UserId): void {
  db.prepare("DELETE FROM flow_shares WHERE chip_id IN (SELECT id FROM chips WHERE owner_user_id = ?)").run(ownerUserId);
}

const chipSeenShape = { chipId: chipIdSchema, createdAt: z.string().max(64) };

/** `read` writes nothing. It is here because a page already open cannot ask a server component again. */
export const flowShareCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("read"), ...chipSeenShape }),
  z.object({ type: z.literal("share"), ...chipSeenShape }),
  z.object({ type: z.literal("stop"), ...chipSeenShape, token: tokenSchema }),
]);

export type FlowShareCommand = z.infer<typeof flowShareCommandSchema>;

/** Answers with the link the flow has afterwards. */
export function runFlowShareCommand(
  caller: ActiveCaller,
  command: FlowShareCommand,
): { readonly share: FlowShareView | null } {
  switch (command.type) {
    case "read":
      return { share: readOwnShare(caller, command) };
    case "share":
      return { share: shareFlow(caller, command) };
    case "stop":
      stopSharingFlow(caller, command, command.token);
      return { share: null };
  }
}

/**
 * Runs `read` on the flow this token opens, or answers null where it opens none.
 * The one place that is asked.
 *
 * ONE READ TRANSACTION AROUND THE QUESTION AND EVERYTHING READ BECAUSE OF THE
 * ANSWER. A script, or a second server, can stop the link or delete the flow
 * between two statements, and chips.id is given out again, so a proof carried
 * past the moment it was checked could name somebody else's flow. `read`
 * therefore has to return what the page needs and not something to look up later.
 *
 * It takes an ActiveCaller because a link is not enough by itself: `로그인도 해야
 * 볼 수 있음`. Any approved account will do, the flow's owner included.
 */
function underLink<T>(_caller: ActiveCaller, token: string, read: (reader: FlowReader) => T): T | null {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return null;
  const db = getDb();
  return db.transaction((): T | null => {
    const row = db.prepare(`SELECT chip_id FROM flow_shares WHERE token = ? AND ${LIVE}`).get(parsed.data) as
      | { chip_id: number }
      | undefined;
    return row === undefined ? null : read({ chipId: row.chip_id as ChipId } as FlowReader);
  })();
}

export interface SharedFlow {
  readonly flow: ChipFlow;
  /** Every step in words, in the reader's language. */
  readonly readout: readonly StepText[];
  readonly substrate: string | null;
  readonly owner: PersonNames;
  readonly layout: SharedLayout | null;
  readonly endsAt: string;
}

/** Everything the link's page prints, as the flow stands now, or null for a link that does not open. */
export function readSharedFlow(caller: ActiveCaller, token: string, lang: Lang): SharedFlow | null {
  return underLink(caller, token, (reader) => {
    const { expires_at, display_name, display_name_en } = getDb()
      .prepare(
        `SELECT s.expires_at, u.display_name, u.display_name_en
           FROM flow_shares s JOIN chips c ON c.id = s.chip_id JOIN users u ON u.id = c.owner_user_id
          WHERE s.chip_id = ?`,
      )
      .get(reader.chipId) as { expires_at: string; display_name: string; display_name_en: string | null };
    const { flow, substrate } = readChipFlowAsReader(reader);
    return {
      flow,
      // The page sends these to the browser as they are, so the row's id stays here.
      readout: flowReadoutOf(flow, lang).map(({ position, process, done, planned, measured, etchLine, note }) => ({
        position,
        process,
        done,
        planned,
        measured,
        etchLine,
        note,
      })),
      substrate: substrateNameOf(flow, substrate, lang),
      owner: { displayName: display_name, displayNameEn: display_name_en },
      layout: layoutAsReader(reader),
      endsAt: formatLabTime(expires_at),
    };
  });
}

/** The picture of the layout the link's flow is drawn from, and never another file. */
export function readSharedPreview(caller: ActiveCaller, token: string): LayoutFile | null {
  return underLink(caller, token, (reader) => findPreviewFileAsReader(getDb(), reader));
}
