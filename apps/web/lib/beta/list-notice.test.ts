import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  exposureDoseMissing,
} from "@/app/(beta)/chips/[id]/ExposuresField";
import {
  gasFlowsIncomplete,
  recipeStagesIncomplete,
  selectivityProblemOf,
} from "./catalog-details";
import {
  ADDED_BY_PLUS,
  EXPOSURE_NOTICE,
  GAS_NOTICE,
  QUANTITY_NOTICES,
  SELECTIVITY_NOTICES,
  STAGE_NOTICE,
  type ListNotice,
} from "./list-notice";
import { quantityProblemOf } from "./step-registry";

/**
 * NOBODY IS TOLD OFF FOR PRESSING +.
 *
 * D217 was measured on one card and fixed on one card. Five list controls on
 * this surface draw a notice from the form's own value, and four of them went on
 * painting the refusal colour on a row their own + had just made: the reader is
 * told they did something wrong by the one gesture that cannot be wrong. Nothing
 * caught it, because a grade in this repository was a word inside a `className`
 * and `tsc` has no opinion about class names.
 *
 * SO THE RULE IS RUN RATHER THAN READ. `ADDED_BY_PLUS` names the entry each
 * control's `onPress` appends, this walks each control's own predicate over that
 * one entry, and a notice that fires there has to be `notice-warn`. A sixth list
 * control fails here the first time its + opens a notice in the wrong hue,
 * without anybody having thought of it.
 *
 * IT ASSERTS THAT EACH ONE FIRES, WHICH IS HALF THE GATE. A predicate that
 * stopped firing on a fresh row would make the grade check pass on nothing, so
 * the fact every one of the five does open on a single press is pinned too. That
 * is the measurement, not a wish: it is why the hue matters at all.
 *
 * `CatalogSection`'s two notices are deliberately not here. Its `problem` is
 * state a submit handler sets, so it exists only once the manager pressed 저장
 * and the handler stopped, and a refused request is red whatever it says. The
 * docblock over `LocalProblem` has that, and it is where D304's own reading of
 * this file was wrong.
 */

/** What one list control's + opens, if anything. */
interface PlusCase {
  readonly what: string;
  readonly drawn: ListNotice | null;
}

/**
 * The stage case needs a material key to ask about, because an empty key list
 * makes the question vacuous: a recipe kind naming no material catalog draws no
 * stage notice at all, whatever its stages hold. One key is the shape every kind
 * that can draw this notice has.
 */
const PLUS_OPENS: readonly PlusCase[] = [
  {
    what: "기타 공정의 파라미터",
    drawn: pick(quantityProblemOf([ADDED_BY_PLUS.quantity]), QUANTITY_NOTICES),
  },
  {
    what: "식각 레시피의 선택비",
    drawn: pick(
      selectivityProblemOf([ADDED_BY_PLUS.selectivity]),
      SELECTIVITY_NOTICES,
    ),
  },
  {
    what: "식각 레시피의 가스",
    drawn: gasFlowsIncomplete([ADDED_BY_PLUS.gas]) ? GAS_NOTICE : null,
  },
  {
    what: "레시피의 단계",
    drawn: recipeStagesIncomplete([ADDED_BY_PLUS.stage], ["solution"])
      ? STAGE_NOTICE
      : null,
  },
  {
    what: "이빔 스텝의 도즈",
    drawn: exposureDoseMissing([ADDED_BY_PLUS.exposure])
      ? EXPOSURE_NOTICE
      : null,
  },
];

function pick<P extends string>(
  problem: P | null,
  table: Readonly<Record<P, ListNotice>>,
): ListNotice | null {
  return problem === null ? null : table[problem];
}

describe("the notice a list control's + opens", () => {
  it("opens on one press of every one of the five", () => {
    expect(
      PLUS_OPENS.filter((one) => one.drawn === null).map((one) => one.what),
    ).toEqual([]);
  });

  it("is never the refusal colour", () => {
    const shouting = PLUS_OPENS.filter(
      (one) => one.drawn?.grade === "notice-error",
    );
    expect(shouting.map((one) => one.what)).toEqual([]);
  });
});

describe("the notice only a keystroke can open", () => {
  /**
   * Two presses of + cannot name one thing twice, because the second press
   * leaves both rows unnamed and the unnamed reading is the one that answers
   * first. Getting here means the reader typed a name that another row already
   * carries, both rows look finished, and which to change is theirs to decide.
   */
  it("keeps the refusal colour for a name on two rows", () => {
    expect(
      quantityProblemOf([ADDED_BY_PLUS.quantity, ADDED_BY_PLUS.quantity]),
    ).toBe("unnamed");
    expect(
      selectivityProblemOf([
        ADDED_BY_PLUS.selectivity,
        ADDED_BY_PLUS.selectivity,
      ]),
    ).toBe("unnamed");
    expect(QUANTITY_NOTICES.repeated.grade).toBe("notice-error");
    expect(SELECTIVITY_NOTICES.repeated.grade).toBe("notice-error");
  });
});

const BETA = path.resolve(import.meta.dirname, "../../app/(beta)");

function tsxUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxUnder(full);
    return entry.isFile() && entry.name.endsWith(".tsx") ? [full] : [];
  });
}

/**
 * A control that hands one notice to `ListNoticeLine` and writes the next one by
 * hand is the drift this half catches.
 *
 * Only the files that already draw through it, because the hue is legitimate
 * elsewhere: a `failure.key` notice answers a request that came back no, and
 * `CatalogSection`'s two answer a submit that was stopped. What cannot stand is
 * one file doing both, which is how a reader comes to see two cards disagree
 * about how loud the same mistake is.
 */
describe("who writes the hue", () => {
  it("leaves no grade literal in a file that draws through ListNoticeLine", () => {
    const sloppy = tsxUnder(BETA)
      .map((file) => ({ file, source: readFileSync(file, "utf8") }))
      .filter(({ source }) => /from "[./]*ListNotice"/.test(source))
      .filter(({ source }) => /notice-(warn|error)/.test(source))
      .map(({ file }) => path.relative(BETA, file));
    expect(sloppy).toEqual([]);
  });

  it("has all five list controls drawing through it", () => {
    const drawing = tsxUnder(BETA)
      .filter((file) =>
        /from "[./]*ListNotice"/.test(readFileSync(file, "utf8")),
      )
      .map((file) => path.relative(BETA, file))
      .sort();
    expect(drawing).toEqual([
      "CustomQuantitiesField.tsx",
      "RecipeStagesField.tsx",
      "admin/catalog/GasFlowsField.tsx",
      "admin/catalog/ResistSelectivitiesField.tsx",
      "chips/[id]/ExposuresField.tsx",
    ]);
  });
});
