import type { CatalogOptionId } from "./step-registry";

/**
 * The two states a catalog entry can be in, and what the commands on it do.
 *
 * A row is **listed** or **archived**, and nothing else. Listed means it is on
 * the process manager's list and a designer may pick it. Archived means it is
 * on neither list and only a stored step or condition still names it, which is
 * what keeps the lab's process history readable after the lab stops offering
 * something. The column behind that is retired_at.
 *
 * 0005 wrote the rule as "an option is retired, never deleted", and this
 * narrows it rather than overturning it. The thing that must never go is a name
 * some step was run with, and an entry nothing ever named is not that: nothing
 * can lose meaning by its row going, because nothing points at it.
 *
 * A deletion therefore has two outcomes rather than one, decided by whether
 * anything names the entry: a name nobody used leaves nothing behind, and a
 * name a step used leaves the record and the row. The same word reaches the
 * manager either way, which is the whole of the owner's instruction.
 *
 * Coming back is the subtle half. Re-registering a name an archived entry holds
 * revives that row rather than making a second one, so the steps recorded
 * before the archiving and the steps recorded after point at one id and "which
 * runs used this" keeps having one answer. The rule is the name, so the name is
 * what this module models.
 *
 * Pure, with no database import, so the revival rule can be tested without an
 * instance and the client can fold a name the same way the server does.
 */

/** The two names an entry carries, which is all the identity it has. */
export interface EntryName {
  readonly label: string;
  /** null when nobody gave this entry an English name, which reads as the primary name in English. */
  readonly labelEn: string | null;
}

const UPPERCASE = /[A-Z]/g;

/**
 * One name folded the way SQLite's NOCASE folds it, which is ASCII and nothing
 * else. toLowerCase folds every cased script, so a surface using it would
 * refuse pairs the live-uniqueness indexes accept and revive rows they would
 * have let coexist.
 */
function fold(name: string): string {
  return name.trim().replace(UPPERCASE, (letter) => letter.toLowerCase());
}

/**
 * The two keys an entry is indexed under, in the order the two indexes are
 * declared: the primary label, then the English name with the primary standing
 * in when nobody gave one.
 *
 * AN ORDERED PAIR AND NOT A SET, which is the whole of the rule. 0005 builds
 * two separate per-column indexes, so it compares one row's label against
 * another's label and one row's English name against another's English name,
 * and never a label against an English name. Flattening the pair into a set and
 * intersecting it also fires on the cross pairs, and the cost is not a stricter
 * uniqueness rule: it is a revival that brings back a row nothing collides
 * with. Measured on the shape that does it, `ZEP520A`/`ZEP` archived and
 * `ZEP520A-7`/`ZEP520A` registered: SQLite keeps those as two listed rows, and
 * a set intersection would have handed the second registration the first row,
 * renamed, with every step ever run under `ZEP520A` now reading `ZEP520A-7`.
 *
 * Deriving the revival rule from the same pair is what keeps "this name is
 * taken" and "this name brings that row back" from being two different
 * questions, which is the state in which a manager is told a name is taken by a
 * row nothing can show them.
 */
export function nameKeysOf(entry: EntryName): readonly [string, string] {
  return [fold(entry.label), fold(entry.labelEn ?? entry.label)];
}

/** Whether two entries in one catalog would read as the same thing to somebody picking between them. */
export function namesCollide(left: EntryName, right: EntryName): boolean {
  const [leftLabel, leftEnglish] = nameKeysOf(left);
  const [rightLabel, rightEnglish] = nameKeysOf(right);
  return leftLabel === rightLabel || leftEnglish === rightEnglish;
}

/** An archived row as the revival rule reads it. */
export interface ArchivedEntry extends EntryName {
  readonly id: CatalogOptionId;
  /** When it left the list. Two archived rows may hold one name, so this is what orders them. */
  readonly archivedAt: string;
}

/**
 * Which archived row a name brings back, or null for a name that is new here.
 *
 * The newest archiving wins, and the larger id breaks a tie inside one second.
 * Two archived rows can hold one name because the uniqueness indexes are
 * partial on the listed half, which is deliberate in 0005 and is what lets a
 * name be offered, archived, offered again and archived again. A rule that
 * picked the oldest would reach past every later history of that name to the
 * first one, so the manager would get a row whose steps are the ones nobody
 * has run in years.
 */
export function revivalTarget(
  archived: readonly ArchivedEntry[],
  name: EntryName,
): ArchivedEntry | null {
  const matches = archived.filter((entry) => namesCollide(entry, name));
  if (matches.length === 0) return null;
  return matches.reduce((newest, entry) =>
    entry.archivedAt > newest.archivedAt || (entry.archivedAt === newest.archivedAt && entry.id > newest.id)
      ? entry
      : newest,
  );
}

