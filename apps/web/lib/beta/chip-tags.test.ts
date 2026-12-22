import { describe, expect, it } from "vitest";
import { MAX_TAGS, carriesTag, settleTags, tagQueryOf, tagSearchHref } from "./chip-tags";

describe("settleTags", () => {
  const existing = ["Ring Bus", "grating"];

  it.each([
    ["new tags, trimmed, in the order typed", ["  taper  ", "mmi"], { ok: true, tags: ["taper", "mmi"] }],
    ["an existing tag typed in another case takes the stored spelling", ["ring bus"], { ok: true, tags: ["Ring Bus"] }],
    ["the same, with surrounding space", ["  GRATING "], { ok: true, tags: ["grating"] }],
    ["inner space is part of the tag, so it does not match", ["ring  bus"], { ok: true, tags: ["ring  bus"] }],
    ["blank entries are dropped", ["   ", "", "taper"], { ok: true, tags: ["taper"] }],
    ["an empty list clears", [], { ok: true, tags: [] }],
    ["duplicates ignoring case collapse to the first", ["Taper", "taper", "TAPER "], { ok: true, tags: ["Taper"] }],
    ["a duplicate of an existing spelling collapses too", ["RING BUS", "Ring Bus"], { ok: true, tags: ["Ring Bus"] }],
    ["40 characters is allowed", ["가".repeat(40)], { ok: true, tags: ["가".repeat(40)] }],
    ["over 40 characters is refused", ["taper", "a".repeat(41)], { ok: false }],
    ["40 after trimming is allowed", [` ${"a".repeat(40)} `], { ok: true, tags: ["a".repeat(40)] }],
  ] as const)("%s", (_case, typed, verdict) => {
    expect(settleTags(typed, existing)).toEqual(verdict);
  });

  it("counts characters, not UTF-16 units, as SQLite's length() does", () => {
    expect(settleTags(["😀".repeat(40)], [])).toEqual({ ok: true, tags: ["😀".repeat(40)] });
  });

  it(`holds at most ${MAX_TAGS} tags, counted after duplicates collapse`, () => {
    const full = Array.from({ length: MAX_TAGS }, (_, at) => `t${at}`);
    expect(settleTags([...full, "T0"], [])).toEqual({ ok: true, tags: full });
    expect(settleTags([...full, "one more"], [])).toEqual({ ok: false });
  });
});

describe("tagQueryOf", () => {
  it.each([
    [undefined, ""],
    ["  ring ", "ring"],
    [["ring", "bus"], "ring"],
    [[], ""],
  ] as const)("reads %j as %j", (param, query) => {
    expect(tagQueryOf(param)).toBe(query);
  });
});

describe("carriesTag", () => {
  it("matches any tag containing the query, ignoring case", () => {
    expect(carriesTag(["grating", "Ring Bus"], "ring")).toBe(true);
    expect(carriesTag(["grating", "Ring Bus"], "BUS")).toBe(true);
    expect(carriesTag(["grating"], "taper")).toBe(false);
    expect(carriesTag([], "ring")).toBe(false);
  });

  it("lets every flow through an empty query, untagged ones included", () => {
    expect(carriesTag([], "")).toBe(true);
  });
});

describe("tagSearchHref", () => {
  it("is the listing searched for that tag", () => {
    expect(tagSearchHref("Ring Bus")).toBe("/chips?tag=Ring%20Bus");
    expect(tagSearchHref("a&b")).toBe("/chips?tag=a%26b");
  });
});
