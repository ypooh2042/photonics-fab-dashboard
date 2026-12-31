import type { CatalogDetails } from "./step-registry";
import type { DictKey } from "@/lib/i18n";

/**
 * What a unit means: which quantity it is a unit of, and the arithmetic that
 * takes a figure written in it to the SI base unit of that quantity.
 *
 * The owner asked for 각 단위별 SI 단위계 변환식을 관리함, and the operators keep
 * the list as well as the site admin: 아냐 단위 관리는 열어줘도 되긴할듯.
 *
 * NOT AN EXPRESSION, AND THAT IS THE ONE DECISION IN THIS FILE. 변환식 reads as
 * a formula, and storing one would mean an evaluator for strings a manager
 * types, which is a path from the catalog form to arbitrary arithmetic on every
 * page that reads a step. It is also more than the domain needs: every unit
 * conversion there is, is affine. A millimetre is 1e-3 metres; a degree Celsius
 * is one kelvin offset by 273.15; a torr is 133.322 pascals. Two numbers cover
 * the lot, and `toSi` below is the whole of the formula.
 *
 * Pure, with no database import and nothing read out of a dictionary, so the
 * admin form, the designer's step pane and any later reader of a stored figure
 * share one answer. The one i18n reference is `DictKey` as a type: a dimension's
 * option below carries the key of the sentence that names it and never the
 * sentence, which is what every field table on this surface already does.
 */

/**
 * The power of ten in front of a unit symbol, and a closed set of code
 * constants rather than rows.
 *
 * 단위 앞에 붙는 micro/mili/kilo/mega ... 도 선택하게 함. A prefix is not lab
 * vocabulary: `k` has meant exactly 1000 since 1795 and no manager will ever
 * need to change it, add one or stop offering one. The units themselves are rows
 * because which ones this lab writes down does change on a lab timescale, which
 * is the line step-registry.ts's own header draws between code and rows.
 *
 * TEN AND NOT THE WHOLE SI RUN. The set is what a fab writes: femtoseconds and
 * picometres at the bottom, kilovolts and megahertz at the top, and `c` because
 * the lab quotes a dose per cm². Deci, deca and hecto are absent because nothing
 * here is written in them, and so is everything past tera: a list that offered
 * `quetta` would be a select the designer has to read past to reach `n`.
 *
 * ABSENCE IS NO PREFIX AND THERE IS NO MEMBER FOR IT. A figure in seconds has
 * nothing in front of its unit, so an entry with exponent 0 would be a second
 * spelling of an unanswered box, which is the rule every control on this surface
 * keeps.
 */
export const SI_PREFIXES = [
  { symbol: "f", exponent: -15 },
  { symbol: "p", exponent: -12 },
  { symbol: "n", exponent: -9 },
  { symbol: "µ", exponent: -6 },
  { symbol: "m", exponent: -3 },
  { symbol: "c", exponent: -2 },
  { symbol: "k", exponent: 3 },
  { symbol: "M", exponent: 6 },
  { symbol: "G", exponent: 9 },
  { symbol: "T", exponent: 12 },
] as const;

export type SiPrefix = (typeof SI_PREFIXES)[number]["symbol"];

/**
 * The symbols alone, for the schema that refuses anything else and the select
 * that offers them.
 *
 * Read off the list rather than written again, so the two cannot come to differ
 * in a way that lets a box offer an answer the save refuses.
 */
export const SI_PREFIX_SYMBOLS: readonly SiPrefix[] = SI_PREFIXES.map((prefix) => prefix.symbol);

/** The power of ten one symbol stands for, or null for a symbol this list does not carry. */
export function siPrefixExponentOf(symbol: string): number | null {
  return SI_PREFIXES.find((prefix) => prefix.symbol === symbol)?.exponent ?? null;
}

/**
 * The seven SI base units, in the order a dimension is written in.
 *
 * 예를 들어서 W라고 하면 kg*m^2/s^3 이잖음, and that is the question this file
 * could not answer. The two numbers below say how many SI units one of something
 * is; nothing said what quantity it was a quantity of. 그래야 나중에 공정이력
 * 보관 기능 추가했을 때 값을 쉽게 활용하지 않을까 싶어서 names the reader who
 * needs it: a later process history comparing 150 Torr against 20 kPa has to
 * know the two are pressures before either factor means anything.
 *
 * AN ORDER AND NOT A SET, because the order is what makes one dimension exactly
 * one string. Two spellings of a pressure would be two values nothing can
 * compare, and comparing is the whole point of storing this at all, so the order
 * is stated once here and every canonical string below reads off it.
 *
 * `kg` RATHER THAN `g`, which is an oddity of the SI and not of this file: the
 * base unit of mass is the kilogram, so a mass exponent counts kilograms and a
 * pascal is `kg1 m-1 s-2`.
 */
