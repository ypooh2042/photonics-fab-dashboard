import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * NO BROWSER MODULE PULLS THE DATABASE INTO A BUNDLE, walked rather than
 * trusted.
 *
 * slot-step-types.ts and slot-timetables.ts each say in their own header that
 * they are pure because the card naming a placed slot is rendered from them and
 * nothing there may drag better-sqlite3 towards a bundle. That is a sentence in
 * a comment, and unit 150 made it load-bearing: 주기·시간·요일 moved into a table
 * and the registry stayed pure on purpose, so that the month, the slot card and
 * the new schedule form could all keep reading it. A build that passes says
 * nothing about it, because a value import of `getDb` from a client component
 * fails at run time in the browser and not at compile time.
 *
 * SO IT IS A TEST AND NOT A GREP OVER A BUILD. `npm run test:web` is a gate; a
 * grep is a thing that happened once.
 *
 * TYPE-ONLY IMPORTS ARE NOT FOLLOWED, AND THAT IS THE WHOLE OF WHY THIS PASSES
 * TODAY. `import type { Slot } from "@/lib/beta/slots"` is erased before any
 * bundler sees it, and this surface leans on that heavily: SlotMonth.tsx takes
 * its `Slot` and `SlotContents` types from two modules that do reach
 * better-sqlite3, and three components under `components/` take types from
 * lib/data.ts. Following those would make this test a claim about a repository
 * nobody has, so it follows value imports, which is exactly the set a bundler
 * keeps.
 *
 * WHAT IT PROVES AND WHAT IT DOES NOT. It does not prove the bundler emitted
 * nothing, since an unused value import can still be shaken out. It proves the
 * stronger and more useful thing: no browser module is one value import away
 * from the database, so nothing can be turned into a bundled import by an edit
 * that looks harmless.
 *
 * The two registries get a second, stricter pass, because the drift this is
 * really about does arrive as a type: somebody imports a type from a module that
 * holds the connection, and the next edit reaches for a function beside it and
 * nothing complains. Those two files may not name the database at all.
 */

const WEB_ROOT = path.resolve(import.meta.dirname, "../..");
const SEARCH_ROOTS = ["app", "components", "lib"];
const SOURCE = /\.(ts|tsx)$/;

/** The two ways a module on this surface reaches the database. */
const FORBIDDEN = ["better-sqlite3", "@/lib/db"];

/** The registries whose headers promise purity, and which therefore may not name it even as a type. */
const PURE_REGISTRIES = ["lib/beta/slot-step-types.ts", "lib/beta/slot-timetables.ts"];

function sourceFilesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry.startsWith(".")) continue;
      found.push(...sourceFilesUnder(full));
    } else if (SOURCE.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      found.push(full);
    }
  }
  return found;
}

const ALL_SOURCES = SEARCH_ROOTS.flatMap((root) => sourceFilesUnder(path.join(WEB_ROOT, root)));

/** An `import`/`export ... from` statement, split into what it binds and where from. */
const FROM_CLAUSE = /\b(?:import|export)\b([\s\S]*?)\bfrom\s*["']([^"']+)["']/g;
/** `import "x"` for a side effect, and `import("x")` for a lazy one. Both bind nothing and both bundle. */
const BARE_IMPORT = /\bimport\s*(?:\(\s*)?["']([^"']+)["']/g;

/**
 * Every module specifier this file names, optionally dropping the ones a
 * compiler erases.
 *
 * A clause whose binding half begins with `type` is erased whole. One that says
 * `{ type A, B }` is not: B is a value and the module is kept, which is why the
 * test is on the start of the clause rather than on whether `type` appears in
 * it.
 */
function specifiersOf(file: string, follow: "values" | "everything"): string[] {
  const text = readFileSync(file, "utf8");
  const found: string[] = [];
  for (const [, clause, specifier] of text.matchAll(FROM_CLAUSE)) {
    if (follow === "values" && /^\s*type\b/.test(clause)) continue;
    found.push(specifier);
  }
  for (const [, specifier] of text.matchAll(BARE_IMPORT)) found.push(specifier);
  return found;
}

/**
 * A specifier as a file on disk, or null for a package.
 *
 * `@/` is the web root, which is tsconfig's own `paths`, and the extension hunt
 * is the order a bundler resolution reads.
 */
function resolveSpecifier(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(WEB_ROOT, specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (base === null) return null;

  const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      continue;
    }
  }
  return null;
}

function isClientEntry(file: string): boolean {
  // The directive has to be the first statement, so it sits after at most a
  // header comment however long that is.
  return /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(readFileSync(file, "utf8"));
}

/** Every file this entry reaches, and the trail that got there, so a failure names the import to cut. */
function reachableFrom(entry: string, follow: "values" | "everything"): Map<string, string[]> {
  const trails = new Map<string, string[]>([[entry, [entry]]]);
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift() as string;
    const trail = trails.get(file) as string[];
    for (const specifier of specifiersOf(file, follow)) {
      if (FORBIDDEN.includes(specifier)) {
        if (!trails.has(specifier)) trails.set(specifier, [...trail, specifier]);
        continue;
      }
      const resolved = resolveSpecifier(file, specifier);
      if (resolved === null || trails.has(resolved)) continue;
      trails.set(resolved, [...trail, resolved]);
      queue.push(resolved);
    }
  }
  return trails;
}

function relative(file: string): string {
  return file.startsWith(WEB_ROOT) ? path.relative(WEB_ROOT, file) : file;
}

function offendingTrails(entry: string, follow: "values" | "everything"): string[] {
  const reached = reachableFrom(entry, follow);
  return FORBIDDEN.flatMap((forbidden) => {
    const trail = reached.get(forbidden);
    return trail ? [trail.map(relative).join("\n    -> ")] : [];
  });
}

const CLIENT_ENTRIES = ALL_SOURCES.filter(isClientEntry);

describe("what a browser module may import", () => {
  it("finds the client components at all, so a passing run is not an empty one", () => {
    expect(CLIENT_ENTRIES.length).toBeGreaterThan(20);
    const names = CLIENT_ENTRIES.map(relative);
    expect(names).toContain("app/(beta)/slots/SlotMonth.tsx");
    expect(names).toContain("app/(beta)/slots/timetables/TimetableCard.tsx");
  });

  /**
   * The walker itself, checked against a path that is really there: SlotMonth
   * takes `SlotContents` from bookings.ts, which imports @/lib/db for a value.
   * Without this, a regex that quietly matched nothing would make the test below
   * pass by finding no imports at all.
   */
  it("would find the database if a client component imported it for a value", () => {
    const month = path.join(WEB_ROOT, "app/(beta)/slots/SlotMonth.tsx");
    expect(offendingTrails(month, "everything")).not.toEqual([]);
    expect(offendingTrails(month, "values")).toEqual([]);
  });

  it("pulls the database into no bundle, from any client component, by any path", () => {
    const offenders = CLIENT_ENTRIES.flatMap((entry) => offendingTrails(entry, "values"));
    expect(offenders.join("\n\n")).toBe("");
  });

  it("keeps the two registries that promise purity from naming the database at all", () => {
    for (const registry of PURE_REGISTRIES) {
      expect(
        offendingTrails(path.join(WEB_ROOT, registry), "everything").join("\n\n"),
        registry,
      ).toBe("");
    }
  });
});
