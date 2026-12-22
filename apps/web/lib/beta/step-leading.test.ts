import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { declaration, rulesOf } from "./testing/css-rules";

it("gives wrapped summaries leading without growing the step list", () => {
  const rules = rulesOf(readFileSync(new URL("../../app/(beta)/design-system.css", import.meta.url), "utf8"));
  const values = (selector: string, property: string) =>
    rules.filter((rule) => rule.selector === selector).map((rule) => declaration(rule, property));
  expect(values(".beta-root .step-sum", "line-height")).toContain("1.43");
  expect(values(".beta-root .step-line .step-sum", "line-height")).toContain("1");
  expect(values(".beta-root .flow-detail-inner > header", "gap")).toContain("var(--space-xxs)");
});
