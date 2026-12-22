import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fieldNeedTally, renderFieldNeeds } from "./field-needs";

/**
 * THE DOCUMENT IS TRUE OR THIS FAILS, which is the only reason it is worth
 * having. The owner asked for the rungs to be listed somewhere findable so a
 * change request is a lookup. A hand-written list would be false the first time
 * somebody added a field and nobody would know; this compares the render
 * against the file on disk, so the drift is a red commit and the fix is one
 * command.
 *
 * RESOLVED OFF THIS FILE AND NOT OFF THE CWD, because the suite runs with its
 * cwd at the repo root while `--root apps/web` is what vitest is given, and the
 * two are not the same directory. Four levels up, because this file sits in
 * apps/web/lib/beta: a first attempt at three landed on `apps/docs` and failed
 * loudly, which is the behaviour this whole file is for.
 */
const DOC = path.resolve(import.meta.dirname, "../../../../docs/field-needs.md");

describe("the box-rung document", () => {
  it("matches what the field tables say right now", () => {
    expect(readFileSync(DOC, "utf8")).toBe(renderFieldNeeds());
  });

  /**
   * Pinned exactly rather than with `>=`, for design-debt-ledger.test.ts's own
   * reason: a floor lets a field arrive unclassified while the figure stays
   * right, and then the document is a page nobody has to read. A field added or
   * moved between rungs fails here and the author says which rung it is in the
   * same commit.
   */
  it("holds the three rung counts", () => {
    expect(fieldNeedTally()).toEqual({ required: 23, expected: 26, optional: 8 });
  });

  /**
   * The badge reads `need !== "optional"` at step-debt.ts's two sites, so this
   * is the figure a reader of the document is really asking about. Written out
   * rather than derived, so moving a box to `optional` has to move this number
   * too and nobody can quietly stop the badge accusing something.
   */
  it("says how many boxes the 미입력 badge counts", () => {
    const tally = fieldNeedTally();
    expect(tally.required + tally.expected).toBe(49);
  });

  /**
   * THE TAG USED TO NAME WHICHEVER ARM WAS WALKED FIRST, AND THE EQUALITY TEST
   * ABOVE CANNOT TELL THAT FROM A TRUE DOCUMENT. It compares the render against
   * the file, so a generator that tags every box with the first variant it met
   * passes as soon as somebody regenerates. That is how 증착 시간 and 목표 두께
   * came to read `(ebeam)` after D295 put both boxes on both deposition arms: a
   * reader asking which boxes a sputter's stage draws was told neither.
   *
   * SO THIS ASSERTS THE RULE RATHER THAN THE BYTES. A box on every arm the card
   * draws carries no tag, which is what no tag already means for cleaning, resist
   * coating and the polish. A box on one arm carries that arm's name.
   */
  it("tags a stage box with the arms it is conditional on, and nothing else", () => {
    const rows = renderFieldNeeds()
      .split("\n## ")
      .find((section) => section.startsWith("metal_deposition"))
      ?.split("\n")
      .filter((line) => line.startsWith("| 기대 "));
    expect(rows).toEqual([
      "| 기대 | Ar 유량 (sccm) (sputter) | `argonSccm` | 예 |",
      "| 기대 | 파워 (W) (sputter) | `powerW` | 예 |",
      "| 기대 | 압력 (mTorr) (sputter) | `pressureMtorr` | 예 |",
      "| 기대 | 증착 속도 (Å/s) (ebeam) | `rateAPerS` | 예 |",
      "| 기대 | 목표 두께 (nm) | `thicknessNm` | 예 |",
    ]);
  });
});
