import type Database from "better-sqlite3";
import type { UserId } from "./ids";
import type { PersonNames } from "./person-name";
import { SLOT_STEP_TYPES, type SlotStepType } from "./slot-step-types";

/**
 * The only module that issues SQL against equipment_owners, the lab's 담당자
 * per machine.
 *
 * IT CONFERS NO AUTHORITY, AND THE SHAPE OF THIS FILE IS HALF OF WHY. Nothing
 * here is read by session.ts, no function returns a branded caller, and no
 * function answers a may-this-person question. What a row says is that the site
 * admin named somebody as the person to contact about one machine; who may open
 * or edit a 공정 슬롯 is slot_operator_grants and nothing else.
 * equipment-owners.test.ts holds that as a check rather than as this paragraph.
 *
 * No `getDb` import, deliberately, for the reason slot-step-types.ts gives:
 * the slot form is a client component and has to be able to import the pure
 * half below. Every reader here takes its database as a parameter, so nothing
 * in this file pulls better-sqlite3 into a browser bundle.
 */

/**
 * Somebody the lab has named for at least one machine.
 *
 * NO ADDRESS, DELIBERATELY. This list exists so a form can offer names, and it
 * is handed to a client component, which means every row of it reaches the
 * browser of every signed-in reader of the slots page. A slot's own 담당자
 * carries an address because that address is on the card the reader is looking
 * at; the roster would be carrying one for everybody the lab has ever named,
 * to nobody's screen. `SlotInCharge` in lib/beta/slots.ts is the shape that has
 * the address, and it is read per slot through the join that renders it.
 */
export interface EquipmentOwner extends PersonNames {
  readonly userId: UserId;
  /** What they are named for, in SLOT_STEP_TYPES order. Never empty for a row this module returns. */
  readonly equipment: readonly SlotStepType[];
}

interface OwnerRow {
  user_id: number;
  display_name: string;
  display_name_en: string | null;
  step_type: string;
}

/**
 * Everybody the lab has named, with what each one is named for.
 *
 * ONE READ, AND EVERY OTHER QUESTION IS PURE OVER ITS RESULT. The account
 * roster wants it per person, the slot form wants it per machine and the write
 * boundary wants to know whether one id is in it, and all three are the same
 * list seen from three sides.
 *
 * Retired accounts are excluded, and this is not the attribution join 0002
 * governs. 0002's rule is that a join naming who did something must not filter
 * on status, because a retired operator keeps their name on the work. This asks
 * the opposite question, which is who the lab can name today, and retirement
 * clears these rows in the same transaction that clears the capability grant,
 * so the filter is a second lock on a door that is already shut.
 */
export function listEquipmentOwners(db: Database.Database): readonly EquipmentOwner[] {
  const rows = db
    .prepare(
      `SELECT e.user_id, e.step_type, u.display_name, u.display_name_en
         FROM equipment_owners e
         JOIN users u ON u.id = e.user_id
        WHERE u.status <> 'deleted'
        ORDER BY u.display_name, u.id`,
    )
    .all() as OwnerRow[];

  const byUser = new Map<number, EquipmentOwner>();
  for (const row of rows) {
    const held = byUser.get(row.user_id);
    const equipment = [...(held?.equipment ?? []), row.step_type as SlotStepType].sort(
      (left, right) => SLOT_STEP_TYPES.indexOf(left) - SLOT_STEP_TYPES.indexOf(right),
    );
    byUser.set(row.user_id, {
      userId: row.user_id as UserId,
      displayName: row.display_name,
      displayNameEn: row.display_name_en,
      equipment,
    });
  }
  return [...byUser.values()];
}

/**
 * Names somebody for one machine. The sole-owner rule is 0024's partial unique
 * index and this statement does not restate it: a second oxide owner fails
 * here, which is what the caller's own check turns into a sentence before it
 * ever gets this far.
 */
export function nameEquipmentOwner(
  db: Database.Database,
  stepType: SlotStepType,
  userId: UserId,
  namedBy: UserId,
): void {
  db.prepare("INSERT INTO equipment_owners (step_type, user_id, named_by) VALUES (?, ?, ?)").run(
    stepType,
    userId,
    namedBy,
  );
}

export function clearEquipmentOwner(db: Database.Database, stepType: SlotStepType, userId: UserId): void {
  db.prepare("DELETE FROM equipment_owners WHERE step_type = ? AND user_id = ?").run(stepType, userId);
}

/**
 * Drops every machine a retiring account was named for, beside the capability
 * grant that goes with it. A retired person keeps their name on the slots they
 * were already named on, which is attribution; what they stop being is the
 * person a designer should write to about a machine.
 */
export function clearEquipmentOwnerships(db: Database.Database, userId: UserId): void {
  db.prepare("DELETE FROM equipment_owners WHERE user_id = ?").run(userId);
}

/** What one person is named for. Pure, over a list already read. */
export function equipmentOf(owners: readonly EquipmentOwner[], userId: UserId): readonly SlotStepType[] {
  return owners.find((owner) => owner.userId === userId)?.equipment ?? [];
}

/** Who is named for one machine, in the order the read returned. Pure. */
export function ownersFor(
  owners: readonly EquipmentOwner[],
  stepType: SlotStepType,
): readonly EquipmentOwner[] {
  return owners.filter((owner) => owner.equipment.includes(stepType));
}

/**
 * Who a new slot of this kind names by default.
 *
 * `자동으로 담당자는 Oxide 증착 담당자를 지정하면 됨.` A machine with one 담당자
 * has one answer and the form opens with it filled in. A machine with two has
 * two answers, so it has no default and the slot opens with nobody named, which
 * is a state the card says out loud rather than a blank that reads as a bug.
 *
 * IT COUNTS THE NAMES AND DOES NOT ASK THE CARDINALITY RULE, AND THAT IS THE
 * WHOLE OF UNIT 203. `이빔 공정의 경우는 여러 명 지정이 가능` says the lab MAY
 * name several people for the e-beam, which is a rule about what the admin is
 * allowed to write. It is not a statement about what the roster holds today, and
 * reading it as one made every placed e-beam window open with nobody named while
 * exactly one person stood behind that machine. A single name is a single answer
 * whichever rule let it be written, so the one case `several` has to decline is
 * the one where a second name actually exists. The moment the admin names a
 * second e-beam 담당자 this answers null again, with no code change.
 *
 * On a `sole` machine the count can only be nought or one, because 0024's
 * partial unique index refuses the second row, so this says exactly what the
 * old `owners === "sole"` test said there.
 *
 * Pure and exported rather than inlined into the form, because the unit that
 * lays the recurring Friday and Tuesday slots down has to name the same person
 * the form would have.
 */
export function defaultInChargeFor(
  owners: readonly EquipmentOwner[],
  stepType: SlotStepType,
): UserId | null {
  const named = ownersFor(owners, stepType);
  return named.length === 1 ? named[0].userId : null;
}