/**
 * What a delete did, which the page says out loud because the two outcomes mean
 * different things to the manager. An erased name is gone and can be added
 * fresh; an archived one is still carried by the steps that named it and comes
 * back under the same id if the lab offers it again.
 *
 * D21 PUT A SECOND THING ON THE ERASED ARM AND ON THAT ARM ONLY. Erasing a
 * resist takes its `developer_resists` rows with it, and `developersFor` reads
 * an empty pairing as "nobody has said", which is every resist. So a developer
 * that named only the erased resist stops being narrowed and reopens to the
 * whole list, silently: the row says so afterwards in the same words as a
 * developer nobody ever paired, and the manager who pressed the can was told
 * `<resist> · 삭제했습니다.` and nothing more.
 *
 * It is a list of names rather than a count, because the manager's next
 * question is which developer to go and re-pair.
 *
 * D194 IS THE SAME SENTENCE READ OFF A SECOND FAILURE, AND IT IS ON BOTH ARMS.
 * A developer can come out of a delete over-offered, which is D21, or offered
 * against nothing a designer can pick, which is this. The second one does not
 * belong to the archived arm: it happens whenever a developer is left with
 * pairings that all point at resists off the list, and an erase reaches that
 * state as readily as an archive does.
 *
 * TWO INDEPENDENT READERS BUILT THE ERASE CASE AND THIS TYPE USED TO DROP IT.
 * Developer D is paired with resist A, archived last month, and with resist B,
 * which nothing names. Erasing B cascades the (D,B) row away, D keeps (D,A), so
 * D is not unpaired and the old shape had nowhere to put it; the manager read
 * `B · 삭제했습니다.` and nothing more. Both readers ran the two queries against
 * the real column shapes and got `unpaired: []` with `stranded: [D]`.
 *
 * SO THE ERASED ARM CARRIES BOTH LISTS AND THEY ARE MADE DISJOINT HERE. Every
 * unpaired developer is also stranded by the query, because having no other
 * pairing implies having no other LISTED pairing. After the erase those two
 * states are opposite: an empty pairing is read as every resist and a
 * surviving all-archived pairing is read as none. A developer named in both
 * sentences would be the page saying both at once, so the subtraction belongs
 * where the arms are built rather than at the one call site that prints them.
 *
 * THE BEHAVIOUR IS RIGHT AND THE SILENCE IS NOT, which is the half this does
 * not change. A developer that develops only off-list resists is still offered
 * on every step that already names one of them, because the pairing still
 * matches it; what it has lost is new work. Reading an all-archived pairing as
 * "nobody has said" would reopen it to the whole list, which is precisely the
 * defect D21 named.
 *
 * BOTH OF EACH ENTRY'S NAMES, not the primary one. The page picks between them
 * by the reader's language, exactly as it does for the entry being deleted on
 * the same line, and a list of Korean labels inside an English sentence names
 * rows that page does not show under those names.
 */
export type DeleteOutcome =
  | {
      readonly kind: "erased";
      /** Developers the erase left with an empty pairing, so every resist now offers them. The offered list's own order. */
      readonly unpaired: readonly EntryName[];
      /** Developers the erase left paired only with resists off the list, so no listed resist offers them. Disjoint from `unpaired`. */
      readonly stranded: readonly EntryName[];
    }
  | {
      readonly kind: "archived";
      readonly referenceCount: number;
      /** Developers left paired only with resists off the list, so no listed resist offers them. The offered list's own order. */
      readonly stranded: readonly EntryName[];
    };

/**
 * ONE OBJECT AND NOT THREE POSITIONS, because the last two arguments were
 * adjacent lists of one type and a swap compiled. A reader found it and worked
 * out that only the second of the three tests would have caught one, since the
 * commonest case returns the same developer from both queries.
 */
export function deleteOutcomeFor({
  referenceCount,
  unpaired,
  stranded,
}: {
  readonly referenceCount: number;
  readonly unpaired: readonly EntryName[];
  /** Every developer with no listed resist left in its pairing, which includes every unpaired one. */
  readonly stranded: readonly EntryName[];
}): DeleteOutcome {
  if (referenceCount > 0) return { kind: "archived", referenceCount, stranded };
  // Keyed on both names and not on the primary one. Two listed developers
  // cannot share a primary name, but an entry is its pair of names everywhere
  // else in this file and a subtraction keyed on half of one is a rule that
  // holds by a uniqueness index rather than by what it says.
  const key = (entry: EntryName) => `${entry.label}\u0000${entry.labelEn ?? ""}`;
  const reopened = new Set(unpaired.map(key));
  return {
    kind: "erased",
    unpaired,
    stranded: stranded.filter((entry) => !reopened.has(key(entry))),
  };
}
