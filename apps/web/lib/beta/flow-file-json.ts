/**
 * The first half of reading a flow file: from pasted text to a JSON value, or to
 * the line where the text stops being JSON.
 *
 * ITS OWN SCANNER BESIDE `JSON.parse`, for four things that function does not
 * say. It does not always say where a text broke, and where it does the words
 * change between Node versions. It keeps the last of two equal keys in silence,
 * so a file that writes `params` twice loses one without a word. It rounds a
 * number it cannot hold, 1e-400 to 0, and hands back the rounded one. And its
 * recursion has no floor, so a megabyte of `[` is a stack the caller has to
 * survive. The scanner walks the text once, bounded in depth, and `JSON.parse`
 * still builds the value, so there is one reading of what the text means.
 *
 * WHAT AN ASSISTANT WRAPS AROUND A FILE IS TAKEN OFF AND NOTHING ELSE IS: a byte
 * order mark, the ``` fence of a chat answer and what the answer says around that
 * fence. An answer with two fenced files is not chosen between. Every other departure from JSON
 * is reported and never repaired, because a repair is this module guessing what
 * somebody's process says.
 */

/** Deeper than any flow (a layer sits seven levels down) and far short of the stack. */
export const MAX_JSON_DEPTH = 32;

export type JsonFault =
  | "empty"
  /** The first character cannot begin a JSON object: prose, or a different format. */
  | "notJson"
  /** The text ran out. What a cut-off answer looks like. */
  | "cutOff"
  | "trailingComma"
  | "missingComma"
  | "missingColon"
  | "comment"
  /** A single or a curly quote where JSON takes `"`. */
  | "wrongQuote"
  | "badText"
  | "badNumber"
  | "afterEnd"
  | "tooDeep"
  /** Two fenced files in one answer. */
  | "severalFiles"
  | "unexpected";

export interface RepeatedKey {
  readonly key: string;
  readonly line: number;
}

/**
 * A number that is another one once it is read: more digits than a double
 * keeps, too small to be anything but 0, or past the largest. It takes the
 * number's place in the value, so the box it was written in can say what was
 * written rather than what became of it.
 */
export class UnreadNumber {
  constructor(readonly source: string) {}
}

export type JsonReading =
  | {
      readonly ok: true;
      readonly value: unknown;
      readonly repeated: readonly RepeatedKey[];
      /** How many more keys are repeated than `repeated` holds. */
      readonly moreRepeated: number;
    }
  | { readonly ok: false; readonly fault: JsonFault; readonly line: number };

