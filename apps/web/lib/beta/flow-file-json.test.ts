import { describe, expect, it } from "vitest";
import { MAX_JSON_DEPTH, readJsonText } from "./flow-file-json";

/** The first half of reading a flow file: which line broke, and what an assistant's answer may arrive wrapped in. */

const FENCE = "```";

function faultOf(text: string) {
  const reading = readJsonText(text);
  return reading.ok ? null : { fault: reading.fault, line: reading.line };
}

describe("what is taken off before reading", () => {
  it.each([
    ["nothing", '{"a": 1}'],
    ["a byte order mark", '\uFEFF{"a": 1}'],
    ["a json fence", `${FENCE}json\n{"a": 1}\n${FENCE}`],
    ["a bare fence with space around it", `\n\n${FENCE}\n{"a": 1}\n${FENCE}\n\n`],
    ["a fence after a byte order mark", `\uFEFF${FENCE}json\r\n{"a": 1}\r\n${FENCE}`],
    ["an answer that talks around its fence", `고친 파일입니다.\n\n${FENCE}json\n{"a": 1}\n${FENCE}\n\n도즈를 바꿨습니다.`],
    ["a second fence that holds no file", `${FENCE}json\n{"a": 1}\n${FENCE}\n바꾼 곳:\n${FENCE}\n"a": 1\n${FENCE}`],
  ])("reads through %s", (_what, text) => {
    expect(readJsonText(text)).toEqual({ ok: true, value: { a: 1 }, repeated: [], moreRepeated: 0 });
  });

  it("counts lines from the pasted text's own first line, fence included", () => {
    expect(faultOf(`${FENCE}json\n{\n  "a": 1,\n}\n${FENCE}`)).toEqual({ fault: "trailingComma", line: 3 });
    expect(faultOf(`고쳤습니다.\n${FENCE}json\n{\n  "a": 1,\n}\n${FENCE}`)).toEqual({ fault: "trailingComma", line: 4 });
  });

  it("does not choose between two files in one answer", () => {
    const block = `${FENCE}json\n{"a": 1}\n${FENCE}\n`;
    expect(faultOf(`먼저:\n${block}다음:\n${block}`)).toEqual({ fault: "severalFiles", line: 6 });
  });
});

describe("what it says of a text that is not JSON", () => {
  it.each([
    ["an empty box", "  \n ", "empty", 1],
    ["an empty fence", `${FENCE}json\n${FENCE}`, "empty", 2],
    ["prose before the file", 'Here is the file:\n{"a": 1}', "notJson", 1],
    ["prose after the file", '{"a": 1}\nI changed the dose.', "afterEnd", 2],
    ["an answer that was cut off", '{\n  "steps": [\n    {"type": "etch"', "cutOff", 3],
    ["a text cut off inside a name", '{\n  "name": "ri', "cutOff", 2],
    ["a trailing comma in a list", "[\n1,\n2,\n]", "trailingComma", 3],
    ["a missing comma", '{\n"a": 1\n"b": 2\n}', "missingComma", 3],
    ["a missing colon", '{"a" 1}', "missingColon", 1],
    ["a line comment", '{\n// dose\n"a": 1}', "comment", 2],
    ["single quotes", "{\n'a': 1}", "wrongQuote", 2],
    ["curly quotes", "{\n“a”: 1}", "wrongQuote", 2],
    ["a key without quotes", "{\na: 1}", "unexpected", 2],
    ["a unit stuck to a figure", '{\n"a": 10nm}', "badNumber", 2],
    ["a leading zero", '{"a": 015}', "badNumber", 1],
    ["a line break inside a text", '{"a": "one\ntwo"}', "badText", 1],
    ["a word JSON has none of", '{"a": NaN}', "unexpected", 1],
  ])("names %s", (_what, text, fault, line) => {
    expect(faultOf(text)).toEqual({ fault, line });
  });

  it("reports a key written twice, where JSON.parse keeps the last in silence", () => {
    const reading = readJsonText('{\n"params": {"a": 1},\n"note": "x",\n"params": {}\n}');
    expect(reading).toMatchObject({ ok: true, repeated: [{ key: "params", line: 4 }] });
  });

  it("does not call one key in two objects a repeat", () => {
    expect(readJsonText('[{"a": 1}, {"a": 2}]')).toMatchObject({ repeated: [] });
  });

  it("stops at its depth instead of the stack's, on a megabyte of brackets", () => {
    expect(faultOf("[".repeat(1_000_000))).toEqual({ fault: "tooDeep", line: 1 });
    expect(faultOf('{"a":'.repeat(200_000))).toEqual({ fault: "tooDeep", line: 1 });
    const deepest = "[".repeat(MAX_JSON_DEPTH) + "]".repeat(MAX_JSON_DEPTH);
    expect(readJsonText(deepest).ok).toBe(true);
  });

  it.each([
    ["spaces", `{${" ".repeat(1_000_000)}x`],
    ["one key over and over", `{${'"a":1,'.repeat(150_000)}"a":1}`],
    ["fences", "``` ".repeat(250_000)],
    ["fences on lines of their own", "```\n".repeat(250_000)],
    ["fenced files", "```\n{}\n".repeat(120_000)],
    ["line breaks", `{"a":1}${"\n".repeat(1_000_000)}x`],
  ])("answers in linear time on a megabyte of %s", (_what, text) => {
    const began = performance.now();
    readJsonText(text);
    expect(performance.now() - began).toBeLessThan(1_000);
  });

  it("keeps __proto__ as a key of the value and touches no prototype", () => {
    const reading = readJsonText('{"__proto__": {"polluted": true}}');
    expect(reading.ok && Object.keys(reading.value as object)).toEqual(["__proto__"]);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });
});

it("takes exactly the texts JSON.parse takes, over a thousand damaged ones", () => {
  const whole = JSON.stringify(
    { a: [1, -2.5e3, { b: "x\\\"\u00e9\n", c: null }], d: true, e: "", f: [], g: {} },
    null,
    1,
  );
  const spare = ['"', ",", "}", "]", "{", "[", ":", "0", "-", "\\", "e", " ", "\n", "."];
  let seed = 7;
  const next = (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
  for (let round = 0; round < 4000; round += 1) {
    const at = next(whole.length);
    const damaged = whole.slice(0, at) + (round % 2 === 0 ? spare[next(spare.length)] : "") + whole.slice(at + (round % 3 === 0 ? 0 : 1));
    let taken = true;
    try {
      JSON.parse(damaged);
    } catch {
      taken = false;
    }
    /* A bare figure or word at the top is JSON and never a flow. */
    if (taken && !/^\s*[[{]/.test(damaged)) taken = false;
    expect(readJsonText(damaged).ok, damaged).toBe(taken);
  }
});
