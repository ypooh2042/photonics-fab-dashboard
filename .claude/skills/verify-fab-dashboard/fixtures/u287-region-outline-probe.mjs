// THE REGION'S DASHED OUTLINE ON THE PATTERN POPUP'S LAYOUT, MEASURED: where it
// lands against the drawing, what ink and width the cascade gives it, and what
// the pixels give it, at rest and after wheeling into the figure.
//
// `그 내가 입력한 왼쪽아래/오른쪽위 꼭짓점 영역을 오른쪽 레이아웃에 점선으로 테두리
// 표현을 해주면 좋겠는데. 패턴 불러오기 화면에서 말하는거임.`
//
// Usage, after `pattern-row-edit-scene.sh`:
//   FAB_VERIFY_PORT=8136 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//   FAB_PROBE_THEME=dark FAB_PROBE_WIDTH=1440 \
//     node .claude/skills/verify-fab-dashboard/fixtures/u287-region-outline-probe.mjs \
//       "/loadings?batch=1" a \
//       '[{"corner":"왼쪽 아래 꼭짓점 x(µm)","value":"-15000"},{"measure":"outside","pixels":true},{"zoom":40},{"measure":"deepest","pixels":true}]'
//
// The second argument is the row's letter, whose pen opens the popup, or `+`
// and a radio's value (`+layout:3`) for the card's `+` picker.
//
// A step is one of:
//   {"corner": "<box's aria-label>", "value": "<typed>"}   typed as a person types
//   {"zoom": <notches>}       wheel notches over the outline's left edge, inward
//                             (`"at": "centre"` wheels over the figure's middle)
//   {"press": "<name>"}       e.g. 처음 위치로
//   {"shot": "<evidence name>"}
//   {"measure": "<label>", "pixels": true}
//
// A measure reports the outline's edges in screen pixels beside where the
// drawing paints the typed corners (`offPx`, so the y flip is read rather than
// assumed), whether every edge sits inside the figure's box, the stroke's
// resolved ink and width, the pinned layer's scale, the scale bar, and two
// drawing points' screen positions, which is how a held view is read across a
// reframe. `pixels` adds the ink read off a screenshot taken with and without
// the outline: its width per row and its dash and gap runs along the left edge.
//
// It exits 1 on a console problem, which is this harness's own standard.
import fs from "node:fs";
import path from "node:path";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const EVIDENCE = process.env.FAB_VERIFY_EVIDENCE ?? "/tmp/fab-verify-evidence";
const BASE = `http://127.0.0.1:${PORT}`;
const THEME = process.env.FAB_PROBE_THEME ?? "light";
const WIDTH = Number(process.env.FAB_PROBE_WIDTH ?? "1440");

const [, , route, letter, stepsJson = "[]", jarPath = path.join(DIR, "jar.txt")] = process.argv;
const steps = JSON.parse(stepsJson);

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, colorScheme: THEME });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => {
  if (["error", "warning"].includes(m.type())) problems.push(m.text());
});
page.on("pageerror", (e) => problems.push(String(e)));
page.on("response", (res) => {
  if (res.status() >= 400) problems.push(`${res.status()} ${new URL(res.url()).pathname}`);
});

const dialog = () => page.locator("dialog[open]").first();
const LOWER_LEFT = "왼쪽 아래 꼭짓점";
const UPPER_RIGHT = "오른쪽 위 꼭짓점";

