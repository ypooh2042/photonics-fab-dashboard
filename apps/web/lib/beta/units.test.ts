import { describe, expect, it } from "vitest";
import { dictionary, type DictKey } from "@/lib/i18n";
import { detailsWriteSchema, needsSiConversionNotice, readStoredDetails } from "./catalog-details";
import {
  SI_BASE_UNITS,
  SI_DIMENSIONS,
  SI_DIMENSION_KEY,
  SI_DIMENSION_VALUES,
  SI_FACTOR_KEY,
  SI_OFFSET_KEY,
  SI_PREFIXES,
  SI_PREFIX_SYMBOLS,
  siConversionOf,
  siDimensionOf,
  siDimensionText,
  siFactorText,
  siPrefixExponentOf,
  toSi,
} from "./units";

/**
 * The claim this file exists to check is the one that justified taking two
 * numbers instead of a formula: that two numbers are enough for every unit the
 * lab writes. So the conversions below are real units with their real figures,
 * not fixtures.
 */

describe("the prefixes in front of a unit", () => {
  it("is a closed list of powers of ten with no duplicate symbol", () => {
    expect(new Set(SI_PREFIX_SYMBOLS).size).toBe(SI_PREFIXES.length);
    for (const { symbol, exponent } of SI_PREFIXES) {
      expect(Number.isInteger(exponent), symbol).toBe(true);
      expect(symbol.length, symbol).toBe(1);
    }
  });

  /**
   * 단위 앞에 붙는 micro/mili/kilo/mega ... 도 선택하게 함, and the four the owner
   * named are the four asserted. The rest of the list is the fab's own run and
   * is held as an ordering rather than one by one.
   */
  it("carries the four the owner named at their real powers", () => {
    expect(siPrefixExponentOf("µ")).toBe(-6);
    expect(siPrefixExponentOf("m")).toBe(-3);
    expect(siPrefixExponentOf("k")).toBe(3);
    expect(siPrefixExponentOf("M")).toBe(6);
  });

  /** Ascending, so the select reads from smallest to largest rather than in the order somebody typed them. */
  it("offers them smallest first", () => {
    const exponents = SI_PREFIXES.map((prefix) => prefix.exponent);
    expect(exponents).toEqual([...exponents].sort((left, right) => left - right));
  });

  /**
   * Two symbols for one power of ten are two spellings of one prefix, and the
   * select would offer the designer a choice with no consequence.
   *
   * There is deliberately nothing here asserting that no member stands for "no
   * prefix at all". `as const` makes the exponents a union of literals and tsc
   * answers `exponent === 0` with "these types have no overlap", so the claim is
   * checked earlier and more strongly than a run of this file could.
   */
  it("gives each power of ten one symbol", () => {
    const exponents = SI_PREFIXES.map((prefix) => prefix.exponent);
    expect(new Set(exponents).size).toBe(exponents.length);
  });

  it("answers null for a symbol it does not carry", () => {
    expect(siPrefixExponentOf("h")).toBeNull();
    expect(siPrefixExponentOf("da")).toBeNull();
    expect(siPrefixExponentOf("")).toBeNull();
    expect(siPrefixExponentOf("K")).toBeNull();
  });
});

/**
 * 101325/760, which is what a torr is: one 760th of an atmosphere, where an
 * atmosphere is 101325 Pa exactly. Written as the division rather than as its
 * quotient, so the assertions below hold the stored number against the
 * definition instead of against a rounding of itself.
 */
const TORR_FACTOR = 101325 / 760;

/** One `kg1`-shaped term of a canonical dimension, parsed again here rather than imported, so the format is re-derived rather than trusted. */
const TERM = /^([A-Za-z]+)(-?[0-9]+)$/;