const OPENING_FENCE = /^\uFEFF?\s*```[^\n`]*(?:\n|$)/;
const FENCE = "```";
/** A fence on a line of its own with a file under it. No line inside a JSON text can begin with a fence, so this never matches within one. */
const FENCED_FILE = /^[ \t]*```[^\n`]*\n\s*(?=[{[])/gm;
const CLOSING_FENCE = /^[ \t]*```/gm;
/** Each repeat costs a walk to its line, so a file of nothing but repeats is not walked for all of them. */
const MAX_REPEATED = 20;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const WRONG_QUOTES = "'‘’“”`";

/** `90.10` as `901e-1`: the digits that count and the power of ten under the last of them. */
function plainDecimal(literal: string): string {
  const [, whole, fraction = "", power = "0"] = /^-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(literal) ?? [];
  if (whole === undefined) return literal;
  const digits = `${whole}${fraction}`.replace(/^0+/, "");
  if (digits === "") return "0";
  let end = digits.length;
  while (digits[end - 1] === "0") end -= 1;
  return `${digits.slice(0, end)}e${Number(power) - fraction.length + digits.length - end}`;
}

/** Whether the double a literal is read as is the number it says. */
function keepsNumber(literal: string): boolean {
  return plainDecimal(literal) === plainDecimal(String(Number(literal)));
}

interface Scanned {
  readonly repeated: readonly RepeatedKey[];
  readonly moreRepeated: number;
  readonly keepsNumbers: boolean;
}

/** `JSON.parse` with the literal beside each number, which TypeScript's own library does not type yet. */
type SourceReviver = (key: string, value: unknown, context: { readonly source?: string }) => unknown;

const withUnreadNumbers: SourceReviver = (_key, value, { source }) =>
  typeof value === "number" && source !== undefined && !keepsNumber(source) ? new UnreadNumber(source) : value;

class Fault extends Error {
  constructor(
    readonly fault: JsonFault,
    readonly at: number,
  ) {
    super(fault);
  }
}

/** Where the file itself starts and ends inside what was pasted. Offsets rather than a copy, so a line number counts the reader's own lines. */
function bounds(text: string): { readonly from: number; readonly to: number } {
  if (!/^\uFEFF?\s*[{[]/.test(text)) {
    const [file, another] = text.replace(/^\uFEFF/, " ").matchAll(FENCED_FILE);
    if (another !== undefined) throw new Fault("severalFiles", another.index);
    if (file !== undefined) {
      const from = file.index + file[0].length;
      CLOSING_FENCE.lastIndex = from;
      return { from, to: CLOSING_FENCE.exec(text)?.index ?? text.length };
    }
  }
  const opening = OPENING_FENCE.exec(text)?.[0].length ?? (text.startsWith("\uFEFF") ? 1 : 0);
  /* `trimEnd` and not a pattern ending in `\s*$`, which is quadratic on a long run of spaces. */
  const end = text.trimEnd().length;
  const closed = end - FENCE.length >= opening && text.startsWith(FENCE, end - FENCE.length);
  return { from: opening, to: closed ? end - FENCE.length : text.length };
}

function lineOf(text: string, at: number): number {
  let line = 1;
  for (let index = 0; index < at && index < text.length; index += 1) {
    if (text[index] === "\n") line += 1;
  }
  return line;
}

function scan(text: string, from: number, to: number): Scanned {
  const repeated: RepeatedKey[] = [];
  let repeats = 0;
  let keepsNumbers = true;
  let at = from;

  const peek = (): string | undefined => (at < to ? text[at] : undefined);
  const skipSpace = (): void => {
    while (at < to && " \t\r\n".includes(text[at])) at += 1;
    if (text.startsWith("//", at) || text.startsWith("/*", at) || peek() === "#") throw new Fault("comment", at);
  };
  const refuse = (fault: JsonFault): never => {
    const next = peek();
    if (next === undefined) throw new Fault("cutOff", Math.max(from, to - 1));
    throw new Fault(WRONG_QUOTES.includes(next) ? "wrongQuote" : fault, at);
  };

  function string(): string {
    const start = at;
    if (peek() !== '"') refuse("unexpected");
    at += 1;
    for (;;) {
      const next = peek();
      if (next === undefined) throw new Fault("cutOff", start);
      if (next < " ") throw new Fault("badText", at);
      if (next === '"') break;
      if (next === "\\") {
        const escape = /\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})/y;
        escape.lastIndex = at;
        const taken = escape.exec(text)?.[0];
        if (taken === undefined || at + taken.length > to) throw new Fault("badText", at);
        at += taken.length;
        continue;
      }
      at += 1;
    }
    at += 1;
    return JSON.parse(text.slice(start, at)) as string;
  }

  function number(): void {
    NUMBER.lastIndex = at;
    const taken = NUMBER.exec(text)?.[0];
    if (taken === undefined || at + taken.length > to) throw new Fault("badNumber", at);
    at += taken.length;
    /* `015`, `1.`, `10nm`: the figure ends where a figure may not. */
    if (/[\w.+-]/.test(peek() ?? "")) throw new Fault("badNumber", at);
    keepsNumbers &&= keepsNumber(taken);
  }

  function value(depth: number): void {
    skipSpace();
    const next = peek();
    if (next === "{" || next === "[") {
      if (depth >= MAX_JSON_DEPTH) throw new Fault("tooDeep", at);
      if (next === "{") members(depth + 1);
      else items(depth + 1);
      return;
    }
    if (next === '"') {
      string();
      return;
    }
    if (next !== undefined && /[-\d]/.test(next)) {
      number();
      return;
    }
    const word = ["true", "false", "null"].find((one) => text.startsWith(one, at) && at + one.length <= to);
    if (word === undefined) return refuse("unexpected");
    at += word.length;
  }

  /** After one entry: true when another follows. */
  function another(close: string): boolean {
    skipSpace();
    if (peek() === close) {
      at += 1;
      return false;
    }
    if (peek() !== ",") refuse("missingComma");
    const comma = at;
    at += 1;
    skipSpace();
    if (peek() === close) throw new Fault("trailingComma", comma);
    return true;
  }

  function opened(close: string): boolean {
    at += 1;
    skipSpace();
    if (peek() !== close) return true;
    at += 1;
    return false;
  }

  function members(depth: number): void {
    const seen = new Set<string>();
    if (!opened("}")) return;
    do {
      skipSpace();
      const start = at;
      const key = string();
      if (seen.has(key)) {
        repeats += 1;
        if (repeated.length < MAX_REPEATED) repeated.push({ key, line: lineOf(text, start) });
      }
      seen.add(key);
      skipSpace();
      if (peek() !== ":") refuse("missingColon");
      at += 1;
      value(depth);
    } while (another("}"));
  }

  function items(depth: number): void {
    if (!opened("]")) return;
    do value(depth);
    while (another("]"));
  }

  skipSpace();
  if (peek() === undefined) throw new Fault("empty", from);
  if (peek() !== "{" && peek() !== "[") throw new Fault("notJson", at);
  value(0);
  skipSpace();
  if (peek() !== undefined) throw new Fault("afterEnd", at);
  return { repeated, moreRepeated: repeats - repeated.length, keepsNumbers };
}

export function readJsonText(text: string): JsonReading {
  try {
    const { from, to } = bounds(text);
    const { repeated, moreRepeated, keepsNumbers } = scan(text, from, to);
    const file = text.slice(from, to);
    const value: unknown = keepsNumbers ? JSON.parse(file) : JSON.parse(file, withUnreadNumbers as never);
    return { ok: true, value, repeated, moreRepeated };
  } catch (error) {
    if (error instanceof Fault) return { ok: false, fault: error.fault, line: lineOf(text, error.at) };
    /* The scanner let through a text `JSON.parse` does not take, which
       flow-file-json.test.ts holds to be none. Still an answer and not a crash. */
    if (error instanceof SyntaxError) return { ok: false, fault: "unexpected", line: 1 };
    throw error;
  }
}
