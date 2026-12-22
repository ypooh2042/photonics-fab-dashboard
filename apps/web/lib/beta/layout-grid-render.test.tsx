import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import LayoutGridPreview from "@/components/LayoutGridPreview";
import { LEAF_POINTS } from "./pattern-chunks";

/**
 * A layer the analyzer wrote as one path reaches the browser as many.
 *
 * Measured on 2026-12-16 with the owner's own layout: its pattern document holds
 * one 38 MB path for the layer, headless Chrome under GPU raster left the
 * exposure-time dialog's frame empty, and the same page under software raster
 * drew it. The owner's Chrome rasters on the GPU.
 */
function grating(lines: number): string {
  return Array.from({ length: lines }, (_, i) => `M ${i * 2},0 l 1,0 0,10 -1,0 z`).join(" ");
}

function documentOf(svg: string): Document {
  const html = renderToStaticMarkup(
    <LanguageProvider initialLang="ko">
      <LayoutGridPreview
        svg={svg}
        visibleLayerKeys={new Set(["1:0"])}
        gridBounds={null}
        showFieldGrid={false}
      />
    </LanguageProvider>,
  );
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

describe("the layout figure draws a dense layer as many paths", () => {
  const lines = LEAF_POINTS;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lines * 2} 10">` +
    `<g data-layer="1:0" class="gds-layer"><path d="${grating(lines)}" fill="#2563eb" /></g></svg>`;
  const layer = documentOf(svg).querySelector('g.gds-layer[data-layer="1:0"]');
  const paths = [...(layer?.querySelectorAll("path") ?? [])];

  it("cuts the layer's one path into several", () => {
    expect(paths.length).toBeGreaterThan(1);
  });

  it("keeps every shape the layer drew", () => {
    const rings = paths.reduce((total, p) => total + (p.getAttribute("d")?.match(/M/g)?.length ?? 0), 0);
    expect(rings).toBe(lines);
  });
});