describe("the quantity a unit is a unit of", () => {
  it("names every quantity it offers in both languages", () => {
    for (const { label } of SI_DIMENSIONS) {
      expect(dictionary[label].ko.trim(), `${label} in Korean`).not.toBe("");
      expect(dictionary[label].en.trim(), `${label} in English`).not.toBe("");
    }
  });

  /**
   * A select offering one value twice is a box whose answer the page cannot read
   * back, and this is a live risk rather than a formality: Hz and rpm share
   * `s-1`, so the obvious list has an option for each and 주파수·회전수 is one
   * option because of it.
   */
  it("gives each quantity one option", () => {
    expect(new Set(SI_DIMENSION_VALUES).size).toBe(SI_DIMENSIONS.length);
  });

  /**
   * THIS IS THE TEST THAT MAKES THE FORM A FORMAT. Every other claim in this
   * file reads a canonical string; this one re-derives what canonical means, so
   * a hand-written `m^2 kg s-3` or a `m` with its exponent left off fails here
   * rather than becoming a sixteenth dimension nothing can compare.
   */
  it("writes every dimension in the one canonical form", () => {
    for (const { canonical } of SI_DIMENSIONS) {
      if (canonical === "1") continue;
      let previous = -1;
      for (const term of canonical.split(" ")) {
        const parsed = TERM.exec(term);
        expect(parsed, `${canonical}: ${term}`).not.toBeNull();
        const [, symbol, exponent] = parsed ?? ["", "", ""];
        const at = (SI_BASE_UNITS as readonly string[]).indexOf(symbol);
        expect(at, `${canonical}: ${symbol} is not an SI base unit`).toBeGreaterThan(-1);
        // Strictly increasing, which holds the base-unit order and the absence
        // of a repeated symbol in one comparison.
        expect(at, `${canonical}: ${symbol} is out of order or written twice`).toBeGreaterThan(
          previous,
        );
        previous = at;
        expect(Number.isInteger(Number(exponent)), `${canonical}: ${exponent}`).toBe(true);
        expect(Number(exponent), `${canonical}: an exponent of zero is not written`).not.toBe(0);
      }
    }
  });

  /** The dimensionless unit is the one spelling with no symbol in it, and it is on the list exactly once. */
  it("spells a dimensionless unit as the single character 1", () => {
    expect(SI_DIMENSIONS.filter(({ canonical }) => canonical === "1")).toHaveLength(1);
    for (const { canonical } of SI_DIMENSIONS) {
      expect(/[A-Za-z]/.test(canonical) || canonical === "1", canonical).toBe(true);
    }
  });

  /**
   * THE OPTIONS NAME THEIR QUANTITY AND CARRY NO EXPONENTS, which is a figure
   * and not a preference. These labels first read `압력 (kg·m⁻¹·s⁻²)`, and
   * driven at 1440 the select gives 129px of room where the widest of those
   * measured 154px in Korean and 199px in English. A bracket arriving back here
   * is a clipped option, so this is the measurement kept as an assertion.
   */
  it("names each quantity in a word the select has room for", () => {
    for (const { label } of SI_DIMENSIONS) {
      expect(dictionary[label].ko, `${label} in Korean`).not.toContain("(");
      expect(dictionary[label].en, `${label} in English`).not.toContain("(");
    }
  });

  /**
   * A LENGTH AND NOT ONLY A BRACKET, because the bracket was one way to overrun
   * this box and a long word is the other. English has 10px left.
   *
   * Driven at 1440 on `?tab=unit` with the add form open: the select is 176px
   * with 129px of room once its arrow and padding come off, and the widest
   * option of the fifteen measures 119px in English, `Charge per area`, and
   * 91px in Korean, `면적당 전하량`. So the budget below is each language's own
   * widest label as it stands, and nothing on this list has spare room.
   *
   * A COUNT OF CHARACTERS IS A PROXY AND THE PROXY IS THE POINT. Only a browser
   * knows what a string measures in the box's own font, so this cannot be the
   * real bound; what it can do is refuse to let a sixteenth quantity be added
   * on the quiet. **If this fails, re-drive `control-fab drive fields` on that
   * tab in both languages and read `clipped`, rather than raising the number.**
   * Shortening the name is usually the honest answer, which is what
   * `Frequency and rotation` became when it overran by 35px.
   */
  it("keeps every quantity inside the width that was actually measured", () => {
    const widest = (pick: (entry: { ko: string; en: string }) => string) =>
      Math.max(...SI_DIMENSIONS.map(({ label }) => [...pick(dictionary[label])].length));
    expect(widest((entry) => entry.ko), "Korean, measured at 91px of 129px").toBeLessThanOrEqual(7);
    expect(widest((entry) => entry.en), "English, measured at 119px of 129px").toBeLessThanOrEqual(
      15,
    );
  });
});

