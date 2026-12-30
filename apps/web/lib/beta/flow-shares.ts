import { randomBytes } from "node:crypto";
import type Database from "better-sqlite3";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { recordFlowShareAudit } from "./audit";
import {
  assertOwnChip,
  chipIdSchema,
  readChipFlowAsReader,
  type ChipFlow,
  type ChipId,
} from "./flows";
import { FLOW_SHARE_DAYS, type FlowShareView } from "./flow-shares-link";
import { formatLabTime } from "./lab-time";
import { layoutAsReader, type SharedLayout } from "./layouts";
import type { PersonNames } from "./person-name";
import type { ActiveCaller } from "./session";
import type { MaterialChoice } from "./step-registry";
import { findPreviewFileAsReader, type LayoutFile } from "./storage";

/**
 * The only module that writes flow_shares, and the only one that makes a
 * `FlowReader`. 0078 holds what the row is and why. One reader is elsewhere:
 * listChips in flows.ts asks whether each row of 내 공정 has a link that opens.
 *
 * A link has two states and no third: it opens, or it does not. Which of the
 * reasons it does not open for is never said, so every reader here answers null
 * for a token nobody made, one that ran out, one that was stopped and one whose
 * flow is gone.
 */

declare const flowReaderBrand: unique symbol;

/**
 * Proof that a live link to one flow was presented, in the shape of
 * `SlotRunner`: it names its subject, and the readers that take it have nothing
 * else to ask. Branded, so `asFlowReader` is its only producer.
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

/** The link a flow has right now, for its owner. */
export function readOwnShare(caller: ActiveCaller, chipId: ChipId): FlowShareView | null {
  const db = getDb();
  assertOwnChip(db, caller, chipId);
  const row = liveShareOf(db, chipId);
  return row === undefined ? null : viewOf(row);
}

/**
 * The flow's link, made if it has none that opens. A second press, or two at
 * once, answers with the link the first one made, and its month does not start
 * again.
 */
export function shareFlow(caller: ActiveCaller, chipId: ChipId): FlowShareView {
  const db = getDb();
  const apply = db.transaction((): FlowShareView => {
    assertOwnChip(db, caller, chipId);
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
 * 공유 중단. The flow has no link afterwards, whichever one the page was showing.
 * A flow with none is left as it is, and only a link that still opened is
 * recorded as stopped.
 */
export function stopSharingFlow(caller: ActiveCaller, chipId: ChipId): void {
  const db = getDb();
  const apply = db.transaction(() => {
    assertOwnChip(db, caller, chipId);
    const live = liveShareOf(db, chipId);
    db.prepare("DELETE FROM flow_shares WHERE chip_id = ?").run(chipId);
    if (live === undefined) return;
    recordFlowShareAudit(db, { kind: "user", userId: caller.userId }, {
      chipId,
      change: "stopped",
      expiresAt: live.expires_at,
    });
  });
  apply.immediate();
}

export const flowShareCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("share"), chipId: chipIdSchema }),
  z.object({ type: z.literal("stop"), chipId: chipIdSchema }),
]);

export type FlowShareCommand = z.infer<typeof flowShareCommandSchema>;

/** Answers with the link the flow has afterwards. */
export function runFlowShareCommand(
  caller: ActiveCaller,
  command: FlowShareCommand,
): { readonly share: FlowShareView | null } {
  switch (command.type) {
    case "share":
      return { share: shareFlow(caller, command.chipId) };
    case "stop":
      stopSharingFlow(caller, command.chipId);
      return { share: null };
  }
}

/**
 * Whether this token opens a flow. The one place that is asked.
 *
 * It takes an ActiveCaller because a link is not enough by itself: `로그인도 해야
 * 볼 수 있음`. Any approved account will do, the flow's owner included.
 */
export function asFlowReader(_caller: ActiveCaller, token: string): FlowReader | null {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return null;
  const row = getDb()
    .prepare(`SELECT chip_id FROM flow_shares WHERE token = ? AND ${LIVE}`)
    .get(parsed.data) as { chip_id: number } | undefined;
  return row === undefined ? null : ({ chipId: row.chip_id as ChipId } as FlowReader);
}

export interface SharedFlow {
  readonly flow: ChipFlow;
  /** What the chip was started on. The flow's own 칩 준비 may say otherwise. */
  readonly substrate: MaterialChoice | null;
  readonly owner: PersonNames;
  readonly layout: SharedLayout | null;
  readonly endsAt: string;
}

/** Everything the link's page prints, as the flow stands now, or null for a link that does not open. */
export function readSharedFlow(caller: ActiveCaller, token: string): SharedFlow | null {
  const reader = asFlowReader(caller, token);
  if (reader === null) return null;
  const { expires_at, display_name, display_name_en } = getDb()
    .prepare(
      `SELECT s.expires_at, u.display_name, u.display_name_en
         FROM flow_shares s JOIN chips c ON c.id = s.chip_id JOIN users u ON u.id = c.owner_user_id
        WHERE s.chip_id = ?`,
    )
    .get(reader.chipId) as { expires_at: string; display_name: string; display_name_en: string | null };
  return {
    ...readChipFlowAsReader(reader),
    owner: { displayName: display_name, displayNameEn: display_name_en },
    layout: layoutAsReader(reader),
    endsAt: formatLabTime(expires_at),
  };
}

/** The picture of the layout the link's flow is drawn from, and never another file. */
export function readSharedPreview(caller: ActiveCaller, token: string): LayoutFile | null {
  const reader = asFlowReader(caller, token);
  return reader === null ? null : findPreviewFileAsReader(getDb(), reader);
}
