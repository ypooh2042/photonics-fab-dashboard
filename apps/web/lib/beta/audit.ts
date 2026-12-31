import type Database from "better-sqlite3";
import type { AccountStatus, StatusCommand } from "./account-state";
import type { UserId, Username } from "./ids";
import type { SlotStepType } from "./slot-step-types";

/**
 * Appends to the existing audit_log table with a real actor. lib/audit.ts stays
 * frozen with its call sites and its literal 'admin' actor until the unit that
 * rewrites the admin surface deletes it.
 *
 * Actor namespacing, so the two eras stay distinguishable in the table forever:
 *   user:<id>              a request made by an account
 *   script:admin_account   the admin shell script
 *   admin                  unprefixed, a legacy row from lib/audit.ts
 */
export type AuditActor =
  | { readonly kind: "user"; readonly userId: UserId }
  | { readonly kind: "script"; readonly name: string };

/**
 * A closed set of non-secret payload shapes. A temporary password cannot be
 * recorded because no variant has a field that would hold one.
 */
export type AccountAuditEvent =
  | { readonly action: "account.signup"; readonly userId: UserId; readonly username: Username }
  | {
      readonly action: "account.command";
      readonly userId: UserId;
      readonly command: StatusCommand["type"];
      readonly from: AccountStatus;
      readonly to: AccountStatus;
      readonly note?: string | null;
    }
  /**
   * A declined signup. Carries the person rather than only their id, because
   * the row it points at is gone by the time this is written and the trail has
   * to read as somebody rather than as a dangling number.
   */
  | {
      readonly action: "account.declined";
      readonly userId: UserId;
      readonly username: Username;
      readonly displayName: string;
      /** Recorded beside the primary name rather than resolved against a language, because a trail has no reader's language. */
      readonly displayNameEn: string | null;
      readonly email: string;
    }
  | { readonly action: "account.password_set"; readonly userId: UserId }
  | { readonly action: "account.login"; readonly userId: UserId }
  | {
      readonly action: "slot_operator.grant_changed";
      readonly userId: UserId;
      readonly granted: boolean;
    }
  /**
   * The lab naming somebody as the 담당자 of one machine, or taking it back.
   * Its own action rather than a second shape of slot_operator.grant_changed,
   * because reading the trail later has to be able to tell a capability from a
   * contact without knowing which fields each one carried.
   */
  | {
      readonly action: "equipment_owner.changed";
      readonly userId: UserId;
      readonly stepType: SlotStepType;
      readonly named: boolean;
    }
  | {
      readonly action: "admin.office_assigned";
      readonly fromUserId: UserId | null;
      readonly toUserId: UserId;
    };

function actorString(actor: AuditActor): string {
  return actor.kind === "user" ? `user:${actor.userId}` : `script:${actor.name}`;
}

function subjectOf(event: AccountAuditEvent): UserId {
  return event.action === "admin.office_assigned" ? event.toUserId : event.userId;
}

/**
 * Unit 87: the admin rewriting one of the four lists on 의뢰 시 유의사항.
 *
 * Its own function rather than a variant of AccountAuditEvent, because every
 * shape in that union is a thing done to a person: recordAudit writes
 * entity_type 'users' and an entity_id that is always a user. A notice list is
 * neither, and widening subjectOf to return "sometimes nothing" would make
 * every account row's trail depend on a branch no account event takes.
 *
 * It carries the whole list on both sides. notice_lines deliberately has no
 * updated_at, so this row is the only record of what the page used to say, and
 * a count would not be one.
 *
 * The list key is inside both payloads rather than in entity_id, which is an
 * INTEGER column and has no honest value for a list named by a word.
 */
export interface NoticeAuditEvent {
  readonly listKey: string;
  readonly before: readonly unknown[];
  readonly after: readonly unknown[];
}

export function recordNoticeAudit(
  db: Database.Database,
  actor: AuditActor,
  event: NoticeAuditEvent,
): void {
  db.prepare(
    `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json)
     VALUES (?, 'notice_lines.replaced', 'notice_lines', NULL, ?, ?)`,
  ).run(
    actorString(actor),
    JSON.stringify({ listKey: event.listKey, lines: event.before }),
    JSON.stringify({ listKey: event.listKey, lines: event.after }),
  );
}

/**
 * Unit 150: the site admin changing when one of the lab's standing runs goes out.
 *
 * ITS OWN FUNCTION FOR recordNoticeAudit'S REASON, which is the same reason
 * again. Every shape in AccountAuditEvent is a thing done to a person, and
 * recordAudit writes entity_type 'users' with an entity_id that is always a
 * user. A standing run is neither.
 *
 * WHICH RUN IS IN THE PAYLOAD AND entity_id IS NULL, AND THAT IS NOT AN
 * OVERSIGHT. A reader of this trail wants to filter by run and the key is only
 * inside the JSON, which is the one thing about this row that is awkward.
 * `entity_id` is declared INTEGER in db/schema.sql and a run is named by a word,
 * so the two ways to fill it are both worse than leaving it empty: a schema
 * change for one row's convenience, or text in an integer column, which is the
 * exact sloppiness 0040's own `typeof` clauses were written against and which
 * would leave this module writing two kinds of row into one column.
 * recordNoticeAudit above decided the same thing for the same column and a list
 * named by a word, so filling one of the two would make the two rows this file
 * writes disagree about what `entity_id` means.
 * slot-timetable-commands.test.ts pins the null and reads the column's declared
 * type, so a later migration that makes it text is told to come back here.
 *
 * WHY THIS WRITE IS AUDITED AT ALL, where most of this surface is not. It
 * changes which days the lab offers its equipment on, for every designer, for
 * every occurrence from here on, and one form press does it. 0040 deliberately
 * carries no updated_at, following 0028's call about notice_lines, so this row
 * is the only record of what a run used to go out on. The notices got a row for
 * a weaker reason than this one: editing a sentence.
 *
 * It carries the whole schedule on both sides rather than the fields that
 * changed, because a trail that said `every_weeks: 2 -> 1` would not say which
 * weekday the run was on while that was true.
 */
