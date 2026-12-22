import { describe, expect, it } from "vitest";
import { dictionary, type DictKey } from "@/lib/i18n";

/**
 * A SENTENCE A BOX ALREADY GAVE, GIVEN AGAIN IN THE SAME BREATH.
 *
 * `field-markup.ts` binds a box's hint and its refusal to that box as one
 * description, in that order, so a reader who types something refused hears
 * both. A refusal that writes the hint out again is therefore heard twice:
 * measured in Chrome's accessibility tree on `/slots/timetables`, 주기 (주)
 * described itself as `1은 매주, 2는 격주입니다. 주기는 1 이상의 정수입니다. 1은
 * 매주, 2는 격주입니다.` The wiring was right and the wording was the duplicate.
 *
 * EVERY SENTENCE AGAINST EVERY HINT, AND NOT THE PAIRS ONE FORM DRAWS. Which
 * hint meets which refusal is a fact about a component, and the only two files
 * that draw both are client components this test would have to import a React
 * tree out of to ask. A name convention is no better, because a refusal is
 * spelled `…Problem…` on one surface, `betaErr…` on another and
 * `betaChoiceTypedBlank` on a third. Sweeping the whole dictionary needs
 * neither, and it costs one measured false positive today, which is zero:
 * across 1166 entries the cadence refusal was the only sentence of any kind
 * carrying another entry's hint whole.
 *
 * So a failure here is a reader hearing one sentence twice, or two entries
 * holding one sentence. If a third thing ever trips it, the finding is worth
 * reading before the rule is narrowed.
 */
describe("the sentences one box can say at once", () => {
  const keys = Object.keys(dictionary) as DictKey[];
  const hints = keys.filter((key) => key.endsWith("Hint"));

  it("has hints to check", () => {
    expect(hints.length).toBeGreaterThan(20);
  });

  it("never writes a hint out a second time inside another sentence", () => {
    for (const hint of hints) {
      for (const key of keys) {
        if (key === hint) continue;
        expect(dictionary[key].ko, `${key} restates ${hint}`).not.toContain(dictionary[hint].ko);
        expect(dictionary[key].en, `${key} restates ${hint}`).not.toContain(dictionary[hint].en);
      }
    }
  });
});
