import { describe, expect, it } from "vitest";
import {
  choiceSchema,
  listedChoice,
  listedIdOf,
  listedLikeTyped,
  readDraftChoice,
  readStoredChoice,
  sameChoice,
  typedChoice,
  MAX_TYPED_CHOICE,
  type Choice,
} from "./choice";

/**
 * The compile-time half of the owner's rule.
 *
 * `둘 다 들어가는 상태는 만들 수 없어야 한다` is a statement about the type and
 * not about a validator, so this is the assertion that fails tsc the day
 * somebody widens Choice back into two optional fields. Extract answers never
 * while no member of the union carries both keys; a member that carried both
 * would make this type `false` and the assignment below would not compile.
 */
const bothIsUnrepresentable: Extract<Choice, { optionId: unknown; text: unknown }> extends never
  ? true
  : false = true;

describe("a choice holds one answer or the other", () => {
  it("cannot be typed to hold both an id and a typed string", () => {
    expect(bothIsUnrepresentable).toBe(true);
  });

  it("refuses a write carrying both halves", () => {
    expect(choiceSchema.safeParse({ kind: "listed", optionId: 3, text: "Ti" }).success).toBe(false);
    expect(choiceSchema.safeParse({ kind: "typed", optionId: 3, text: "Ti" }).success).toBe(false);
  });

  it("refuses a write with no discriminator at all", () => {
    expect(choiceSchema.safeParse({ optionId: 3 }).success).toBe(false);
    expect(choiceSchema.safeParse({ text: "Ti" }).success).toBe(false);
    expect(choiceSchema.safeParse(3).success).toBe(false);
  });

  it("accepts each half on its own", () => {
    expect(choiceSchema.parse({ kind: "listed", optionId: 3 })).toEqual(listedChoice(3));
    expect(choiceSchema.parse({ kind: "typed", text: "  Ti  " })).toEqual(typedChoice("Ti"));
  });

  it("refuses a typed answer that is blank or past the box", () => {
    expect(choiceSchema.safeParse({ kind: "typed", text: "   " }).success).toBe(false);
    expect(choiceSchema.safeParse({ kind: "typed", text: "x".repeat(MAX_TYPED_CHOICE) }).success).toBe(true);
    expect(choiceSchema.safeParse({ kind: "typed", text: "x".repeat(MAX_TYPED_CHOICE + 1) }).success).toBe(
      false,
    );
  });

  it("refuses an id that is not a positive whole number", () => {
    expect(choiceSchema.safeParse({ kind: "listed", optionId: 0 }).success).toBe(false);
    expect(choiceSchema.safeParse({ kind: "listed", optionId: -2 }).success).toBe(false);
    expect(choiceSchema.safeParse({ kind: "listed", optionId: 1.5 }).success).toBe(false);
  });
});

describe("reading a stored choice", () => {
  it("reads the union both halves are written in", () => {
    expect(readStoredChoice({ kind: "listed", optionId: 7 })).toEqual(listedChoice(7));
    expect(readStoredChoice({ kind: "typed", text: "Ti" })).toEqual(typedChoice("Ti"));
  });

  it("reads a bare id, which is what rows written before 0018 carry", () => {
    expect(readStoredChoice(7)).toEqual(listedChoice(7));
  });

  it("drops a stored value carrying both rather than picking one", () => {
    expect(readStoredChoice({ kind: "listed", optionId: 7, text: "Ti" })).toBeNull();
    expect(readStoredChoice({ optionId: 7, text: "Ti" })).toBeNull();
  });

  it("drops anything it cannot read, rather than throwing for the reader", () => {
    expect(readStoredChoice(undefined)).toBeNull();
    expect(readStoredChoice(null)).toBeNull();
    expect(readStoredChoice(0)).toBeNull();
    expect(readStoredChoice(1.5)).toBeNull();
    expect(readStoredChoice("Ti")).toBeNull();
    expect(readStoredChoice({ kind: "typed", text: "  " })).toBeNull();
    expect(readStoredChoice({ kind: "listed", optionId: "7" })).toBeNull();
    expect(readStoredChoice({ kind: "elsewhere", optionId: 7 })).toBeNull();
  });
});

/**
 * The one state that separates the two readers, which is the one a pen holds
 * between choosing 기타 and typing into it. A form drawing itself through the
 * stored reader loses that state on every keystroke and the option becomes
 * unusable, which is what the admin catalog's recipe form did.
 */
describe("reading a draft's own choice", () => {
  it("keeps 기타 with nothing typed into it, which the stored reader drops", () => {
    expect(readStoredChoice({ kind: "typed", text: "" })).toBeNull();
    expect(readDraftChoice({ kind: "typed", text: "" })).toEqual(typedChoice(""));
    expect(readDraftChoice({ kind: "typed", text: "   " })).toEqual(typedChoice(""));
  });

  it("leaves a box nobody answered unanswered rather than opening the free one", () => {
    expect(readDraftChoice(undefined)).toBeUndefined();
    expect(readDraftChoice(null)).toBeUndefined();
    expect(readDraftChoice("")).toBeUndefined();
  });

  it("reads every answer a row can carry exactly as the stored reader does", () => {
    expect(readDraftChoice({ kind: "listed", optionId: 7 })).toEqual(listedChoice(7));
    expect(readDraftChoice({ kind: "typed", text: "Ti" })).toEqual(typedChoice("Ti"));
    expect(readDraftChoice(7)).toEqual(listedChoice(7));
  });

  it("refuses the shapes the stored reader refuses for a reason of its own", () => {
    expect(readDraftChoice({ kind: "typed", optionId: 7, text: "" })).toBeUndefined();
    expect(readDraftChoice({ kind: "elsewhere", text: "" })).toBeUndefined();
    expect(readDraftChoice({ kind: "typed", text: 0 })).toBeUndefined();
  });
});

describe("what a choice answers to its readers", () => {
  it("gives an id only for the half that has one", () => {
    expect(listedIdOf(listedChoice(7))).toBe(7);
    expect(listedIdOf(typedChoice("Ti"))).toBeUndefined();
    expect(listedIdOf(undefined)).toBeUndefined();
  });

  it("compares two answers across both halves", () => {
    expect(sameChoice(listedChoice(7), listedChoice(7))).toBe(true);
    expect(sameChoice(listedChoice(7), listedChoice(8))).toBe(false);
    expect(sameChoice(typedChoice("Ti"), typedChoice("Ti"))).toBe(true);
    expect(sameChoice(typedChoice("Ti"), typedChoice("Au"))).toBe(false);
    expect(sameChoice(listedChoice(7), typedChoice("Ti"))).toBe(false);
    expect(sameChoice(undefined, undefined)).toBe(true);
    expect(sameChoice(undefined, listedChoice(7))).toBe(false);
  });
});

describe("a typed name the lab published later", () => {
  const options = [
    { id: 1, label: "SU-8 3005", labelEn: null },
    { id: 2, label: "지이피520에이", labelEn: "ZEP520A" },
  ];

  it("finds the entry whose Korean name reads the same, ignoring case and space", () => {
    expect(listedLikeTyped("  su-8 3005 ", options)?.id).toBe(1);
  });

  it("finds one by its English name too, because an entry carries two", () => {
    expect(listedLikeTyped("zep520a", options)?.id).toBe(2);
  });

  it("finds nothing for a name nobody published", () => {
    expect(listedLikeTyped("AZ5214E", options)).toBeNull();
    expect(listedLikeTyped("   ", options)).toBeNull();
  });
});
