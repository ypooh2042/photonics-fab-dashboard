import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { dictionary, type DictKey } from "@/lib/i18n";

/**
 * A FIGURE PRINTED IN FRONT OF A DICTIONARY WORD GOES THROUGH `countPhrase`.
 *
 * Korean has no plural, so `1 boxes missing` was invisible on the Korean site
 * and reached the English one at every count site written as
 * `${n} ${t("…")}`. This walks the beta surface with the type checker, because
 * what makes a site a count is that the expression is a number, and a grep
 * cannot tell `owed.length` from a name.
 *
 * It catches a number-typed expression followed, with only white space
 * between, by `t("key")` or `translate("key", …)`: in a template literal,
 * between JSX children, or as `withUnit(n, t("key"))`. A figure that itself
 * follows a word is an ordinal or a value, `Step 3 of 11` or `Stored layouts 3`,
 * and is not a count. It misses a word reached through a variable or a
 * non-literal key, a figure already turned into a string before it gets there,
 * and the old dashboard surface, whose keys are not `beta` ones.
 */

const WEB_ROOT = path.resolve(import.meta.dirname, "../..");
const ROOTS = ["app/(beta)", "app/api/beta", "lib/beta"];

/** Words whose English is the same at one and at many. */
const INVARIANT: readonly { key: DictKey; why: string }[] = [
  { key: "betaSlotsMinutes", why: "`min` is an abbreviation and does not inflect" },
  { key: "betaSlotsDeferMinutesLeft", why: "`min left` is the same abbreviation" },
  { key: "betaChipsDone", why: "`3/11 done` counts nothing with the word" },
];

function sourceFilesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFilesUnder(full);
    return /\.tsx?$/.test(full) && !/\.test\.tsx?$/.test(full) ? [full] : [];
  });
}

function program(): ts.Program {
  const configPath = path.join(WEB_ROOT, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, WEB_ROOT);
  const files = ROOTS.flatMap((root) => sourceFilesUnder(path.join(WEB_ROOT, root)));
  return ts.createProgram(files, { ...parsed.options, noEmit: true });
}

function unwrap(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node;
}

/** The key of `t("key")` or `translate("key", lang)`, or null. */
function wordKey(node: ts.Expression): string | null {
  const call = unwrap(node);
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return null;
  if (call.expression.text !== "t" && call.expression.text !== "translate") return null;
  const first = call.arguments[0];
  return first !== undefined && ts.isStringLiteral(first) ? first.text : null;
}

function rawCountSites(): string[] {
  const built = program();
  const checker = built.getTypeChecker();
  const isNumber = (node: ts.Expression): boolean => {
    const inner = unwrap(node);
    if (ts.isCallExpression(inner) && ts.isIdentifier(inner.expression) && inner.expression.text === "String") {
      return inner.arguments[0] !== undefined && isNumber(inner.arguments[0]);
    }
    return (checker.getTypeAtLocation(inner).flags & ts.TypeFlags.NumberLike) !== 0;
  };
  const isSeparator = (node: ts.Expression): boolean => {
    const type = checker.getTypeAtLocation(node);
    return type.isStringLiteral() && type.value.trim() === "";
  };
  const invariant = new Set<string>(INVARIANT.map((entry) => entry.key));
  const found: string[] = [];

  for (const source of built.getSourceFiles()) {
    const file = path.relative(WEB_ROOT, source.fileName);
    if (!ROOTS.some((root) => file.startsWith(root + path.sep)) || /\.test\.tsx?$/.test(file)) continue;
    const report = (node: ts.Node, key: string | null) => {
      if (key === null || invariant.has(key)) return;
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      found.push(`${file}:${line} ${key}`);
    };
    const visit = (node: ts.Node) => {
      if (ts.isTemplateExpression(node)) {
        const parts = node.templateSpans;
        for (let at = 0; at < parts.length - 1; at += 1) {
          if (!isNumber(parts[at].expression) || parts[at].literal.text.trim() !== "") continue;
          const before = at === 0 ? null : parts[at - 1];
          if (before && before.literal.text.trim() === "" && wordKey(before.expression) !== null) continue;
          const next = parts[at + 1].expression;
          const after =
            isSeparator(next) && parts[at + 1].literal.text.trim() === "" && at + 2 < parts.length
              ? parts[at + 2].expression
              : next;
          report(node, wordKey(after));
        }
      }
      if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
        const children = node.children.filter(
          (child) =>
            !(ts.isJsxText(child) && child.text.trim() === "") &&
            !(ts.isJsxExpression(child) && child.expression && isSeparator(child.expression)),
        );
        children.forEach((child, at) => {
          const next = children[at + 1];
          if (!ts.isJsxExpression(child) || !child.expression || !isNumber(child.expression)) return;
          if (next && ts.isJsxExpression(next) && next.expression) report(child, wordKey(next.expression));
        });
      }
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "withUnit" &&
        node.arguments.length === 2 &&
        isNumber(node.arguments[0])
      ) {
        report(node, wordKey(node.arguments[1]));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

describe("counted nouns", () => {
  it("prints every figure in front of a dictionary word through countPhrase", () => {
    expect(rawCountSites()).toEqual([]);
  }, 120_000);

  it("gives every {count} form beside a plural word its singular", () => {
    const beta = (Object.keys(dictionary) as DictKey[]).filter((key) => key.startsWith("beta"));
    const missing = beta.filter((key) => {
      const entry: { en: string; enOne?: string } = dictionary[key];
      return /\{count\} \w+s\b|\w\(s\)/.test(entry.en) && entry.enOne === undefined;
    });
    expect(missing).toEqual([]);
  });
});