describe("the dimension a unit entry publishes", () => {
  const pressure = SI_DIMENSIONS.find(({ label }) => label === "betaSiDimensionPressure")?.canonical;

  it("reads a listed dimension back as it was stored", () => {
    expect(pressure).toBeDefined();
    expect(siDimensionOf({ [SI_DIMENSION_KEY]: pressure })).toBe(pressure);
  });

  /**
   * An unanswered box is null rather than `"1"`, which is `siConversionOf`'s own
   * rule: calling an unanswered unit dimensionless is a claim nobody made. A
   * value this version does not know reads as null for the other half of that
   * rule, which is that a row on disk is history and this reader keeps no bound.
   */
  it("answers null for anything it cannot name a quantity from", () => {
    expect(siDimensionOf({})).toBeNull();
    expect(siDimensionOf({ [SI_DIMENSION_KEY]: "kg·m²/s³" })).toBeNull();
    expect(siDimensionOf({ [SI_DIMENSION_KEY]: "m^2 kg s^-3" })).toBeNull();
    expect(siDimensionOf({ [SI_DIMENSION_KEY]: "" })).toBeNull();
    expect(siDimensionOf({ [SI_DIMENSION_KEY]: 3 })).toBeNull();
    expect(siDimensionOf({ [SI_FACTOR_KEY]: 1 })).toBeNull();
  });
});

describe("a dimension as a person writes it", () => {
  it("prints the exponents of the units this lab writes", () => {
    expect(siDimensionText("kg1 m2 s-3")).toBe("kg·m²·s⁻³");
    expect(siDimensionText("kg1 m2 s-3 A-1")).toBe("kg·m²·s⁻³·A⁻¹");
    expect(siDimensionText("m-2 s1 A1")).toBe("m⁻²·s·A");
    expect(siDimensionText("m3 s-1")).toBe("m³·s⁻¹");
  });

  /** An exponent of 1 comes off, because `m¹` is how nobody writes a metre, and `1` is the whole of a dimensionless unit. */
  it("drops an exponent of one and leaves the dimensionless spelling alone", () => {
    expect(siDimensionText("m1")).toBe("m");
    expect(siDimensionText("K1")).toBe("K");
    expect(siDimensionText("1")).toBe("1");
  });

  it("answers null for a string it cannot read as exponents", () => {
    expect(siDimensionText("kg·m²/s³")).toBeNull();
    expect(siDimensionText("m^2")).toBeNull();
    // The exponent is always written, so a bare symbol is not this format.
    expect(siDimensionText("m")).toBeNull();
    expect(siDimensionText("W1")).toBeNull();
    expect(siDimensionText("")).toBeNull();
  });
});

/**
 * D242, which is a comparison and not a rounding.
 *
 * THE FACTORS BELOW ARE THE LIVE SET, read out of the lab's own catalog on
 * 2026-11-29 with `sqlite3 'file:data/fab_dashboard.sqlite?mode=ro'`, and they
 * are here because the two ends of that range are what the notation had to
 * span: `bar` at 1e5 and `sccm` at 1.6666666666666667e-8, thirteen decades
 * apart. They are 0042's seed, so the same figures reach these tests and the
 * live rows from one place in the repository and one place on disk.
 *
 * The eleven units whose factor is exactly 1 are one entry here. They are the
 * SI base unit of their own quantity, so they all print the same thing and
 * repeating them eleven times would say nothing an eleventh time.
 */
