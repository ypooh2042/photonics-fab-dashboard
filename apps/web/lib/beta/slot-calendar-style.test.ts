import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { declaration, rulesOf } from "./testing/css-rules";

const rules = rulesOf(readFileSync(new URL("../../app/(beta)/design-system.css", import.meta.url), "utf8"));

it("fills both the named slot and its narrow-screen bar", () => {
  const marks = rules.filter((rule) => rule.selector === ".beta-root .slot-day-mark");
  expect(marks.map((rule) => declaration(rule, "background-color"))).toEqual([
    "color-mix(in srgb, var(--color-primary) 12%, transparent)",
    "var(--on-surface-muted)",
  ]);
});

it("underlines calendar instructions without affecting standalone controls", () => {
  const prose = rules.find((rule) => rule.selector.includes(".slot-guide"));
  expect(prose && declaration(prose, "text-decoration")).toBe("underline");
});
