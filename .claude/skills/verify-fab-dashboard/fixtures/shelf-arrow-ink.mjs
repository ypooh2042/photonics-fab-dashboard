// Whether the layout shelf's arrows are still legible now that they are faded,
// read off the rendered pixels rather than off the cascade.
//
// "<" ">" 드라이브 버튼은 투명도 더 높여다오. The plate is faded with `opacity`
// on the element, which folds into the fill and the ink together, and the
// shipped value sits one step of this stylesheet's 0.05 grid above the floor:
// measured over five widths and both themes, 0.55 gives a worst glyph-vs-plate
// of 3.08 and 0.50 gives 2.71, against the 3:1 of WCAG 1.4.11 that
// design-system.css states for this surface. A chosen number eight hundredths
// off a floor needs a gate.
//
// AT DEVICE PIXEL RATIO 1, WHICH IS THE PESSIMISTIC CASE AND NOT AN OVERSIGHT.
// The figure is set by how much ink the rasteriser lays down in the chevron's
// stroke, so a denser display reads higher: measured at 1440 on the shipped
// build, 3.08 light and 3.47 dark at ratio 1 against 3.84 and 4.42 at both 2 and
// 3, where the stroke reaches the white it is declared. Raising the ratio here
// would raise every figure and gate nothing.
//
// NO `drive` VERB CAN SEE THIS FIGURE. `drive surfaces` composites an element's
// ANCESTORS, and this arrow paints over a SIBLING: the preview on the card
// beside it. Measured in dark at 1440 that verb reported the back arrow's
// backdrop as the canvas at `#0a0a0a` and a `deltaL` of 0, when the pixels
// behind it are the preview's white. features/beta-layouts.md records it. So the
// ground has to come from the image.
//
// THREE MECHANICS HERE ARE LOAD-BEARING AND EACH COST A ROUND.
//
// The screenshot goes back into the page as a `data:` URL so the browser decodes
// the PNG, which is why this needs no image library.
//
// The plate is sampled from the two side strips only: inside the 1px border,
// past the 11px radius, and clear of the glyph. The first version scanned the
// whole box, found its lightest ground in a rounded corner where the plate does
// not paint, and so compared the glyph against the ground: it reported 1.43:1
// for a fully opaque plate.
//
// The glyph's ink is the pixel inside the glyph box furthest in luminance from
// the plate, not the box's centre. A 14px chevron is a thin stroke and the
// centre of its box is plate. Antialiasing is why the ink reads around `#d5d5d5`
// rather than the declared `#ffffff`, and that is the figure the eye gets.
//
// It presses forward once before measuring, so both arrows are in the document
// and the back arrow's own second ground exists to be read: its left ~10px
// overlap the card's 18px dead space, where the card's transparent background
// lets the canvas through.
//
// Usage, after `control-fab start --build` with an account signed into the jar
// and enough layouts that the row is wider than its column:
//
//   FAB_VERIFY_PORT=8093 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/shelf-arrow-ink.mjs
//
// Further arguments are the jar and a comma-separated list of widths. It exits 1
// when any arrow's glyph is under 3:1 against its plate on any ground, at any
// width, in either theme.
//
// `FAB_SHELF_DPR` moves the device pixel ratio, default 1, which is the ratio
// that gates. Set it to 2 to read these pixels at the ratio every `drive` verb
// opens at, which is the only ratio at which a figure here and a figure from
// `drive surfaces` are about the same rendering.
import fs from "node:fs";
import path from "node:path";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
let pkg;
try {
  pkg = await import(PW);
} catch {
  console.error("playwright-core not found. Set FAB_VERIFY_PLAYWRIGHT to a playwright-core index.js.");
  process.exit(3);
}
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;

const [, , jarPath = path.join(DIR, "jar.txt"), widthList = "1920,1440,1024,768,400", forward = "레이아웃 · 다음"] =
  process.argv;
