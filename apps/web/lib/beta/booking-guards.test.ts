import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The claim booking-guards.ts rests on, measured instead of believed.
 *
 * That module exists because the two modules owning the rows a booking points at
 * cannot import lib/beta/bookings.ts to ask about them: the cycle would be read
 * during evaluation of a module-level `z.discriminatedUnion` and crash, and
 * which module crashes depends on which one the app imports first. The file used
 * to claim it imported no sibling at run time. It does import some, so what
 * keeps the cycle away is that none of them reaches back, and that is a fact
 * about the import graph rather than about anybody's intent.
 *
 * The graph is read out of the source text and not out of the module registry,
 * because `import type` is exactly the distinction the claim turns on and an
 * erased import leaves nothing to observe at run time.
 */

const HERE = import.meta.dirname;

/** A sibling import that survives into the build. The lookahead is the whole of the distinction. */
const RUNTIME_SIBLING = /^(?:import|export)\s+(?!type\s)[^;]*?from\s+"\.\/([^"]+)"/gm;

function siblingsOf(name: string): readonly string[] {
  const source = readFileSync(path.resolve(HERE, `${name}.ts`), "utf8");
  return [...source.matchAll(RUNTIME_SIBLING)].map((match) => match[1]);
}

/** Every sibling a module pulls in at run time, directly or through another one. */
function runtimeClosureOf(name: string): ReadonlySet<string> {
  const reached = new Set<string>();
  const queue = [...siblingsOf(name)];
  while (queue.length > 0) {
    const next = queue.shift() as string;
    if (reached.has(next)) continue;
    reached.add(next);
    queue.push(...siblingsOf(next));
  }
  return reached;
}

/** Every sibling that imports this module at run time, which is the half a cycle needs. */
function importersOf(name: string): readonly string[] {
  return readdirSync(HERE)
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .map((file) => file.replace(/\.ts$/, ""))
    .filter((sibling) => siblingsOf(sibling).includes(name));
}

describe("the referential half of bookings, and the cycle it exists to avoid", () => {
  it("imports at run time exactly the siblings its own comment names", () => {
    expect([...siblingsOf("booking-guards")].sort()).toEqual([
      "errors",
      "exposure-alignment",
      "loading-seats",
      "substrate-thickness-read",
    ]);
  });

  it("reaches none of the modules that import it, through any depth", () => {
    const importers = importersOf("booking-guards");
    // The finder can see an importer, so a pass below is a real absence rather
    // than a regex that matched nothing.
    expect([...importers].sort()).toEqual(["bookings", "flows", "slots"]);

    const reached = runtimeClosureOf("booking-guards");
    for (const importer of importers) expect(reached.has(importer), importer).toBe(false);
  });

  /**
   * The seat arithmetic and the exposure kinds are pure for the reason their own
   * files give, which is that a client component imports them. That is also what
   * makes them safe to import here, so it is worth one case: opening a database
   * in any of them is the first step back towards the cycle. The thickness read
   * is handed its database and names the type alone.
   */
  it("reaches nothing with a database of its own", () => {
    for (const reached of runtimeClosureOf("booking-guards")) {
      const source = readFileSync(path.resolve(HERE, `${reached}.ts`), "utf8");
      expect(/^import (?!type )[^;]*"better-sqlite3"/m.test(source), reached).toBe(false);
      expect(source.includes("@/lib/db"), reached).toBe(false);
    }
  });
});
