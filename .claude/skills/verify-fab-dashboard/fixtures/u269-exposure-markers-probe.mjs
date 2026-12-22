// Which layer groups the 노광 시간 계산 dialog's figure actually renders, and in
// which colour, in the view it opens with and again after ticking boxes.
//
// A screenshot of a pattern figure cannot say whether a group is hidden or only
// too thin to see at the frame's scale, and the marker crosses are 5 um strokes
// in a 21 mm frame. So this reads the browser's own answer per group: the
// computed `display` of every `g.gds-layer` and the fill of its first shape.
//
// Usage, after `control-fab start --build` with a designer signed into the jar:
//
//   FAB_VERIFY_PORT=8136 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u269-exposure-markers-probe.mjs <jar> <light|dark> "<calculator name>" <out.png> [tick keys]
//
// `tick keys` is a comma-separated run of `L/D` keys whose boxes are ticked
// after the first reading, such as `1/0` or `1/0,99/0`. Each tick is read again.
// Exits 1 when a console error or warning fired.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, theme = "light", calculator, out, ticks = ""] = process.argv;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
await page.goto(`${BASE}/layouts`, { waitUntil: "networkidle" });
// The calculator is a row of the record's ⁝ menu since unit 291, so the name
// given is still `<rowName> · 노광 시간 계산` and the run presses the ⁝ the row's
// name spells and then the row.
await page
  .getByRole("button", { name: calculator.replace(/ · 노광 시간 계산$/, " · 레이아웃 도구"), exact: true })
  .click();
await page.getByRole("menuitem", { name: "노광 시간 계산", exact: true }).click();
await page.locator("dialog[open] .layer-pick-figure svg g.gds-layer").first().waitFor({ state: "attached" });
// The pattern document arrives in an effect; wait for it rather than reading the
// rectangles that stand in until it lands.
await page
  .waitForFunction(() => document.querySelector("dialog[open] .layer-pick-figure svg g.gds-layer path") !== null, null, {
    timeout: 10000,
  })
  .catch(() => problems.push("the pattern document never replaced the rectangles"));

function read() {
  return page.evaluate(() =>
    [...document.querySelectorAll("dialog[open] .layer-pick-figure svg g.gds-layer")].map((group) => {
      const shape = group.querySelector("path, rect, polygon");
      return {
        layer: group.getAttribute("data-layer"),
        rendered: getComputedStyle(group).display !== "none",
        fill: shape === null ? null : shape.getAttribute("fill"),
      };
    }),
  );
}

const readings = [{ ticked: [], groups: await read() }];
const ticked = [];
for (const key of ticks.split(",").filter(Boolean)) {
  await page.locator(`dialog[open] input[name="exposureLayer${key}"]`).check();
  ticked.push(key);
  readings.push({ ticked: [...ticked], groups: await read() });
}
await page.locator("dialog[open]").screenshot({ path: out });
console.log(JSON.stringify({ out, theme, readings, problems }, null, 1));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
