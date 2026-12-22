import { describe, expect, it } from "vitest";
import {
  deleteOutcomeFor,
  nameKeysOf,
  namesCollide,
  revivalTarget,
  type ArchivedEntry,
} from "./catalog-lifecycle";
import type { CatalogOptionId } from "./step-registry";

function archived(id: number, label: string, labelEn: string | null, archivedAt: string): ArchivedEntry {
  return { id: id as CatalogOptionId, label, labelEn, archivedAt };
}

describe("the names an entry is offered under", () => {
  it("folds ASCII case and nothing else, the way the live-uniqueness indexes do", () => {
    expect(nameKeysOf({ label: "Acetone", labelEn: null })).toEqual(["acetone", "acetone"]);
    expect(namesCollide({ label: "Acetone", labelEn: null }, { label: "acetone", labelEn: null })).toBe(true);

    // Korean has no case to fold, so two different syllables stay two names.
    expect(namesCollide({ label: "아세톤", labelEn: null }, { label: "아세톤", labelEn: null })).toBe(true);
    expect(namesCollide({ label: "아세톤", labelEn: null }, { label: "메탄올", labelEn: null })).toBe(false);
  });

  it("counts an entry with no English name under its primary name in English too", () => {
    expect(nameKeysOf({ label: "IPA", labelEn: null })).toEqual(["ipa", "ipa"]);
    expect(namesCollide({ label: "IPA", labelEn: null }, { label: "이소프로판올", labelEn: "IPA" })).toBe(true);
  });

  it("collides on either name, because a reader sees one of the two", () => {
    expect(namesCollide({ label: "아세톤", labelEn: "Acetone" }, { label: "Acetone", labelEn: null })).toBe(true);
    expect(namesCollide({ label: "아세톤", labelEn: "Acetone" }, { label: "아세톤", labelEn: "ACE" })).toBe(true);
    expect(namesCollide({ label: "아세톤", labelEn: "Acetone" }, { label: "메탄올", labelEn: "Methanol" })).toBe(
      false,
    );
  });

  /**
   * The case a set intersection gets wrong, and the reason the pair is ordered.
   * SQLite compares label against label and English against English, so these
   * two coexist as listed rows: there is nothing for a revival to bring back.
   * Read as a set they share `zep520a`, and registering the second would have
   * handed back the first row with every step ever run under it relabelled.
   */
  it("does not collide when one entry's primary name matches the other's English name", () => {
    const archived = { label: "ZEP520A", labelEn: "ZEP" };
    const registered = { label: "ZEP520A-7", labelEn: "ZEP520A" };

    expect(namesCollide(archived, registered)).toBe(false);
    expect(namesCollide(registered, archived)).toBe(false);
    expect(revivalTarget([{ ...archived, id: 1 as CatalogOptionId, archivedAt: "2026-01-01 00:00:00" }], registered)).toBeNull();
  });
});

/**
 * The rule the owner asked for, stated from the manager's side: "같은 이름으로
 * 다시 만들면 자동으로 다시 제공되는 형태로 돌아온다". These are the cases where
 * "the same name" needs deciding.
 */
describe("which archived entry a name brings back", () => {
  const list = [
    archived(1, "ZEP520A", "ZEP520A", "2026-01-02 03:04:05"),
    archived(2, "PMMA A4", null, "2026-03-04 05:06:07"),
  ];

  it("brings back the row that holds the name", () => {
    expect(revivalTarget(list, { label: "PMMA A4", labelEn: null })?.id).toBe(2);
    expect(revivalTarget(list, { label: "pmma a4", labelEn: null })?.id).toBe(2);
  });

  it("brings back nothing for a name no archived row holds", () => {
    expect(revivalTarget(list, { label: "AR-P 6200", labelEn: null })).toBeNull();
    expect(revivalTarget([], { label: "ZEP520A", labelEn: null })).toBeNull();
  });

  it("brings back the newest archiving when two rows hold one name", () => {
    const twice = [
      archived(7, "ZEP520A", null, "2026-01-01 00:00:00"),
      archived(9, "ZEP520A", null, "2026-06-01 00:00:00"),
    ];
    expect(revivalTarget(twice, { label: "ZEP520A", labelEn: null })?.id).toBe(9);
    expect(revivalTarget([...twice].reverse(), { label: "ZEP520A", labelEn: null })?.id).toBe(9);
  });

  it("breaks a tie inside one second on the larger id, so the answer never depends on row order", () => {
    const sameSecond = [
      archived(3, "IPA", null, "2026-06-01 00:00:00"),
      archived(4, "IPA", null, "2026-06-01 00:00:00"),
    ];
    expect(revivalTarget(sameSecond, { label: "IPA", labelEn: null })?.id).toBe(4);
    expect(revivalTarget([...sameSecond].reverse(), { label: "IPA", labelEn: null })?.id).toBe(4);
  });

  /**
   * A rename can put a listed entry's name on top of an archived one, which is
   * legal because the uniqueness indexes only constrain the listed half. The
   * archived row is then still the one that name brings back, and the renamed
   * entry is untouched: a rename moves one row's name and never merges two
   * materials' histories.
   */
  it("still points at the archived row after a listed entry was renamed onto its name", () => {
    expect(revivalTarget(list, { label: "ZEP520A", labelEn: "ZEP520A" })?.id).toBe(1);
  });
});

