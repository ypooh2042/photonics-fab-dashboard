/**
 * The beta surface's stylesheets, read as rules rather than as text. A regex
 * over the whole file cannot answer either caller's question, because a rule
 * inside `@media` comes out as its own and the reduced-motion overrides are
 * only meaningful as the ones inside it.
 */

export interface Rule {
  readonly atRules: readonly string[];
  readonly selector: string;
  readonly body: string;
}

/** Every style rule in the file, each with the at-rules it sits inside. */
export function rulesOf(css: string): Rule[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const found: Rule[] = [];
  const open: string[] = [];
  let head = "";
  let at = 0;
  while (at < source.length) {
    const char = source[at];
    if (char === "}") {
      open.pop();
      head = "";
      at += 1;
      continue;
    }
    if (char !== "{") {
      head += char;
      at += 1;
      continue;
    }
    const prelude = head.replace(/\s+/g, " ").trim();
    head = "";
    if (prelude.startsWith("@")) {
      open.push(prelude);
      at += 1;
      continue;
    }
    let depth = 1;
    let end = at + 1;
    while (end < source.length && depth > 0) {
      if (source[end] === "{") depth += 1;
      else if (source[end] === "}") depth -= 1;
      end += 1;
    }
    found.push({ atRules: [...open], selector: prelude, body: source.slice(at + 1, end - 1) });
    at = end;
  }
  return found;
}

/** One declared value from a rule's body, or null when the rule does not set it. */
export function declaration(rule: Rule, property: string): string | null {
  const found = new RegExp(`(?:^|;)\\s*${property}\\s*:([^;]*)`).exec(rule.body);
  return found === null ? null : found[1].replace(/\s+/g, " ").trim();
}
