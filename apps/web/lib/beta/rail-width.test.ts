import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { clampRail, railCeiling, DETAIL_MIN, RAIL_DEFAULT, RAIL_MAX, RAIL_MIN } from "./rail-width";

/**
 * The one number here that lives in two files. The editor reports
 * RAIL_DEFAULT as the divider's aria-valuenow before anybody drags it, while
 * the width on screen is the stylesheet's own --size-rail, so a drift between
 * them makes the announced value a lie that nothing else can see.
 */
describe("the width a flow opens at", () => {
  it("is the same number in this module and in the stylesheet", () => {
    const css = readFileSync(
      path.resolve(import.meta.dirname, "../../app/(beta)/design-system.css"),
      "utf8",
    );
    expect(css).toContain(`--size-rail: ${RAIL_DEFAULT}px;`);
  });
});

describe("the rail's width under the divider", () => {
  it("keeps a dragged width as it is when it is already inside the bounds", () => {
    expect(clampRail(420, 1440)).toBe(420);
  });

  it("rounds to whole pixels, because a fractional grid column blurs its hairline", () => {
    expect(clampRail(420.6, 1440)).toBe(421);
  });

  it("refuses to narrow the rail past what a row has to say", () => {
    expect(clampRail(40, 1440)).toBe(RAIL_MIN);
    expect(clampRail(-200, 1440)).toBe(RAIL_MIN);
  });

  it("refuses to widen it into a page with a sidebar on the right", () => {
    expect(clampRail(1200, 1920)).toBe(RAIL_MAX);
  });

  it("leaves the detail pane its own floor on a narrower window", () => {
    expect(railCeiling(800)).toBe(800 - DETAIL_MIN);
    expect(clampRail(700, 800)).toBe(480);
  });

  it("gives the rail its floor rather than nothing when the window cannot hold both", () => {
    expect(clampRail(500, 400)).toBe(RAIL_MIN);
  });
});