const WIDTHS = widthList.split(",").map((n) => Number(n.trim()));
// WCAG 1.4.11, which design-system.css states for this surface.
const FLOOR = 3;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  // curl marks an httpOnly cookie by prefixing its domain field, and both
  // session cookies here are httpOnly.
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
};
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const star = (c) => {
  const y = luminance(c);
  return Math.round((y <= 0.008856 ? 903.3 * y : 116 * Math.cbrt(y) - 16) * 10) / 10;
};

async function pixels(page, clip) {
  const shot = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = new OffscreenCanvas(img.width, img.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const read = ctx.getImageData(0, 0, img.width, img.height);
    return { w: img.width, h: img.height, data: [...read.data] };
  }, shot.toString("base64"));
}
// THE GRID IS DEVICE PIXELS AND EVERY COORDINATE HERE IS A CSS PIXEL, which is
// why this file used to be unusable anywhere but ratio 1. `getBoundingClientRect`
// gives CSS pixels and the screenshot's image is `width * ratio` across, so
// indexing one by the other read somewhere else entirely and returned figures
// that mean nothing. That left no ratio at which a pixel reading and a cascade
// reading could be put side by side, because every `drive` verb opens at 2: the
// unit that fixed D135 had to write a second pixel probe to do it.
//
// A CSS pixel is read at the centre of the device block it covers, which at
// ratio 1 is that pixel itself, so every figure this fixture has recorded is
// unchanged. Measured across five widths and both themes, the ten worst-glyph
// ratios are identical on both sides of this change.
const RATIO = Number(process.env.FAB_SHELF_DPR ?? 1);
const at = (grid, x, y) => {
  const clamp = (v, cap) => Math.min(cap - 1, Math.max(0, v));
  const dx = clamp(Math.round((x + 0.5) * RATIO - 0.5), grid.w);
  const dy = clamp(Math.round((y + 0.5) * RATIO - 0.5), grid.h);
  const i = (dy * grid.w + dx) * 4;
  return [grid.data[i], grid.data[i + 1], grid.data[i + 2]];
};

const HIDE = ".beta-root .shelf-arrow { visibility: hidden !important; }";
const dropTag = (page, mark) =>
  page.evaluate((m) => {
    for (const tag of [...document.querySelectorAll("style")]) if (tag.textContent.includes(m)) tag.remove();
  }, mark);

const browser = await chromium.launch();
const report = [];
const failures = [];
const problems = [];

