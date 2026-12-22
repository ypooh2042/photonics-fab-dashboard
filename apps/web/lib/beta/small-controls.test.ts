import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { declaration, rulesOf } from "./testing/css-rules";

const rules = rulesOf(readFileSync(new URL("../../app/(beta)/design-system.css", import.meta.url), "utf8"));

it("extends the icon target beyond its visible border", () => {
  const target = rules.find((rule) => rule.selector === ".beta-root .icon-btn::after");
  expect(target && declaration(target, "inset")).toBe("-5px");
});

it("keeps the native check and forced-colors controls", () => {
  const empty = rules.find((rule) => rule.selector.includes('input[type="checkbox"]:not(:checked)'));
  expect(empty?.atRules).toContain("@media (forced-colors: none)");
  expect(empty && declaration(empty, "background-color")).toBe("var(--color-canvas)");
});

it("draws an empty checkbox nobody can press fainter than one they can", () => {
  const live = 'input[type="checkbox"]:not(:checked):not(:indeterminate)';
  const locked = rules.find((rule) => rule.selector === `.beta-root ${live}:disabled`);
  expect(locked).toBeDefined();
  expect(locked?.atRules).toContain("@media (forced-colors: none)");
  expect(locked && declaration(locked, "border-color")).toBe("var(--color-hairline)");
});