export const SI_BASE_UNITS = ["kg", "m", "s", "A", "K", "mol", "cd"] as const;

/**
 * The quantities a unit on this list can be a unit of: the exponents of the
 * seven base units, and the sentence that names each one.
 *
 * THE MANAGER PICKS A DIMENSION AND NEVER TYPES ONE, which is the decision this
 * list exists to make. 내가 하나하나 다 추가하려니 번거롭네 is the owner on
 * filling the catalog in, and there is harder evidence than the sentence: the
 * one unit row anybody had typed on this site was `W` carrying an offset of 1,
 * and a watt's offset is zero by the definition of the watt. Two free number
 * boxes already produced a wrong number on the only row there was, and seven
 * free exponent boxes would be seven more chances at the same failure, with a
 * mistyped sign silent where a wrong offset at least looks odd.
 *
 * WHAT IS STORED IS STILL THE EXPONENTS, which is the half a later reader cares
 * about. A stored `pressure` would mean nothing without the code table that
 * defines it, and a process history read years from now holds rows rather than
 * this repository; `kg1 m-1 s-2` describes itself. So the pick list is the input
 * and the exponents are the record, and two units are comparable exactly when
 * their stored strings are equal, which is a string compare in SQL with nothing
 * to join against.
 *
 * The form, exactly: the symbols of `SI_BASE_UNITS` in its order, only those
 * whose exponent is not zero, each symbol immediately followed by its integer
 * exponent with the exponent always written, terms joined by one space. So `m1`
 * and never `m`. A dimensionless unit is the single character `1`, which is the
 * one spelling with no symbol in it. units.test.ts re-derives the form of every
 * entry below rather than trusting it, which is what makes this a format rather
 * than a convention.
 *
 * AN OPTION IS NAMED BY ITS QUANTITY AND NOT BY ITS EXPONENTS, and that is a
 * measurement rather than a preference. The labels first carried both, as
 * 압력 (kg·m⁻¹·s⁻²), so the exponents would be legible at the moment of
 * choosing. `KIND_SHAPE.pick` in flow-fields.ts resolves a pick to the `code`
 * width, which its own comment calls a token recognised rather than read, and a
 * quantity with its exponents after it is not a token. Driven at 1440 through
 * the verification harness: the select is 176px wide with 129px of room once its
 * arrow and padding are counted, and the widest bracketed option measured 154px
 * in Korean and 199px in English, clipping by 25px and by 70px.
 *
 * WHAT THE SELECT GIVES UP THE ROW TOOK BACK. A pick's label was the whole of
 * what `describeDetails` printed, so the entry's row read `SI 차원 압력 · SI 변환
 * 계수 133.32236842105263` and the exponents were on no screen here at all. That
 * was a cost this file accepted and then stopped having to: `FieldPick.longForm`
 * carries the spelled-out form, the select ignores it and both row walks print
 * it, so the row now reads `SI 차원 압력 (kg·m⁻¹·s⁻²) · SI 변환 계수
 * 1.333224×10²`.
 *
 * THE FACTOR HALF OF THAT LINE IS `siFactorText`'S AND USED TO BE
 * `String`'S, which is D242 and is also what closed the wrap this paragraph
 * recorded. It said the bracket stays with its quantity on every row and only
 * the factor wraps, at 400; the factor was up to 262px of a 400px line and six
 * of the twenty-seven broke mid-figure there. Re-measured through
 * `fixtures/fact-break.mjs` on all 27 rows at 1440 and 400 after the notation
 * changed: the widest factor fact is 162px, no fact breaks at either width, and
 * the page is 120px shorter at 400.
 *
 * The owner asked for the exponents by writing them out, 예를 들어서 W라고 하면
 * kg*m^2/s^3 이잖음, so a row naming only 전력 would have asked him to trust that
 * he and this file agree about what 전력 means. That is the same argument that
 * made the stored value the exponents rather than a quantity key.
 *
 * FIFTEEN AND CLOSED, in the order the lab writes them: the four it writes most,
 * then the rest by kind, then the dimensionless one last. A quantity nobody here
 * measures would be an option a manager has to read past to reach 압력, which is
 * `SI_PREFIXES`'s own argument against offering the whole SI run.
 *
 * 주파수·회전수 IS ONE OPTION AND NOT TWO. Hz and rpm share `s-1` because a
 * revolution is a count and not an SI quantity, so a rotational frequency has
 * the dimension of a frequency. Two options carrying one string would be a
 * select whose answer the page cannot read back.
 */
