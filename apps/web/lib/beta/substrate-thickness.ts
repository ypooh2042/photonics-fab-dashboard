import type { StepParams } from "./step-registry";

/**
 * HOW THICK A CHIP'S SUBSTRATE IS, AND WHICH CHIPS ONE WINDOW HOLDS DOWN TOGETHER.
 *
 * `두께가 다른 칩은 같은 윈도우에 로딩이 안된다 ... 박막 두께 수준 (수 um)는 괜찮아.
 * 근데 기판 두께 (ex: 525um Si, 725um Si)가 많이 다른건 불가능. 고정이 안돼.`
 *
 * Pure, so the slot picker in the browser, the booking gate, the recommended
 * Jobs and the JobMaker read one rule. substrate-thickness-read.ts is its
 * database half.
 */

/** `차이 50um 말고 15um로 하잣`: the most two chips in one window may differ by. */
export const SAME_THICKNESS_WITHIN_UM = 15;

/** The prep step's box a listed substrate fills and shuts, held against the step's own parameters. */
export const SUBSTRATE_THICKNESS_KEY = "substrateThicknessUm" satisfies keyof StepParams<"chip_prep">;

function positive(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** What a substrate's catalog entry states, or null for one that leaves its thickness blank. */
export function listedThicknessUm(details: Readonly<Record<string, unknown>> | null): number | null {
  return positive(details?.subThicknessUm);
}

/**
 * A prep step's substrate thickness, or null where nobody has said it.
 *
 * THE CATALOG ENTRY FIRST AND THE STEP'S OWN FIGURE SECOND, because a listed
 * substrate shuts the box: what the step stored is a copy that a manager's
 * correction leaves behind, and steps written before the box existed hold none.
 */
export function prepThicknessUm(
  params: Readonly<Record<string, unknown>>,
  listedDetails: Readonly<Record<string, unknown>> | null,
): number | null {
  return listedThicknessUm(listedDetails) ?? positive(params[SUBSTRATE_THICKNESS_KEY]);
}

/**
 * Whether one window holds all of these down. A chip of unknown thickness is
 * held only by itself, since nobody can say what it would sit level with.
 */
export function sameThickness(thicknesses: readonly (number | null)[]): boolean {
  if (thicknesses.length < 2) return true;
  const known = thicknesses.filter((thickness) => thickness !== null);
  return (
    known.length === thicknesses.length &&
    Math.max(...known) - Math.min(...known) <= SAME_THICKNESS_WITHIN_UM
  );
}

/** The windows holding chips of two thicknesses, each with the figures it holds. A chip nobody measured is not judged. */
export function mixedWindows(
  chips: readonly { readonly window: { readonly letter: string }; readonly thicknessUm: number | null }[],
): readonly { readonly letter: string; readonly thicknesses: readonly number[] }[] {
  return [...new Set(chips.map((chip) => chip.window.letter))]
    .sort()
    .map((letter) => {
      const inside = chips.filter((chip) => chip.window.letter === letter);
      const known = new Set(inside.flatMap((chip) => chip.thicknessUm ?? []));
      return { letter, thicknesses: [...known].sort((a, b) => a - b) };
    })
    .filter((window) => !sameThickness(window.thicknesses));
}

/** Chips sorted into sets that can share a window, thinnest first, each unknown one alone at the end. */
export function thicknessGroups<T>(
  chips: readonly T[],
  thicknessOf: (chip: T) => number | null,
): readonly (readonly T[])[] {
  const known = chips
    .flatMap((chip) => {
      const thickness = thicknessOf(chip);
      return thickness === null ? [] : [{ chip, thickness }];
    })
    .sort((a, b) => a.thickness - b.thickness);
  const groups = known.reduce<readonly (readonly { chip: T; thickness: number }[])[]>((held, next) => {
    const last = held.at(-1);
    return last !== undefined && sameThickness([last[0].thickness, next.thickness])
      ? [...held.slice(0, -1), [...last, next]]
      : [...held, [next]];
  }, []);
  return [
    ...groups.map((group) => group.map(({ chip }) => chip)),
    ...chips.filter((chip) => thicknessOf(chip) === null).map((chip) => [chip]),
  ];
}
