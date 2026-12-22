import { z } from "zod";
import { AccountError } from "./errors";

/**
 * THE CASSETTE, AND THE ONE PLACE ITS WINDOWS ARE WRITTEN DOWN. Section 5.2 of
 * `docs/ebeam-job-builder-spec.md` requires exactly that: the old surface keeps
 * this table twice, in `lib/chip-layout.ts` and again in
 * `components/ChipLayoutEditor.tsx`, and the port keeps it once.
 *
 * TWO SOURCES, AND THE DRAWING IS THE WIDER ONE.
 * `docs/chip_prep/cassette-windows.svg` was drawn from what the owner said on
 * 2026-12-02 and knows all four seats of both cassettes; the old builder's
 * constants know only the seats a chip goes in. Where they differ the drawing
 * wins, and they do not differ: the constants are narrower, not wrong.
 *
 * A LETTER IS NOT A WINDOW, WHICH IS THE WHOLE REASON THIS FILE HAS A TYPE. `A는
 * 카세트마다 다른 창입니다. piece1에서 8mm, piece2에서 28mm입니다. 글자가 창을
 * 가리키지 않습니다. (카세트, 글자) 쌍이 가리킵니다.` So `CassetteWindow` carries
 * both, nothing in this file builds one from an array index, and no caller can
 * assemble one: the brand is a declared symbol this module never exports as a
 * value, exactly as ids.ts does for a UserId, so `findWindow` and `requireWindow`
 * are the only honest producers.
 *
 * AND THE LETTERS ARE NOT A SEQUENCE. `코드에 C가 없습니다. 장비에는 있고 2″
 * 웨이퍼 자리입니다.` A file holding only the chip windows states that absence by
 * omission, which reads as a gap somebody forgot. SEATS below holds all four
 * letters of both cassettes and says what occupies each, so C is present as a
 * wafer seat and `piece1`'s D is too, and the windows are derived from that
 * rather than listed beside it.
 *
 * WHAT IT DELIBERATELY DOES NOT HOLD. The drawing also records which column can
 * be aligned under the OM, and section 7 closes the question of tying that to
 * the loading's seat count: `로딩당 4자리라는건 그냥 의뢰 시 조건이고, 직접
 * 사용하는 경우엔 칩 사이즈 맞춰서 32mm나 8mm 윈도우를 쓸 수도 있으니까
 * 열어두는거야.` The builder does not limit windows by seat count, so a table
 * joining the two is not built here or anywhere.
 *
 * Nothing in this file reads the database or imports anything that does, so it is
 * safe in a client bundle and the canvas can draw from the same figures the
 * refusals are issued from.
 */

export const CASSETTE_TYPES = ["piece1", "piece2"] as const;
export type CassetteType = (typeof CASSETTE_TYPES)[number];

/**
 * The cassette a new Batch starts in. piece2 because all thirteen Batches on the
 * live database are piece2 and piece1 has never been used, so it is both the
 * likely answer and the one the port has measured ground for. A constant here
 * rather than a column default, so the server's insert and the `Batch 추가`
 * popup's prefill are one answer.
 */
export const DEFAULT_CASSETTE: CassetteType = "piece2";

/**
 * Clockwise from the top left, which is the order the machine's seats run in:
 * `창은 왼쪽 위에서 시계 방향으로 A·B·C·D라서 윗줄이 A·B, 아랫줄이 D·C입니다.`
 * The order is recorded because it is what makes the missing C legible as a
 * position rather than as a skipped number.
 */
export const SEAT_LETTERS = ["A", "B", "C", "D"] as const;
export type SeatLetter = (typeof SEAT_LETTERS)[number];

/** What sits in one seat. A wafer seat takes a 2″ wafer and no chip, so it is never a window a Job may name. */
type Seat = { readonly kind: "window"; readonly heightUm: number } | { readonly kind: "wafer" };

const MM = 1000;

/** `일단 칩을 window 좌/우로 1개씩 배치한다고 생각해.` */
export const CHIPS_PER_WINDOW = 2;

/** Every chip window is 50 mm across. `칩 창은 모두 폭 50mm입니다.` */
const WINDOW_WIDTH_UM = 50 * MM;