describe("a conversion factor as a row writes it", () => {
  const LIVE_FACTORS = {
    "%": 0.01,
    "C/cm²": 10000,
    "J/cm²": 10000,
    Torr: 133.32236842105263,
    bar: 100000,
    "cm²": 0.0001,
    h: 3600,
    inch: 0.0254,
    "m/min": 0.016666666666666666,
    min: 60,
    "mm²": 0.000001,
    "mol/L": 1000,
    psi: 6894.757293168362,
    rpm: 0.016666666666666666,
    sccm: 1.6666666666666667e-8,
    slm: 1.6666666666666667e-5,
    "the SI base unit of its own quantity": 1,
  } as const;

  /**
   * The comparison 0042's own comment names as the one the lab will actually
   * want: 1 slm is 1000 sccm.
   *
   * Asserted as the two strings AND as the one significand they share, because
   * the second is what makes the first readable. A reader gets the factor of a
   * thousand out of two exponents three apart; out of
   * `1.6666666666666667e-8` beside `0.000016666666666666667`, which is what
   * this column held, nobody gets it at all.
   */
  it("puts the thousand between slm and sccm on the screen", () => {
    expect(siFactorText(LIVE_FACTORS.slm)).toBe("1.666667×10⁻⁵");
    expect(siFactorText(LIVE_FACTORS.sccm)).toBe("1.666667×10⁻⁸");
    const [slmSignificand] = siFactorText(LIVE_FACTORS.slm).split("×");
    const [sccmSignificand] = siFactorText(LIVE_FACTORS.sccm).split("×");
    expect(slmSignificand).toBe(sccmSignificand);
  });

  /** Both ends of the live range, which is the pair a format has to hold at once. */
  it("holds the largest and the smallest factor the lab writes", () => {
    expect(siFactorText(LIVE_FACTORS.bar)).toBe("1×10⁵");
    expect(siFactorText(LIVE_FACTORS.sccm)).toBe("1.666667×10⁻⁸");
  });

  /**
   * ONE NOTATION FOR THE WHOLE COLUMN, which is the invariant D242 was, and the
   * one a later unit could quietly take back by reintroducing a threshold.
   *
   * Every row is a significand between one and ten, to at most seven digits,
   * and then a power of ten unless that power is zero. The leading digit is
   * what carries the invariant: a row of leading zeros cannot satisfy it and
   * neither can an `e`, so the two spellings this column held are both refused
   * and the last two assertions are what say so.
   */
  it("writes every live factor in the one form", () => {
    const FORM = /^[1-9](\.\d{1,6})?(×10⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)?$/;
    for (const [unit, factor] of Object.entries(LIVE_FACTORS)) {
      expect(siFactorText(factor), unit).toMatch(FORM);
    }
    expect(String(LIVE_FACTORS.sccm)).not.toMatch(FORM);
    expect(String(LIVE_FACTORS.slm)).not.toMatch(FORM);
  });

  /** A seven-digit significand separates every factor on the list from every other one, so the screen loses no row to rounding. */
  it("keeps two different factors two different strings", () => {
    const written = Object.values(LIVE_FACTORS).map(siFactorText);
    const distinct = new Set(Object.values(LIVE_FACTORS));
    expect(new Set(written).size).toBe(distinct.size);
  });

  /**
   * The two factors a manager would check against a reference table, at the
   * digits NIST SP 811 tabulates them to: a torr is 1.333224 E+02 pascals and
   * a psi is 6.894757 E+03.
   */
  it("reproduces the tabulated definition of the two derived pressures", () => {
    expect(siFactorText(LIVE_FACTORS.Torr)).toBe("1.333224×10²");
    expect(siFactorText(LIVE_FACTORS.psi)).toBe("6.894757×10³");
  });

  /** A power of zero comes off, for the reason an exponent of one comes off a dimension: `1×10⁰` is how nobody writes 1. */
  it("writes the SI base unit's own factor as 1", () => {
    expect(siFactorText(1)).toBe("1");
    expect(siFactorText(60)).toBe("6×10¹");
    expect(siFactorText(3600)).toBe("3.6×10³");
    expect(siFactorText(0.0254)).toBe("2.54×10⁻²");
  });

  /**
   * The write schema's own floor and ceiling, which is the range a stored row
   * can legally hold rather than the one it holds today. Both are the same
   * handful of characters here; written out they would be thirty leading zeros
   * and thirty-one digits.
   */
  it("stays short at the bounds the write guard allows", () => {
    expect(siFactorText(1e-30)).toBe("1×10⁻³⁰");
    expect(siFactorText(1e30)).toBe("1×10³⁰");
  });

  /**
   * TRUNCATING IS A SCREEN AND NOT A ROW, which is the claim that lets the
   * screen truncate at all. The conversion a reader of a stored figure is
   * handed carries every digit the manager's row carries, and `toSi` is what
   * spends them.
   */
  it("leaves the stored factor and the arithmetic at full precision", () => {
    const stored = { [SI_FACTOR_KEY]: LIVE_FACTORS.Torr };
    expect(siConversionOf(stored)).toEqual({ factor: 133.32236842105263, offset: 0 });
    expect(toSi(760, undefined, { factor: LIVE_FACTORS.Torr, offset: 0 })).toBe(101325);
    expect(siFactorText(LIVE_FACTORS.Torr)).not.toContain("133.32236842105263");
  });
});

/**
 * The claim the whole dimension field was added for: 그래야 나중에 공정이력 보관
 * 기능 추가했을 때 값을 쉽게 활용하지 않을까 싶어서. Two units of one quantity
 * carry one string and two units of different quantities do not, so a later
 * process history decides whether two figures are comparable by comparing two
 * strings.
 *
 * Written as the quantity each seeded symbol is a unit of, so the exponents are
 * never typed here: the canonical strings come out of SI_DIMENSIONS, which is
 * the one place they are written.
 */
