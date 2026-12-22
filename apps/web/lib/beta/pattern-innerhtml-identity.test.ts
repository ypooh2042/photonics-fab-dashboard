import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * THE ZOOM GUARD, AND IT READS SOURCE ON PURPOSE.
 *
 * `PatternPreviewFigure` hands a pattern document to the browser through
 * `dangerouslySetInnerHTML`. React's `setProp` has no arm that compares the html
 * it is given against what the element already holds: reaching that case at all
 * writes `element.innerHTML = <the whole string>`. The only thing standing
 * between a re-render and that write is `updateProperties` skipping a prop whose
 * value is `===` the last one, and the value it compares is the wrapper object
 * rather than the string inside it.
 *
 * Written inline, JSX rebuilds that object every render, so the guard never
 * holds. The component re-renders on every frame of a zoom, because `useZoom()`
 * sits in `PreviewDrawing` above it. Measured on 2026-12-16 through the real
 * dialog, the largest document the app serves today, 150,000 points in three
 * paths, cost 23.5 ms a frame and 44 fps, of which 21 ms was script, and a
 * `MutationObserver` counted every polygon group destroyed and rebuilt once per
 * frame. The limiter is single-threaded path parsing at a constant 155 MB/s.
 *
 * WHY THIS IS A SOURCE ASSERTION rather than a render. The property is object
 * identity across two renders that differ only in `zoom`, and `PatternShapes` is
 * an inner function this module does not export. Reaching it means mounting the
 * whole figure, which pulls `react-zoom-pan-pinch`'s context and a language
 * provider, and the thing under test would still be an identity the test has to
 * reach past React to observe. The regression this guards is a one-token edit,
 * inlining the object again, and that is exactly what source can see. The
 * precedent in this suite is `design-system-classes.test.ts` and
 * `client-bundle-purity.test.ts`.
 *
 * `LayoutGridPreview` is deliberately not held to this. Its `useTransformEffect`
 * lives in `ScaleBar`, a leaf, so a zoom never reaches its innerHTML, and it
 * builds its html object once per document in the `useMemo` that parses it,
 * beside a comment saying why. It was not what the owner reported.
 */
const FIGURE = path.resolve(
  import.meta.dirname,
  "../../app/(beta)/loadings/PatternPreviewFigure.tsx",
);

describe("the pattern document is not re-parsed on every zoom frame", () => {
  const source = readFileSync(FIGURE, "utf8");

  it("never hands dangerouslySetInnerHTML an object built in the markup", () => {
    const inline = source.match(/dangerouslySetInnerHTML=\{\{/g) ?? [];
    expect(inline).toHaveLength(0);
  });

  it("hands it a value held across renders instead", () => {
    expect(source).toContain("dangerouslySetInnerHTML={html}");
    expect(source).toMatch(/const html = useMemo\(/);
  });

  it("keys that value on the document, so a new one still redraws", () => {
    const memo = source.slice(source.indexOf("const html = useMemo("));
    const deps = memo.slice(0, memo.indexOf(");") + 1);
    expect(deps).toContain("[document]");
  });
});