async function geometry() {
  return dialog().evaluate(
    (node, labels) => {
      const figure = node.querySelector(".layer-pick-figure");
      const wrapper = figure?.querySelector(".react-transform-wrapper");
      const zoomed = [...(figure?.querySelectorAll("svg") ?? [])].find((svg) => svg.hasAttribute("viewBox"));
      if (!figure || !wrapper || !zoomed) return { figure: false };
      const shift = zoomed.querySelector(":scope > g");
      const ctm = shift.getScreenCTM();
      const toScreen = (x, y) => {
        const p = new DOMPoint(x, -y).matrixTransform(ctm);
        return { x: p.x, y: p.y };
      };
      const corner = (label) => Number(node.querySelector(`input[aria-label="${label}"]`)?.value);
      const region = {
        xmin: corner(`${labels[0]} x(µm)`),
        ymin: corner(`${labels[0]} y(µm)`),
        xmax: corner(`${labels[1]} x(µm)`),
        ymax: corner(`${labels[1]} y(µm)`),
      };
      const outline = figure.querySelector(".layout-region-outline");
      const pinned = outline?.ownerSVGElement ?? null;
      const box = wrapper.getBoundingClientRect();
      const base = {
        figure: true,
        box: { left: box.left, top: box.top, width: box.width, height: box.height },
        viewBox: zoomed.getAttribute("viewBox"),
        scaleBar: figure.querySelector('[data-testid="scale-bar-label"]')?.textContent ?? null,
        region,
        painted: { lowerLeft: toScreen(region.xmin, region.ymin), upperRight: toScreen(region.xmax, region.ymax) },
        anchors: { origin: toScreen(0, 0), patternCorner: toScreen(7400, 7400) },
      };
      if (!outline || !pinned) return { ...base, outline: null };
      const at = pinned.getBoundingClientRect();
      const pctm = pinned.getScreenCTM();
      const numbers = (outline.getAttribute("d") ?? "").match(/-?[\d.]+(e-?\d+)?/g)?.map(Number) ?? [];
      const edges = [];
      for (let i = 0; i + 3 < numbers.length; i += 4) {
        edges.push({
          x1: numbers[i] + at.left,
          y1: numbers[i + 1] + at.top,
          x2: numbers[i + 2] + at.left,
          y2: numbers[i + 3] + at.top,
        });
      }
      const style = getComputedStyle(outline);
      return {
        ...base,
        outline: {
          cuts: outline.getAttribute("data-cuts"),
          stroke: style.stroke,
          strokeWidth: style.strokeWidth,
          dasharray: outline.getAttribute("stroke-dasharray"),
          pinnedScale: [pctm.a, pctm.d],
          edges,
        },
      };
    },
    [LOWER_LEFT, UPPER_RIGHT],
  );
}

function verdict(g) {
  if (!g.outline) return null;
  const { edges } = g.outline;
  const vertical = edges.filter((e) => e.x1 === e.x2);
  const horizontal = edges.filter((e) => e.y1 === e.y2);
  const left = Math.min(g.painted.lowerLeft.x, g.painted.upperRight.x);
  const right = Math.max(g.painted.lowerLeft.x, g.painted.upperRight.x);
  const near = (value, targets) => Math.min(...targets.map((t) => Math.abs(value - t)));
  const inBox = (e) =>
    Math.min(e.x1, e.x2) >= g.box.left - 0.5 &&
    Math.max(e.x1, e.x2) <= g.box.left + g.box.width + 0.5 &&
    Math.min(e.y1, e.y2) >= g.box.top - 0.5 &&
    Math.max(e.y1, e.y2) <= g.box.top + g.box.height + 0.5;
  return {
    edgeCount: edges.length,
    verticalOffPx: vertical.map((e) => near(e.x1, [left, right])),
    topOffPx: horizontal.length ? Math.min(...horizontal.map((e) => Math.abs(e.y1 - g.painted.upperRight.y))) : null,
    bottomOffPx: horizontal.length ? Math.min(...horizontal.map((e) => Math.abs(e.y1 - g.painted.lowerLeft.y))) : null,
    topIsAbove: g.painted.upperRight.y < g.painted.lowerLeft.y,
    allEdgesInsideBox: edges.every(inBox),
    longestEdgePx: Math.max(0, ...edges.map((e) => Math.hypot(e.x2 - e.x1, e.y2 - e.y1))),
  };
}

async function pixels(clip) {
  const shot = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = new OffscreenCanvas(img.width, img.height);
    const c = canvas.getContext("2d", { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    return { w: img.width, h: img.height, data: [...c.getImageData(0, 0, img.width, img.height).data] };
  }, shot.toString("base64"));
}