describe("two figures being comparable at all", () => {
  const QUANTITY_OF = {
    Torr: "betaSiDimensionPressure",
    Pa: "betaSiDimensionPressure",
    W: "betaSiDimensionPower",
    sccm: "betaSiDimensionVolumeFlow",
    slm: "betaSiDimensionVolumeFlow",
    Hz: "betaSiDimensionFrequency",
    rpm: "betaSiDimensionFrequency",
    "°C": "betaSiDimensionTemperature",
    K: "betaSiDimensionTemperature",
  } as const satisfies Readonly<Record<string, DictKey>>;

  /** What the seed stores for one symbol, built out of the list the form offers rather than out of the migration. */
  const storedFor = (symbol: keyof typeof QUANTITY_OF) => {
    const quantity = SI_DIMENSIONS.find(({ label }) => label === QUANTITY_OF[symbol]);
    expect(quantity, symbol).toBeDefined();
    return { [SI_DIMENSION_KEY]: quantity?.canonical };
  };

  it("gives two units of one quantity the same dimension", () => {
    for (const [left, right] of [
      ["Torr", "Pa"],
      ["sccm", "slm"],
      ["Hz", "rpm"],
      ["°C", "K"],
    ] as const) {
      expect(siDimensionOf(storedFor(left)), `${left} against ${right}`).toBe(
        siDimensionOf(storedFor(right)),
      );
    }
  });

  it("gives two units of different quantities different dimensions", () => {
    expect(siDimensionOf(storedFor("Torr"))).not.toBe(siDimensionOf(storedFor("W")));
    expect(siDimensionOf(storedFor("Hz"))).not.toBe(siDimensionOf(storedFor("K")));
  });
});

describe("what a unit entry says about itself", () => {
  it("reads the factor and treats an absent offset as no shift", () => {
    expect(siConversionOf({ [SI_FACTOR_KEY]: 1e-3 })).toEqual({ factor: 1e-3, offset: 0 });
    expect(siConversionOf({ [SI_FACTOR_KEY]: 1, [SI_OFFSET_KEY]: 273.15 })).toEqual({
      factor: 1,
      offset: 273.15,
    });
  });

  /**
   * A unit nobody has given a factor converts to nothing, which is the state the
   * row's own notice is for. A zero or negative factor is refused on read as
   * well as on write, because this reader keeps no other bound and a row on disk
   * is history.
   */
  it("answers null for a unit whose factor says nothing", () => {
    expect(siConversionOf({})).toBeNull();
    expect(siConversionOf({ [SI_FACTOR_KEY]: 0 })).toBeNull();
    expect(siConversionOf({ [SI_FACTOR_KEY]: -1 })).toBeNull();
    expect(siConversionOf({ [SI_FACTOR_KEY]: "1e-3" })).toBeNull();
    expect(siConversionOf({ [SI_FACTOR_KEY]: Number.POSITIVE_INFINITY })).toBeNull();
    expect(siConversionOf({ [SI_OFFSET_KEY]: 273.15 })).toBeNull();
  });

  it("drops an unreadable offset rather than refusing the unit over it", () => {
    expect(siConversionOf({ [SI_FACTOR_KEY]: 1, [SI_OFFSET_KEY]: "a bit" })).toEqual({
      factor: 1,
      offset: 0,
    });
  });

  it("tells the manager which units convert to nothing and says nothing about any other catalog", () => {
    expect(needsSiConversionNotice({ catalogKey: "unit", details: {} })).toBe(true);
    expect(needsSiConversionNotice({ catalogKey: "unit", details: { [SI_FACTOR_KEY]: 1e-3 } })).toBe(
      false,
    );
    // A film carries a figure under a different key and is owed no such line.
    expect(needsSiConversionNotice({ catalogKey: "film", details: {} })).toBe(false);
  });
});

