import { describe, expect, it } from "vitest";
import { utf8Text } from "./flow-file-bytes";

/** A picked file's bytes, before any of it is read as JSON. */

const bytes = (...values: readonly number[]) => new Uint8Array(values).buffer;

describe("a file's bytes as text", () => {
  it.each([
    ["Korean", new TextEncoder().encode('{"note": "세정 금지"}').buffer, '{"note": "세정 금지"}'],
    ["a byte order mark, which comes off", bytes(0xef, 0xbb, 0xbf, 0x7b, 0x7d), "{}"],
    ["nothing at all", bytes(), ""],
  ])("are read as UTF-8: %s", (_what, held, text) => {
    expect(utf8Text(held as ArrayBuffer)).toBe(text);
  });

  it.each([
    ["CP949", bytes(0x22, 0xbc, 0xbc, 0xc1, 0xa4, 0x22)],
    ["UTF-16 with its mark", bytes(0xff, 0xfe, 0x7b, 0x00, 0x7d, 0x00)],
    ["a letter cut in half at the end", bytes(0x22, 0xec, 0x84)],
  ])("are not guessed at when they are not: %s", (_what, held) => {
    expect(utf8Text(held)).toBeNull();
  });
});