const rgb = (css) => (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

/** The ink along the leftmost visible vertical edge, read as shown minus bare. */
async function ink(g) {
  const vertical = g.outline.edges.filter((e) => e.x1 === e.x2);
  if (vertical.length === 0) return null;
  const edge = vertical.reduce((a, b) => (a.x1 <= b.x1 ? a : b));
  const top = Math.max(Math.min(edge.y1, edge.y2), g.box.top) + 4;
  const bottom = Math.min(Math.max(edge.y1, edge.y2), g.box.top + g.box.height) - 4;
  const height = Math.min(120, Math.floor(bottom - top));
  const clip = { x: Math.floor(edge.x1) - 5, y: Math.round((top + bottom) / 2 - height / 2), width: 11, height };
  const shown = await pixels(clip);
  await page.evaluate(() => {
    document.querySelector("dialog[open] .layout-region-outline").style.visibility = "hidden";
  });
  const bare = await pixels(clip);
  await page.evaluate(() => {
    document.querySelector("dialog[open] .layout-region-outline").style.visibility = "";
  });
  const stroke = rgb(g.outline.stroke);
  const coverage = [];
  for (let y = 0; y < shown.h; y += 1) {
    let sum = 0;
    for (let x = 0; x < shown.w; x += 1) {
      const i = (y * shown.w + x) * 4;
      const channel = [0, 1, 2].reduce((best, ch) =>
        Math.abs(stroke[ch] - bare.data[i + ch]) > Math.abs(stroke[best] - bare.data[i + best]) ? ch : best,
      );
      const full = stroke[channel] - bare.data[i + channel];
      if (Math.abs(full) < 24) continue;
      sum += Math.max(0, Math.min(1, (shown.data[i + channel] - bare.data[i + channel]) / full));
    }
    coverage.push(sum);
  }
  // A dash's length is the ink it lays down along the edge, its rows' coverage
  // summed over the stroke's full width, because a dash ending part way through
  // a pixel row leaves that row half inked and a threshold counts it whole.
  const widest = Math.max(...coverage);
  const runs = [];
  coverage.forEach((row, y) => {
    const on = row > widest * 0.05;
    const last = runs[runs.length - 1];
    if (last && last.on === on) {
      last.ink += row;
      last.moment += row * y;
    } else runs.push({ on, ink: row, moment: row * y });
  });
  const dashes = runs.slice(1, -1).filter((r) => r.on);
  const lengths = dashes.map((r) => r.ink / widest);
  const centres = dashes.map((r) => r.moment / r.ink);
  const periods = centres.slice(1).map((c, i) => c - centres[i]);
  const spread = (list) => ({
    min: Math.round(Math.min(...list) * 100) / 100,
    max: Math.round(Math.max(...list) * 100) / 100,
    count: list.length,
  });
  return {
    clip,
    strokeWidthPx: Math.round(widest * 100) / 100,
    dashPx: spread(lengths),
    periodPx: spread(periods),
  };
}

/**
 * The popup scrolls inside itself and the `+` picker's figure sits below its
 * fold at 1440, so a person scrolls to it before looking or wheeling, and a wheel
 * below the popup's own edge lands on the popup and zooms nothing.
 */
async function showFigure() {
  await dialog().locator(".layer-pick-figure .react-transform-wrapper").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
}

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (letter.startsWith("+")) {
  await page.getByRole("button", { name: "패턴 불러오기", exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 });
  await dialog().locator(`input[type="radio"][value="${letter.slice(1)}"]`).click();
} else {
  await page.getByRole("button", { name: `${letter} · 패턴 수정`, exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 });
}
await page.waitForTimeout(800);

const report = { route, letter, theme: THEME, width: WIDTH, steps: [] };
for (const step of steps) {
  const entry = { step };
  if (step.corner !== undefined) {
    const box = dialog().getByLabel(step.corner, { exact: true });
    await box.click();
    await box.press("ControlOrMeta+a");
    await box.pressSequentially(step.value, { delay: 30 });
    await page.waitForTimeout(250);
  } else if (step.zoom !== undefined) {
    // Re-aimed at the edge every two notches, because the zoom holds the point
    // under the pointer and nothing else: a pointer 0.3 px off the edge at rest
    // leaves the edge some 19,000 px away at the ceiling.
    await showFigure();
    entry.at = [];
    for (let done = 0; done < step.zoom; done += 2) {
      const g = await geometry();
      const vertical = g.outline?.edges.filter((e) => e.x1 === e.x2) ?? [];
      const edge = vertical.length ? vertical.reduce((a, b) => (a.x1 <= b.x1 ? a : b)) : null;
      const x = edge && step.at !== "centre" ? edge.x1 : g.box.left + g.box.width / 2;
      const y = g.box.top + g.box.height / 2;
      if (done === 0 || step.at !== "centre") await page.mouse.move(x, y);
      entry.at.push({ x, y });
      for (let i = done; i < Math.min(done + 2, step.zoom); i += 1) {
        await page.mouse.wheel(0, -100);
        await page.waitForTimeout(40);
      }
    }
    await page.waitForTimeout(400);
  } else if (step.press !== undefined) {
    await dialog().getByRole("button", { name: step.press, exact: true }).click();
    await page.waitForTimeout(600);
  } else if (step.shot !== undefined) {
    await showFigure();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(EVIDENCE, `${step.shot}.png`) });
    entry.path = path.join(EVIDENCE, `${step.shot}.png`);
  } else if (step.measure !== undefined) {
    await showFigure();
    const g = await geometry();
    entry.geometry = g;
    entry.verdict = verdict(g);
    if (step.pixels && g.outline) entry.ink = await ink(g);
  }
  entry.refusal =
    (await dialog().locator(".notice-error").count()) > 0
      ? (await dialog().locator(".notice-error").first().textContent())?.replace(/\s+/gu, " ").trim()
      : null;
  report.steps.push(entry);
}

report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
