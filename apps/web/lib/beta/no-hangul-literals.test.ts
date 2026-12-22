import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * NOTHING THE BETA SURFACE RENDERS FROM CODE IS WRITTEN IN KOREAN OUTSIDE THE
 * DICTIONARY.
 *
 * The owner switched the site to English and found Korean all over it: `영어
 * 버전에서 번역 안된게 너무 많은데? ... 이런거 다 점검해서 패치해줘라.` A
 * Korean string that is not a dictionary entry has no English to switch to, so
 * every one of them is a sentence the English site shows in Korean.
 *
 * WALKED WITH THE COMPILER AND NOT WITH A GREP, because comments are not
 * literals. This repository writes its design records in comments and quotes
 * the owner's Korean in them on purpose; a grep for Hangul finds hundreds of
 * those and drowns the dozen string literals that matter.
 *
 * The files are every module the beta pages and the beta API reach by import,
 * so a shared component or a `lib/` helper the surface calls is held to it too.
 */

const WEB_ROOT = path.resolve(import.meta.dirname, "../..");
const ENTRY_ROOTS = ["app/(beta)", "app/api/beta"];
const HANGUL = /[ᄀ-ᇿㄱ-ㆎ가-힣]/;

/**
 * Literals that are Korean on purpose, each keyed on its file and its text so a
 * new Korean string beside one still fails.
 */
const ALLOWED: readonly { file: string; text: string; why: string }[] = [
  {
    file: "lib/beta/confirm-phrase.ts",
    text: "을",
    why: "the Korean delete phrase's particle, only ever built when the reader's language is Korean",
  },
  {
    file: "lib/beta/confirm-phrase.ts",
    text: "를",
    why: "the Korean delete phrase's particle, only ever built when the reader's language is Korean",
  },
  {
    file: "lib/beta/confirm-phrase.ts",
    text: " 삭제합니다.",
    why: "the Korean delete phrase, only ever built when the reader's language is Korean",
  },
];

/** Modules whose Korean is somebody else's to translate, or never reaches a reader. */
const ALLOWED_FILES: readonly { file: string; why: string }[] = [
  {
    file: "lib/beta/step-description-markup.ts",
    why: "the process descriptions' author-facing parser, which the descriptions unit owns",
  },
  {
    file: "lib/beta/changelog.ts",
    why: "the update log, a dictionary of its own: ChangeLine's type puts an `en` beside every `ko`, and changelog.test.ts holds both non-empty",
  },
];

function isSource(file: string): boolean {
  return /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith(".d.ts");
}

function sourceFilesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return entry === "node_modules" ? [] : sourceFilesUnder(full);
    return isSource(full) ? [full] : [];
  });
}

const RESOLVE_ORDER = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(WEB_ROOT, specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (base === null) return null;
  for (const suffix of RESOLVE_ORDER) {
    const candidate = base + suffix;
    try {
      if (statSync(candidate).isFile() && isSource(candidate)) return candidate;
    } catch {
      // not this spelling
    }
  }
  return null;
}

function parse(file: string): ts.SourceFile {
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, kind);
}

function importsOf(source: ts.SourceFile): string[] {
  const specifiers: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier)) specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specifiers.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers;
}

/** Every module the surface reaches, keyed by its path under apps/web. */
function surfaceModules(): Map<string, ts.SourceFile> {
  const reached = new Map<string, ts.SourceFile>();
  const queue = ENTRY_ROOTS.flatMap((root) => sourceFilesUnder(path.join(WEB_ROOT, root)));
  while (queue.length > 0) {
    const file = queue.pop()!;
    const key = path.relative(WEB_ROOT, file);
    if (reached.has(key)) continue;
    const source = parse(file);
    reached.set(key, source);
    for (const specifier of importsOf(source)) {
      const target = resolveImport(file, specifier);
      if (target !== null) queue.push(target);
    }
  }
  reached.delete("lib/i18n.ts");
  return reached;
}

const LITERAL_KINDS = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.JsxText,
]);

interface Hit {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

function hangulLiterals(file: string, source: ts.SourceFile): Hit[] {
  const hits: Hit[] = [];
  const visit = (node: ts.Node) => {
    if (LITERAL_KINDS.has(node.kind)) {
      const text = (node as ts.LiteralLikeNode).text;
      if (HANGUL.test(text)) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        hits.push({ file, line, text });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return hits;
}

const MODULES = surfaceModules();
const HITS = [...MODULES].flatMap(([file, source]) => hangulLiterals(file, source));

function allowed(hit: Hit): boolean {
  return (
    ALLOWED_FILES.some((entry) => entry.file === hit.file) ||
    ALLOWED.some((entry) => entry.file === hit.file && entry.text === hit.text)
  );
}

describe("no Korean literal outside the dictionary on the beta surface", () => {
  it("reaches the surface's own pages, its API and the shared modules they import", () => {
    expect(MODULES.has("app/(beta)/layout.tsx")).toBe(true);
    expect(MODULES.has("components/LanguageContext.tsx")).toBe(true);
    expect(MODULES.has("lib/i18n.ts")).toBe(false);
  });

  it("finds a Korean literal in code and not in a comment", () => {
    const probe = ts.createSourceFile(
      "probe.tsx",
      '// 주석은 문자열이 아니다\nconst a = "한글";\nconst b = `x ${a} 분`;\nconst c = <p>안녕</p>;\n',
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    expect(hangulLiterals("probe.tsx", probe).map((hit) => hit.text.trim())).toEqual(["한글", "분", "안녕"]);
  });

  it("has none, apart from the allowlist", () => {
    const stray = HITS.filter((hit) => !allowed(hit)).map((hit) => `${hit.file}:${hit.line} ${JSON.stringify(hit.text)}`);
    expect(stray).toEqual([]);
  });

  it("carries no allowlist entry that no longer matches anything", () => {
    const stale = [
      ...ALLOWED.filter((entry) => !HITS.some((hit) => hit.file === entry.file && hit.text === entry.text)),
      ...ALLOWED_FILES.filter((entry) => !MODULES.has(entry.file) || !HITS.some((hit) => hit.file === entry.file)),
    ].map((entry) => entry.file);
    expect(stale).toEqual([]);
  });
});
