/**
 * A number written out in digits, for a person who types it into a machine.
 *
 * WHAT WAS STORED IS WHAT IS PRINTED. `String` gives the shortest digits that
 * read back as the same value, which is what the person typed; its one habit
 * that cannot go on paper is the exponent, `4e-7`, and only that is undone here.
 * Nothing rounds. A figure that is not zero is never printed as one.
 *
 * WHAT IS WORKED OUT IS WORKED OUT ON THE DIGITS, which is why `0.4 - 0.1` is 0.3
 * and not 0.30000000000000004. Cleaning such a tail off at the printer would cut
 * a typed figure of the same length with it, because by then nobody can tell the
 * two apart.
 *
 * No database and no server module, so a client component can have it.
 */

/** `digits` with the point moved `places` to the left. */
interface Decimal {
  readonly digits: bigint;
  readonly places: number;
}

const EXPONENT = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/;

export function plainNumber(value: number): string {
  const said = String(value === 0 ? 0 : value);
  const split = EXPONENT.exec(said);
  if (split === null) return said;
  const [, sign, whole, fraction = "", exponent] = split;
  return written({
    digits: BigInt(`${sign}${whole}${fraction}`),
    places: fraction.length - Number(exponent),
  });
}

function decimalOf(value: number): Decimal {
  const text = plainNumber(value);
  const [whole, fraction = ""] = text.split(".");
  return { digits: BigInt(whole + fraction), places: fraction.length };
}

function written({ digits, places }: Decimal): string {
  if (places <= 0) return String(digits * BigInt(10) ** BigInt(-places));
  const sign = digits < 0 ? "-" : "";
  const text = String(digits < 0 ? -digits : digits).padStart(places + 1, "0");
  const fraction = text.slice(-places).replace(/0+$/, "");
  return `${sign}${text.slice(0, -places)}${fraction === "" ? "" : `.${fraction}`}`;
}

/** Both on one scale, as the digits alone. */
function aligned(a: number, b: number): readonly [bigint, bigint, number] {
  const [one, other] = [decimalOf(a), decimalOf(b)];
  const places = Math.max(one.places, other.places);
  const raised = (value: Decimal) => value.digits * BigInt(10) ** BigInt(places - value.places);
  return [raised(one), raised(other), places];
}

/** How far it is from one stored figure to another. */
export function span(from: number, to: number): string {
  const [start, end, places] = aligned(from, to);
  return written({ digits: end - start, places });
}

/** The middle of two stored figures. */
export function midpoint(from: number, to: number): string {
  const [start, end, places] = aligned(from, to);
  return written({ digits: (start + end) * BigInt(5), places: places + 1 });
}

/**
 * A stored figure in the unit a thousand times larger, micrometres as millimetres.
 *
 * TWO ANSWERS AND THE SHORTER ONE. Moving the point is exact, and is right for a
 * figure stored as it was typed. A width typed in millimetres was multiplied on
 * its way in, so 1.005 mm is stored as 1004.9999999999999 µm and dividing is
 * what gives the typed figure back. Both read as the same stored value, so the
 * longer of the two only ever adds a tail.
 */
export function inThousands(value: number): string {
  const { digits, places } = decimalOf(value);
  const moved = written({ digits, places: places + 3 });
  const divided = plainNumber(value / 1000);
  return divided.length < moved.length && Number(moved) * 1000 === Number(divided) * 1000 ? divided : moved;
}