export const SI_DIMENSIONS = [
  { canonical: "s1", label: "betaSiDimensionTime" },
  { canonical: "m1", label: "betaSiDimensionLength" },
  { canonical: "kg1 m-1 s-2", label: "betaSiDimensionPressure" },
  { canonical: "K1", label: "betaSiDimensionTemperature" },
  { canonical: "kg1 m2 s-3", label: "betaSiDimensionPower" },
  { canonical: "A1", label: "betaSiDimensionCurrent" },
  { canonical: "kg1 m2 s-3 A-1", label: "betaSiDimensionVoltage" },
  { canonical: "s-1", label: "betaSiDimensionFrequency" },
  { canonical: "m2", label: "betaSiDimensionArea" },
  { canonical: "m1 s-1", label: "betaSiDimensionSpeed" },
  { canonical: "m3 s-1", label: "betaSiDimensionVolumeFlow" },
  { canonical: "m-2 s1 A1", label: "betaSiDimensionArealCharge" },
  { canonical: "kg1 s-2", label: "betaSiDimensionArealEnergy" },
  { canonical: "m-3 mol1", label: "betaSiDimensionConcentration" },
  { canonical: "1", label: "betaSiDimensionNone" },
] as const satisfies readonly { readonly canonical: string; readonly label: DictKey }[];

export type SiDimension = (typeof SI_DIMENSIONS)[number]["canonical"];

/**
 * The canonical strings alone, for the schema that refuses anything else and the
 * select that offers them.
 *
 * Read off the list rather than written again, which is `SI_PREFIX_SYMBOLS`'s
 * reason one block up: the two cannot come to differ in a way that lets a box
 * offer an answer the save refuses.
 */
export const SI_DIMENSION_VALUES: readonly SiDimension[] = SI_DIMENSIONS.map(
  (dimension) => dimension.canonical,
);

/**
 * The affine map one unit carries: `SI = factor × value + offset`.
 *
 * The offset is a number rather than optional here although the stored field is
 * optional, because a unit that needs none has an offset of zero and that is a
 * fact rather than a gap. `siConversionOf` is what turns the absent field into
 * it, so nothing downstream branches on whether a manager typed a zero.
 */
export interface SiConversion {
  readonly factor: number;
  readonly offset: number;
}

/** What the admin's three boxes are called on the row, typed against the catalog's own field table so a rename fails tsc rather than reading nothing. */
export const SI_DIMENSION_KEY = "siDimension";
export const SI_FACTOR_KEY = "siFactor";
export const SI_OFFSET_KEY = "siOffset";

/**
 * The quantity a unit entry publishes, as its canonical exponent string, or
 * null for a unit nobody has said what kind of thing it measures.
 *
 * Null rather than `"1"`, which is `siConversionOf`'s own reason one step over:
 * reading an unanswered box as dimensionless would be this file claiming
 * somebody said a thing is a count, and nobody said it. The manager puts the
 * symbol on the list and fills the rest in after, which is what every field on a
 * catalog entry is partial for.
 *
 * A string that is not on the list reads as null too, for the reason
 * `siConversionOf` refuses a factor it already bounded on write: a row on disk
 * is history and no stored reader on this surface keeps a bound, so a value
 * written by a later version or edited in by hand converts to nothing rather
 * than to a dimension this code cannot name.
 */
export function siDimensionOf(details: CatalogDetails): string | null {
  const dimension = details[SI_DIMENSION_KEY];
  return typeof dimension === "string" &&
    (SI_DIMENSION_VALUES as readonly string[]).includes(dimension)
    ? dimension
    : null;
}