export interface TimetableAuditEvent {
  readonly timetable: string;
  readonly before: unknown;
  readonly after: unknown;
}

export function recordTimetableAudit(
  db: Database.Database,
  actor: AuditActor,
  event: TimetableAuditEvent,
): void {
  db.prepare(
    `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json)
     VALUES (?, 'slot_timetable.rescheduled', 'slot_timetable_schedules', NULL, ?, ?)`,
  ).run(
    actorString(actor),
    JSON.stringify({ timetable: event.timetable, schedule: event.before }),
    JSON.stringify({ timetable: event.timetable, schedule: event.after }),
  );
}

/**
 * The site admin stopping or starting one standing run's placement. The row above
 * in every respect but its action, so a trail filtered on reschedules does not
 * fill with switches. The payload is the state and not the schedule, which a stop
 * leaves alone.
 *
 * A STOP ALSO NAMES THE SLOTS IT CLOSED, on this row and not one row each. Nothing
 * reopens a slot, and a slot's own `closed_at` does not say what closed it. An
 * empty list is a stop that found nothing to close; a restart closes nothing and
 * carries no list.
 */
export interface TimetablePlacementAuditEvent {
  readonly timetable: string;
  readonly before: boolean;
  readonly after: boolean;
  readonly closedSlotIds: readonly number[];
}

export function recordTimetablePlacementAudit(
  db: Database.Database,
  actor: AuditActor,
  event: TimetablePlacementAuditEvent,
): void {
  db.prepare(
    `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json)
     VALUES (?, 'slot_timetable.placement_set', 'slot_timetable_schedules', NULL, ?, ?)`,
  ).run(
    actorString(actor),
    JSON.stringify({ timetable: event.timetable, placing: event.before }),
    JSON.stringify({
      timetable: event.timetable,
      placing: event.after,
      ...(event.after ? {} : { closedSlotIds: event.closedSlotIds }),
    }),
  );
}

/**
 * A designer letting other people read one flow, or taking it back. No other
 * write to a flow is recorded; this one is because it lets somebody in.
 *
 * The token is left out, so reading this table opens nothing. entity_id is the
 * chip, whose number SQLite may give to another one after a delete, so a row is
 * read together with its time.
 */
export interface FlowShareAuditEvent {
  readonly chipId: number;
  readonly change: "created" | "stopped";
  readonly expiresAt: string;
}

export function recordFlowShareAudit(
  db: Database.Database,
  actor: AuditActor,
  event: FlowShareAuditEvent,
): void {
  db.prepare(
    `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json)
     VALUES (?, ?, 'chips', ?, NULL, ?)`,
  ).run(
    actorString(actor),
    `flow_share.${event.change}`,
    event.chipId,
    JSON.stringify({ expiresAt: event.expiresAt }),
  );
}

/**
 * Somebody changing the process catalog: an item, a recipe or a unit.
 *
 * Several people edit it since the operators were let in, and the row itself has
 * no updated_at, so this is the only record of who wrote what is there now. Both
 * sides are the whole entry with its catalog and its names, because entity_id
 * leads to no row once the entry is erased. catalog-entry-state.ts builds them.
 *
 * It is also what keeps a number from being used twice: catalog-ids.ts reads the
 * erased entries' ids and the replaced pictures' off these rows, so they may not
 * be pruned.
 */
export type CatalogAuditAction =
  | "catalog_entry.added"
  | "catalog_entry.revived"
  | "catalog_entry.edited"
  | "catalog_entry.archived"
  | "catalog_entry.erased"
  | "catalog_entry.pictured";

/** The entity_type those rows carry, named once for the writer and for catalog-history.ts. */
export const CATALOG_AUDIT_ENTITY = "step_catalog_options";

export interface CatalogAuditEvent {
  readonly action: CatalogAuditAction;
  readonly entryId: number;
  readonly before: Readonly<Record<string, unknown>> | null;
  readonly after: Readonly<Record<string, unknown>> | null;
}

export function recordCatalogAudit(
  db: Database.Database,
  actor: AuditActor,
  event: CatalogAuditEvent,
): void {
  db.prepare(
    `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    actorString(actor),
    event.action,
    CATALOG_AUDIT_ENTITY,
    event.entryId,
    event.before === null ? null : JSON.stringify(event.before),
    event.after === null ? null : JSON.stringify(event.after),
  );
}

export function recordAudit(db: Database.Database, actor: AuditActor, event: AccountAuditEvent): void {
  const { action, ...payload } = event;
  db.prepare(
    `INSERT INTO audit_log (actor, action, entity_type, entity_id, before_json, after_json)
     VALUES (?, ?, 'users', ?, NULL, ?)`,
  ).run(actorString(actor), action, subjectOf(event), JSON.stringify(payload));
}