/**
 * THE MACHINE'S TWO CASSETTES, ALL FOUR SEATS EACH.
 *
 * The three heights, 8 / 18 / 28 mm, and the shared 50 mm width come from the
 * old builder's `CASSETTE_WINDOWS` and agree with the drawing. The two wafer
 * seats per cassette come from the drawing alone.
 *
 * `18mm 창에는 22mm 칩 두 장이 창 위아래로 걸쳐 앉습니다`, which is why an 18 mm
 * window holds a 22 mm chip at all and why the chip rectangle is allowed to
 * exceed the window's height.
 */
const SEATS: Readonly<Record<CassetteType, Readonly<Record<SeatLetter, Seat>>>> = {
  piece1: {
    A: { kind: "window", heightUm: 8 * MM },
    B: { kind: "window", heightUm: 18 * MM },
    C: { kind: "wafer" },
    D: { kind: "wafer" },
  },
  piece2: {
    A: { kind: "window", heightUm: 28 * MM },
    B: { kind: "window", heightUm: 18 * MM },
    C: { kind: "wafer" },
    D: { kind: "window", heightUm: 18 * MM },
  },
};

declare const cassetteWindowBrand: unique symbol;

/**
 * One window of one cassette, with its own dimensions.
 *
 * `모든 창의 원점은 가운데 (0,0)입니다`, so a coordinate inside a window runs
 * from -width/2 to +width/2 and the dimensions are all a drawing needs.
 */
export type CassetteWindow = {
  readonly cassette: CassetteType;
  readonly letter: SeatLetter;
  readonly widthUm: number;
  readonly heightUm: number;
} & { readonly [cassetteWindowBrand]: true };

function windowAt(cassette: CassetteType, letter: SeatLetter): CassetteWindow | null {
  const seat = SEATS[cassette][letter];
  return seat.kind === "wafer"
    ? null
    : ({ cassette, letter, widthUm: WINDOW_WIDTH_UM, heightUm: seat.heightUm } as CassetteWindow);
}

const WINDOWS: Readonly<Record<CassetteType, readonly CassetteWindow[]>> = {
  piece1: SEAT_LETTERS.map((letter) => windowAt("piece1", letter)).filter((w) => w !== null),
  piece2: SEAT_LETTERS.map((letter) => windowAt("piece2", letter)).filter((w) => w !== null),
};

/** The windows a chip goes in, in seat order. What the window `select` is filled from. */
export function windowsOf(cassette: CassetteType): readonly CassetteWindow[] {
  return WINDOWS[cassette];
}

/** The seats a 2″ wafer goes in. Read by nothing that writes; it exists so the absent letters are stated rather than missing. */
export function waferSeatsOf(cassette: CassetteType): readonly SeatLetter[] {
  return SEAT_LETTERS.filter((letter) => SEATS[cassette][letter].kind === "wafer");
}

/** The window this pair names, or null where the letter is a wafer seat on this cassette. */
export function findWindow(cassette: CassetteType, letter: SeatLetter): CassetteWindow | null {
  return windowAt(cassette, letter);
}

/**
 * The same, refusing rather than answering null.
 *
 * `현재 카세트 타입에서 사용할 수 없는 window입니다` is the old builder's sentence
 * for this and `betaErrWindowNotOnCassette` carries it, so a person picking
 * piece1's D hears what the machine would have told them.
 */
export function requireWindow(cassette: CassetteType, letter: SeatLetter): CassetteWindow {
  const found = windowAt(cassette, letter);
  if (found === null) throw new AccountError("window_not_on_cassette", { cassette, window: letter });
  return found;
}

/**
 * The window a cassette opens on.
 *
 * `piece2는 B, piece1은 첫 창인 A입니다.` B for piece2 and not its first window,
 * which is the old default in all three of the places it is written, and the one
 * chip window that can be aligned under the OM.
 */
export function defaultWindowOf(cassette: CassetteType): CassetteWindow {
  return cassette === "piece2" ? requireWindow("piece2", "B") : windowsOf(cassette)[0];
}

export const cassetteTypeSchema: z.ZodType<CassetteType> = z.enum(CASSETTE_TYPES);

/**
 * A seat letter off the wire. It parses the letter and nothing more: a letter
 * alone does not name a window, so every caller pairs it with a cassette through
 * `requireWindow` before it means anything.
 *
 * C is accepted here and refused there, deliberately. A client that sends it is
 * asking for a wafer seat, which is a window that exists on the machine and
 * holds no chip, so the honest answer is the sentence about this cassette's
 * windows rather than a schema error about an unknown letter.
 */
export const seatLetterSchema: z.ZodType<SeatLetter> = z.enum(SEAT_LETTERS);