const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** One `kg1`-shaped term, or nothing. An exponent is signed, never zero and never absent, which is the stored form's own rule. */
const DIMENSION_TERM = /^([A-Za-z]+)(-?[1-9][0-9]*)$/;

/**
 * One canonical string as a person writes a dimension: `kg1 m2 s-3` is
 * `kg·m²·s⁻³`. Null for a string this cannot read.
 *
 * TWO READERS, AND ONE OF THEM IS ALREADY HERE. catalog-details.ts calls this
 * once per quantity to build each pick's `longForm`, which is what puts the
 * exponents on every row of the units tab; the option labels still name only
 * their quantity, because the select has no room for a bracket and the figures
 * above say by how much.
 *
 * The other reader is the one the dimension was asked for: 나중에 공정이력 보관
 * 기능 추가했을 때 값을 쉽게 활용. It holds a canonical string out of a row whose
 * catalog entry it may not have, and it still has to print the thing. So this
 * stays a function of the string alone and takes nothing from the catalog.
 *
 * Derived from the stored string rather than kept as a second spelling per
 * quantity, so there is one place the exponents are written and it is the
 * record itself.
 *
 * The exponent 1 is dropped, because `m¹` is how nobody writes a metre, and the
 * dimensionless `1` passes through as itself: it is the one spelling with no
 * symbol to put an exponent on.
 */
export function siDimensionText(canonical: string): string | null {
  if (canonical === "1") return "1";
  const written: string[] = [];
  for (const term of canonical.split(" ")) {
    const parsed = DIMENSION_TERM.exec(term);
    if (parsed === null) return null;
    const [, symbol, exponent] = parsed;
    if (!(SI_BASE_UNITS as readonly string[]).includes(symbol)) return null;
    written.push(exponent === "1" ? symbol : `${symbol}${superscript(exponent)}`);
  }
  return written.join("·");
}

function superscript(exponent: string): string {
  return [...exponent]
    .map((character) => (character === "-" ? "⁻" : SUPERSCRIPT_DIGITS[Number(character)]))
    .join("");
}

/**
 * How many significant digits a printed factor carries.
 *
 * SEVEN, WHICH IS WHERE THE DEFINITIONS THEMSELVES ARE TABULATED. A factor is a
 * definition and not a measurement, so the digit count is not a question about
 * this lab's precision; it is a question about how many digits say which
 * definition this is. NIST SP 811's own conversion table answers it at seven:
 * a torr is 1.333224 E+02 pascals and a psi is 6.894757 E+03, and those are the
 * two figures a manager checking this list against a reference would have in
 * front of them. Both come out character for character at seven and neither
 * does at six.
 *
 * Seven also leaves the lab's two repeating factors legible as what they are.
 * A sixtieth is 1.666667×10⁻², which reads as a sixtieth; 1.67×10⁻² does not.
 *
 * WHAT IT IS NOT IS THE STORED VALUE. `siConversionOf` hands `toSi` the full
 * double and nothing here touches the row, which is the whole of why truncating
 * is allowed at all: the screen stops quoting seventeen digits of a conversion
 * nobody typed, and the arithmetic keeps every one of them.
 */
const FACTOR_DIGITS = 7;

