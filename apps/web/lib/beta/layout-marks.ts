import { z } from "zod";
import { MARK_LETTERS, type MarkCentre, type MarkLetter } from "./align-marks";
import { factRun } from "./fact-run";

/**
 * Where a layout's alignment marks are, as the analyzer read them off layer 99,
 * for 파일 정보: `아 그 파일 정보에 정렬 마크 위치도 인식해서 보여주게 해주라.
 * 99번 레이어만 보면될듯.`
 *
 * DISPLAY ONLY. A designer booking an aligned exposure copies these into the
 * step's mark fields by hand; nothing fills or checks those fields from here,
 * because the owner took automatic recognition off the step (`자동인식도
 * 없애자. 수동으로 마크 좌표 입력하도록 하기`).
 *
 * Client-safe: zod and the letters, nothing that reaches a server API.
 */

/**
 * `layouts.align_marks_json` as 0061 stores it, the analyzer's own answer.
 * NULL is a layout analysed before the analyzer read marks, and `[]` is one
 * read and found to have none.
 */
const storedMarksSchema = z.array(z.object({ x_um: z.number(), y_um: z.number() }));

export function storedMarks(json: string | null): readonly MarkCentre[] | null {
  if (json === null) return null;
  return storedMarksSchema.parse(JSON.parse(json)).map(({ x_um, y_um }) => ({ xUm: x_um, yUm: y_um }));
}

/** The quadrant each letter stands for, which is the layout rules' P, Q, R and S. */
const QUADRANT_OF: Readonly<Record<MarkLetter, { readonly x: 1 | -1; readonly y: 1 | -1 }>> = {
  P: { x: -1, y: 1 },
  Q: { x: 1, y: 1 },
  R: { x: -1, y: -1 },
  S: { x: 1, y: -1 },
};

function letterOf({ xUm, yUm }: MarkCentre): MarkLetter | null {
  if (xUm === 0 || yUm === 0) return null;
  return MARK_LETTERS.find((letter) => QUADRANT_OF[letter].x === Math.sign(xUm) && QUADRANT_OF[letter].y === Math.sign(yUm)) ?? null;
}

/**
 * Every mark with its letter, top row first and then left to right, which is
 * also P, Q, R, S's order. Lettered only when each mark sits strictly inside
 * its own quadrant: a mark on an axis, two in one quadrant or more than four
 * leave every mark bare, since a letter on some and not others would read as a
 * claim about which is which.
 */
export function labelledMarks(
  centres: readonly MarkCentre[],
): readonly { readonly letter: MarkLetter | null; readonly centre: MarkCentre }[] {
  const ordered = [...centres].sort((a, b) => b.yUm - a.yUm || a.xUm - b.xUm);
  const letters = ordered.map(letterOf);
  const lettered = letters.every((letter) => letter !== null) && new Set(letters).size === letters.length;
  return ordered.map((centre, index) => ({ letter: lettered ? letters[index] : null, centre }));
}

/** At most three decimals, which is the nanometre the analyzer rounds to, and no trailing zeros. */
function coordinate(um: number): string {
  const rounded = Number(um.toFixed(3));
  return String(rounded === 0 ? 0 : rounded);
}

/** The marks as one fact run, or null for a layout with none. */
export function foundMarksFact(centres: readonly MarkCentre[]): string | null {
  if (centres.length === 0) return null;
  return factRun(
    labelledMarks(centres).map(({ letter, centre }) => {
      const point = `(${coordinate(centre.xUm)}, ${coordinate(centre.yUm)})`;
      return letter === null ? point : `${letter} ${point}`;
    }),
  );
}