describe("one figure taken to SI", () => {
  /** The owner's own two examples, which are the two shapes a conversion comes in. */
  it("converts a scaled unit and an offset one", () => {
    const mm = { factor: 1e-3, offset: 0 };
    expect(toSi(5, undefined, mm)).toBeCloseTo(5e-3, 12);
    const celsius = { factor: 1, offset: 273.15 };
    expect(toSi(400, undefined, celsius)).toBeCloseTo(673.15, 10);
  });

  /** The prefix is what lets the admin publish one row per base unit rather than one per magnitude. */
  it("applies the prefix on top of the unit's own factor", () => {
    const metre = { factor: 1, offset: 0 };
    expect(toSi(170, "n", metre)).toBeCloseTo(1.7e-7, 15);
    expect(toSi(2, "µ", metre)).toBeCloseTo(2e-6, 15);
    const torr = { factor: 133.322, offset: 0 };
    expect(toSi(5, "m", torr)).toBeCloseTo(0.66661, 10);
  });

  /**
   * A kilodegree Celsius is not a measurement anybody made, so the pair is
   * refused rather than computed. Celsius and Fahrenheit are the only offset
   * units a lab writes and neither takes a prefix.
   */
  it("refuses a prefix in front of an offset unit", () => {
    expect(toSi(400, "k", { factor: 1, offset: 273.15 })).toBeNull();
    // Without the prefix the same unit converts, so what is refused is the pair.
    expect(toSi(400, undefined, { factor: 1, offset: 273.15 })).toBeCloseTo(673.15, 10);
  });

  /**
   * THE ROUND TRIP THE DIMENSION WAS ADDED FOR, which is a pressure written two
   * ways coming out as one number. The figures are made up rather than taken off
   * the lab's own rows, which is this file's rule for a figure nobody measured.
   *
   * The literal is the one the seed stores, and it is asserted against the
   * definition it was derived from rather than beside it, so a transcription
   * that dropped a digit fails here.
   */
  it("takes a pressure written in two units to one SI number", () => {
    expect(133.32236842105263).toBe(TORR_FACTOR);
    const torr = { factor: TORR_FACTOR, offset: 0 };
    const pascal = { factor: 1, offset: 0 };
    expect(toSi(1, undefined, torr)).toBeCloseTo(101325 / 760, 10);
    expect(toSi(3, undefined, torr)).toBeCloseTo(toSi(3 * TORR_FACTOR, undefined, pascal) ?? 0, 10);
  });

  /**
   * The whole argument for seeding unprefixed symbols: a spelling the lab
   * actually writes is a prefix the select already offers in front of a row the
   * seed holds, so `mTorr` and `nm` need no rows of their own.
   */
  it("rebuilds a prefixed spelling the lab writes from a seeded base unit", () => {
    expect(toSi(1, "m", { factor: TORR_FACTOR, offset: 0 })).toBeCloseTo((101325 / 760) * 1e-3, 12);
    expect(toSi(1, "n", { factor: 1, offset: 0 })).toBeCloseTo(1e-9, 18);
  });
});

describe("the write guard on a unit entry", () => {
  const unit = detailsWriteSchema("unit");

  it("takes a symbol with no arithmetic yet, which is how a list gets filled in", () => {
    expect(unit.safeParse({}).success).toBe(true);
  });

  it("takes the real figures of the units this lab writes", () => {
    expect(unit.safeParse({ [SI_FACTOR_KEY]: 1e-9 }).success).toBe(true);
    expect(unit.safeParse({ [SI_FACTOR_KEY]: 1, [SI_OFFSET_KEY]: 273.15 }).success).toBe(true);
    expect(unit.safeParse({ [SI_FACTOR_KEY]: 5 / 9, [SI_OFFSET_KEY]: -459.67 }).success).toBe(true);
  });

  /** A factor of zero maps every figure to the offset and a negative one inverts the quantity, so neither is a unit. */
  it("refuses a factor that is not a positive number", () => {
    expect(unit.safeParse({ [SI_FACTOR_KEY]: 0 }).success).toBe(false);
    expect(unit.safeParse({ [SI_FACTOR_KEY]: -1e-3 }).success).toBe(false);
  });

  it("refuses a field this catalog does not have", () => {
    expect(unit.safeParse({ siExpression: "x * 1e-3" }).success).toBe(false);
  });

  /** The read side keeps the shape and none of the bounds, which is the rule every stored reader on this surface keeps. */
  it("reads a stored row back without its bounds and drops what it does not name", () => {
    expect(readStoredDetails("unit", { [SI_FACTOR_KEY]: -1, siExpression: "x" })).toEqual({
      [SI_FACTOR_KEY]: -1,
    });
    expect(readStoredDetails("unit", { [SI_FACTOR_KEY]: "1e-3" })).toEqual({});
  });
});
