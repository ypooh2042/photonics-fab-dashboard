import { describe, expect, it } from "vitest";
import {
  deleteConfirmPhrase,
  matchesDeleteConfirmName,
  matchesDeleteConfirmPhrase,
  matchesPersonDeleteConfirmPhrase,
  objectParticle,
} from "./confirm-phrase";

describe("the Korean object particle", () => {
  it("takes 을 after a final consonant and 를 without one", () => {
    expect(objectParticle("홍길동")).toBe("을");
    expect(objectParticle("김하나")).toBe("를");
    expect(objectParticle("박")).toBe("을");
    expect(objectParticle("이수")).toBe("를");
  });

  it("has no particle for a name that does not end in a Hangul syllable", () => {
    expect(objectParticle("Designer One")).toBeNull();
    expect(objectParticle("u2")).toBeNull();
    expect(objectParticle("김 one")).toBeNull();
    expect(objectParticle("")).toBeNull();
  });
});

/** The primitive the person version is built on. */
describe("the phrase for one name", () => {
  it("accepts either language's phrase for that name and nothing else", () => {
    expect(matchesDeleteConfirmPhrase("칩", "칩을 삭제합니다.")).toBe(true);
    expect(matchesDeleteConfirmPhrase("칩", "Delete 칩.")).toBe(true);
    expect(matchesDeleteConfirmPhrase("칩", "  칩을 삭제합니다.  ")).toBe(true);

    expect(matchesDeleteConfirmPhrase("칩", "칩를 삭제합니다.")).toBe(false);
    expect(matchesDeleteConfirmPhrase("칩", "삭제합니다.")).toBe(false);
    expect(matchesDeleteConfirmPhrase("칩", "")).toBe(false);
    expect(matchesDeleteConfirmPhrase("칩", "   ")).toBe(false);
  });

  it("has only the English phrase for a name that is not Hangul, in either dialog", () => {
    expect(matchesDeleteConfirmPhrase("SiN300 rib, run A3", "Delete SiN300 rib, run A3.")).toBe(true);
    expect(matchesDeleteConfirmPhrase("SiN300 rib, run A3", "SiN300 rib, run A3을 삭제합니다.")).toBe(false);
  });

  it("will not take the phrase for another name", () => {
    expect(matchesDeleteConfirmPhrase("run A3", "Delete run A4.")).toBe(false);
  });
});

describe("the phrase the admin has to type", () => {
  it("names the person in each language", () => {
    expect(deleteConfirmPhrase("홍길동", "ko")).toBe("홍길동을 삭제합니다.");
    expect(deleteConfirmPhrase("김하나", "ko")).toBe("김하나를 삭제합니다.");
    expect(deleteConfirmPhrase("Designer One", "en")).toBe("Delete Designer One.");
  });

  it("reads a Latin name in English even in the Korean dialog", () => {
    expect(deleteConfirmPhrase("Designer Three", "ko")).toBe("Delete Designer Three.");
    expect(deleteConfirmPhrase("Kim Hana", "ko")).toBe("Delete Kim Hana.");
  });

  it("accepts either language's phrase and nothing else", () => {
    const person = { displayName: "김하나", displayNameEn: null };

    expect(matchesPersonDeleteConfirmPhrase(person, "김하나를 삭제합니다.")).toBe(true);
    expect(matchesPersonDeleteConfirmPhrase(person, "Delete 김하나.")).toBe(true);
    expect(matchesPersonDeleteConfirmPhrase(person, "  김하나를 삭제합니다.  ")).toBe(true);

    expect(matchesPersonDeleteConfirmPhrase(person, "김하나을 삭제합니다.")).toBe(false);
    expect(matchesPersonDeleteConfirmPhrase(person, "김하나를 삭제합니다")).toBe(false);
    expect(matchesPersonDeleteConfirmPhrase(person, "삭제합니다.")).toBe(false);
    expect(matchesPersonDeleteConfirmPhrase(person, "")).toBe(false);
    expect(matchesPersonDeleteConfirmPhrase(person, "   ")).toBe(false);
  });

  it("takes any phrase that names a person with both names", () => {
    const person = { displayName: "김하나", displayNameEn: "Kim Hana" };

    expect(matchesPersonDeleteConfirmPhrase(person, "김하나를 삭제합니다.")).toBe(true);
    expect(matchesPersonDeleteConfirmPhrase(person, "Delete 김하나.")).toBe(true);
    expect(matchesPersonDeleteConfirmPhrase(person, "Delete Kim Hana.")).toBe(true);
  });

  it("no longer offers a Korean particle on a Latin name", () => {
    const person = { displayName: "김하나", displayNameEn: "Kim Hana" };

    expect(matchesPersonDeleteConfirmPhrase(person, "Kim Hana을 삭제합니다.")).toBe(false);
    expect(matchesPersonDeleteConfirmPhrase(person, "Kim Hana를 삭제합니다.")).toBe(false);
  });

  it("will not take another person's phrase, in either language", () => {
    const person = { displayName: "김하나", displayNameEn: "Kim Hana" };
    const other = { displayName: "홍길동", displayNameEn: "Hong Gildong" };

    expect(matchesPersonDeleteConfirmPhrase(person, deleteConfirmPhrase(other.displayName, "ko"))).toBe(false);
    expect(matchesPersonDeleteConfirmPhrase(person, deleteConfirmPhrase(other.displayNameEn, "en"))).toBe(false);
  });

  it("will not take the English phrase of a person who has no English name", () => {
    expect(matchesPersonDeleteConfirmPhrase({ displayName: "김하나", displayNameEn: null }, "Delete Kim Hana.")).toBe(
      false,
    );
  });
});

/**
 * The cases below are what a request that never rendered the row would carry.
 * Each has to be refused for two presses in a browser to mean anything on the
 * server.
 */
describe("the name a control sends", () => {
  it("takes the row's own name, with surrounding space ignored", () => {
    expect(matchesDeleteConfirmName(["run A3"], "run A3")).toBe(true);
    expect(matchesDeleteConfirmName(["run A3"], "  run A3  ")).toBe(true);
    expect(matchesDeleteConfirmName(["칩"], "칩")).toBe(true);
  });

  it("takes either name a row stores, and ignores the one it does not have", () => {
    expect(matchesDeleteConfirmName(["피라냐", "Piranha"], "Piranha")).toBe(true);
    expect(matchesDeleteConfirmName(["피라냐", "Piranha"], "피라냐")).toBe(true);
    expect(matchesDeleteConfirmName(["피라냐", null], "Piranha")).toBe(false);
  });

  it("refuses everything a client that never read the row could send", () => {
    for (const sent of ["", "   ", "true", "confirm", "yes", "1", "Delete run A3.", "run A3을 삭제합니다."]) {
      expect(matchesDeleteConfirmName(["run A3"], sent), sent).toBe(false);
    }
  });

  it("refuses a near miss, so a guess at a name has to be the name", () => {
    expect(matchesDeleteConfirmName(["run A3"], "run A4")).toBe(false);
    expect(matchesDeleteConfirmName(["run A3"], "run A")).toBe(false);
    expect(matchesDeleteConfirmName(["run A3"], "run a3")).toBe(false);
    expect(matchesDeleteConfirmName(["run A3"], "run A33")).toBe(false);
  });

  it("refuses every name when the row holds none, rather than taking an empty one", () => {
    expect(matchesDeleteConfirmName([], "run A3")).toBe(false);
    expect(matchesDeleteConfirmName([null, null], "")).toBe(false);
    expect(matchesDeleteConfirmName(["  "], "  ")).toBe(false);
  });
});