describe("what deleting an entry does", () => {
  const none = { unpaired: [], stranded: [] };
  const az = { label: "AZ400K", labelEn: null };
  const zed = { label: "ZED-N50", labelEn: null };

  it("erases a name nothing names, and archives one a record names", () => {
    expect(deleteOutcomeFor({ referenceCount: 0, ...none })).toEqual({
      kind: "erased",
      unpaired: [],
      stranded: [],
    });
    expect(deleteOutcomeFor({ referenceCount: 1, ...none })).toEqual({
      kind: "archived",
      referenceCount: 1,
      stranded: [],
    });
  });

  /**
   * D21. An erase takes the pairing rows with it, and a developer left with an
   * empty pairing is offered against every resist again.
   */
  it("carries the developers an erase reopened, on the erased arm alone", () => {
    expect(deleteOutcomeFor({ referenceCount: 0, unpaired: [az], stranded: [az] })).toEqual({
      kind: "erased",
      unpaired: [az],
      stranded: [],
    });
  });

  /**
   * D194 ON THE ARCHIVED ARM. The pairing rows survive and the resist leaves
   * the list, so a developer with no other listed resist is reachable from
   * nothing a designer can pick.
   */
  it("carries the developers an archive stranded", () => {
    expect(deleteOutcomeFor({ referenceCount: 3, unpaired: [], stranded: [az] })).toEqual({
      kind: "archived",
      referenceCount: 3,
      stranded: [az],
    });
  });

  /**
   * D194 ON THE ERASED ARM, WHICH TWO INDEPENDENT READERS BUILT AND THE FIRST
   * SHAPE OF THIS TYPE DROPPED. A developer paired with the erased resist and
   * with one archived last month keeps a pairing, so it is not unpaired, and
   * every pairing it keeps points off the list. Nothing said so.
   */
  it("carries the developers an erase stranded, beside the ones it reopened", () => {
    expect(deleteOutcomeFor({ referenceCount: 0, unpaired: [zed], stranded: [az, zed] })).toEqual({
      kind: "erased",
      unpaired: [zed],
      stranded: [az],
    });
  });

  /**
   * THE SUBTRACTION, AND WHY IT IS HERE RATHER THAN AT THE CALL SITE. Every
   * unpaired developer is also stranded by the query, because no other pairing
   * implies no other LISTED pairing. After the erase the two states are
   * opposite: an empty pairing reads as every resist and a surviving
   * all-archived one reads as none. A developer in both sentences would be the
   * page saying both at once.
   */
  it("never names one developer in both sentences", () => {
    const said = deleteOutcomeFor({ referenceCount: 0, unpaired: [az], stranded: [az] });
    expect(said.kind).toBe("erased");
    if (said.kind !== "erased") return;
    expect(said.unpaired.map((entry) => entry.label)).toEqual(["AZ400K"]);
    expect(said.stranded).toEqual([]);
  });

  /**
   * Keyed on both names rather than the primary one, so the subtraction says
   * what it means instead of resting on a uniqueness index.
   */
  it("subtracts on the whole pair of names", () => {
    const korean = { label: "AZ400K", labelEn: null };
    const english = { label: "AZ400K", labelEn: "AZ400K developer" };
    const said = deleteOutcomeFor({ referenceCount: 0, unpaired: [korean], stranded: [english] });
    expect(said.kind === "erased" && said.stranded).toEqual([english]);
  });
});