/**
 * One SI conversion factor as a row writes it: a significand and a power of
 * ten, as `1.666667×10⁻⁸`.
 *
 * D242 IS A COMPARISON AND NOT A ROUNDING, which is what decides the form.
 * `String(factor)` is JavaScript's and switches to an exponent below 1e-6, so
 * sccm printed `1.6666666666666667e-8` and slm printed
 * `0.000016666666666666667` on the same screen, in the same column, for two
 * units of one quantity. 0042's own comment names `1 slm = 1000 sccm` as the
 * one comparison the lab will actually want, and no reader gets it out of those
 * two strings. Here they are `1.666667×10⁻⁵` and `1.666667×10⁻⁸`: one
 * significand, read once, and three steps of exponent between them.
 *
 * EVERY ROW IN THIS NOTATION AND NOT A THRESHOLD, which is a measurement rather
 * than a preference. A threshold keeps a plain decimal on one side and an
 * exponent on the other, so it splits any pair that straddles it, and the live
 * list has a pair across every candidate. Swept over the eight quantities that
 * have more than one unit, every power of ten from 1e-7 to 1e0 splits at least
 * one of them: 1e-6 splits slm from sccm, which is the row itself, and 1e-3
 * splits m² from cm². The first threshold that splits nothing is 1e-8, which is
 * under sccm's own factor and so makes every row a plain decimal, where mm²
 * already reads 0.000001 and the write schema's floor of 1e-30 is thirty digits
 * after the point. So the only threshold that keeps a quantity's rows in one
 * notation is no threshold.
 *
 * THE `×10⁰` COMES OFF, for `siDimensionText`'s reason one block up: `1×10⁰` is
 * how nobody writes 1, exactly as `m¹` is how nobody writes a metre. Eleven of
 * the lab's twenty-seven units are the SI base unit of their quantity and carry
 * a factor of exactly 1, so this is the column's commonest row and it reads
 * `1`. It is the one spelling with no power on it, which is what an exponent of
 * zero means.
 *
 * The superscript is the same one the dimension beside it on the row is written
 * in, so `SI 차원 부피 유량 (m³·s⁻¹) · SI 변환 계수 1.666667×10⁻⁸` spells both
 * its exponents one way. No space around the `×`: the surface inherits
 * `overflow-wrap: anywhere`, a space is a break opportunity, and a factor split
 * across two lines is `withUnit`'s own defect in fact-run.ts.
 *
 * A non-finite factor prints as JavaScript spells it. JSON has no spelling for
 * one so no stored row can reach this, and the line is here so a bag built in
 * code cannot put `undefined` on a page.
 */
export function siFactorText(factor: number): string {
  if (!Number.isFinite(factor)) return String(factor);
  const [significand, exponent] = factor.toExponential(FACTOR_DIGITS - 1).split("e");
  const written = significand.replace(/\.?0+$/, "");
  const power = Number(exponent);
  return power === 0 ? written : `${written}×10${superscript(String(power))}`;
}

/**
 * The conversion a unit entry publishes, or null for one nobody has given a
 * factor yet.
 *
 * Null rather than a factor of 1, which would be this file claiming that an
 * unmeasured unit is the SI base unit. A manager puts the symbol on the list and
 * fills the arithmetic in after, which is what every field on a catalog entry is
 * partial for; what that costs is that a figure written in such a unit converts
 * to nothing, and `needsSiConversionNotice` in catalog-details.ts is the line on
 * the row that says so.
 *
 * A zero factor is refused for the reason a negative one is: multiplying by it
 * maps every figure to the offset, so it is not a unit, and the write guard
 * already demands a positive number. This checks it again because a row on disk
 * is history and no stored reader on this surface keeps a bound.
 */
export function siConversionOf(details: CatalogDetails): SiConversion | null {
  const factor = details[SI_FACTOR_KEY];
  if (typeof factor !== "number" || !Number.isFinite(factor) || factor <= 0) return null;
  const offset = details[SI_OFFSET_KEY];
  return { factor, offset: typeof offset === "number" && Number.isFinite(offset) ? offset : 0 };
}

/**
 * One figure in the SI base unit of its quantity, or null where the arithmetic
 * does not mean anything.
 *
 * NOTHING ON A PAGE READS THIS YET, said out loud rather than left for the next
 * reader to notice. The owner asked for the conversions to be managed and not
 * for a converted figure to be shown anywhere, so this is here as the one
 * executable statement of what the two stored numbers are: they earn their place
 * over a stored formula only if two numbers are enough, and this is where that
 * claim is checked. The next surface that compares two figures written in
 * different units calls it.
 *
 * A PREFIX ON AN OFFSET UNIT IS REFUSED RATHER THAN COMPUTED, which is the one
 * subtlety. `k` in front of `°C` would read as `1000 × v + 273.15`, and a
 * kilodegree Celsius is not a thing: the prefix scales the quantity and the
 * offset moves the zero, so applying both describes no measurement anybody made.
 * Celsius and Fahrenheit are the only offset units a lab writes and neither
 * takes a prefix, so refusing is the honest answer rather than a gap.
 */
export function toSi(
  value: number,
  prefix: SiPrefix | undefined,
  conversion: SiConversion,
): number | null {
  if (prefix === undefined) return conversion.factor * value + conversion.offset;
  if (conversion.offset !== 0) return null;
  const exponent = siPrefixExponentOf(prefix);
  return exponent === null ? null : conversion.factor * value * 10 ** exponent;
}