for (const width of WIDTHS) {
  for (const theme of ["light", "dark"]) {
    // Declared rather than left to the default, because it is the measurement
    // and not a detail: the header says why ratio 1 is the case that gates, and
    // FAB_SHELF_DPR moves it to compare against a verb that opens at 2.
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      colorScheme: theme,
      deviceScaleFactor: RATIO,
    });
    await ctx.addCookies(cookies);
    const page = await ctx.newPage();
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(`${width} ${theme}: ${m.text()}`));
    page.on("pageerror", (e) => problems.push(`${width} ${theme}: ${String(e)}`));
    await page.goto(`${BASE}/layouts`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);

    const pager = page.getByRole("button", { name: forward, exact: true });
    if ((await pager.count()) === 0) {
      failures.push(
        `${width} ${theme}: no control named ${forward}. The arrows exist only while the row is wider than its column, so upload more layouts or narrow the viewport.`,
      );
      await ctx.close();
      continue;
    }
    await pager.click();
    await page.waitForTimeout(700);

    const geom = await page.evaluate(() => {
      const one = (step) => {
        const el = document.querySelector(`.shelf-arrow[data-step="${step}"]`);
        if (el === null) return null;
        const box = el.getBoundingClientRect();
        const glyph = el.querySelector("svg").getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          step,
          declaredOpacity: style.opacity,
          plateDeclared: style.backgroundColor,
          inkDeclared: style.color,
          box: {
            x: Math.round(box.x),
            y: Math.round(box.y),
            width: Math.round(box.width),
            height: Math.round(box.height),
          },
          glyph: {
            x: Math.round(glyph.x),
            y: Math.round(glyph.y),
            width: Math.round(glyph.width),
            height: Math.round(glyph.height),
          },
        };
      };
      return [one("back"), one("forward")].filter(Boolean);
    });

    const arrows = [];
    for (const arrow of geom) {
      const clip = { ...arrow.box };
      await page.addStyleTag({ content: HIDE });
      await page.waitForTimeout(150);
      const bare = await pixels(page, clip);
      await dropTag(page, "shelf-arrow { visibility: hidden");
      await page.waitForTimeout(150);

      const gx = arrow.glyph.x - arrow.box.x;
      const gy = arrow.glyph.y - arrow.box.y;
      const RADIUS = 12;
      const inPlate = (x, y) =>
        y >= RADIUS &&
        y < arrow.box.height - RADIUS &&
        x >= 3 &&
        x < arrow.box.width - 3 &&
        (x < gx - 1 || x > gx + arrow.glyph.width);
      // The two extremes of what the plate covers, which bound every figure
      // below: the lightest ground is the hardest one for a pale glyph to
      // survive over a fading plate, and the darkest is the hardest one for the
      // plate itself to be seen against.
      let lightest = null;
      let darkest = null;
      for (let y = 0; y < arrow.box.height; y += 1) {
        for (let x = 0; x < arrow.box.width; x += 1) {
          if (!inPlate(x, y)) continue;
          const pixel = at(bare, x, y);
          const l = luminance(pixel);
          if (lightest === null || l > lightest.l) lightest = { l, pixel, x, y };
          if (darkest === null || l < darkest.l) darkest = { l, pixel, x, y };
        }
      }

      const shown = await pixels(page, clip);
      const plateRef = at(shown, lightest.x, lightest.y);
      const plateL = luminance(plateRef);
      let ink = null;
      let furthest = -1;
      for (let y = gy; y < gy + arrow.glyph.height; y += 1) {
        for (let x = gx; x < gx + arrow.glyph.width; x += 1) {
          const pixel = at(shown, x, y);
          const away = Math.abs(luminance(pixel) - plateL);
          if (away > furthest) {
            furthest = away;
            ink = pixel;
          }
        }
      }

      const grounds = [lightest, darkest].map((spot) => {
        const plate = at(shown, spot.x, spot.y);
        return {
          ground: hex(spot.pixel),
          groundL: star(spot.pixel),
          plateOverIt: hex(plate),
          plateL: star(plate),
          plateVsGround: ratio(plate, spot.pixel),
          inkVsPlate: ratio(ink, plate),
        };
      });
      for (const ground of grounds) {
        if (ground.inkVsPlate < FLOOR) {
          failures.push(
            `${width} ${theme} ${arrow.step}: glyph ${hex(ink)} against plate ${ground.plateOverIt} over ground ${ground.ground} is ${ground.inkVsPlate}:1, under the ${FLOOR}:1 floor`,
          );
        }
      }

      arrows.push({
        step: arrow.step,
        declaredOpacity: arrow.declaredOpacity,
        plateDeclared: arrow.plateDeclared,
        inkDeclared: arrow.inkDeclared,
        inkPainted: hex(ink),
        inkL: star(ink),
        grounds,
        // Beside the per-ground figures, because the plate under the glyph is
        // the one the stroke is actually read against.
        inkVsPlateUnderGlyph: ratio(ink, plateRef),
      });
    }

    report.push({ width, theme, arrows });
    await ctx.close();
  }
}
await browser.close();

const worst = Math.min(
  ...report.flatMap((cell) => cell.arrows.flatMap((arrow) => arrow.grounds.map((ground) => ground.inkVsPlate))),
);

console.log(
  JSON.stringify(
    {
      widths: WIDTHS,
      floor: FLOOR,
      worstInkVsPlate: worst,
      report,
      failures,
      problems,
    },
    null,
    1,
  ),
);
process.exit(failures.length > 0 ? 1 : 0);
