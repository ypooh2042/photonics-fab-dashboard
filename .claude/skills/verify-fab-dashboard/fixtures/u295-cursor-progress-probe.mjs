// The layout figure's cursor line, and the title line of the two dialogs that
// make a layout, driven by a real pointer and read off the page.
//
// The cursor half opens 정렬 마크 추가 on a ready layout, places P and Q, and
// hovers P's centre at rest and after wheel zooms, at the pixel the browser
// itself paints that centre at (the placed path's `getScreenCTM`, so the probe
// does not share the page's arithmetic). It reads `커서 위치 (x, y) µm` each
// time, then moves off the figure and reads the resting line.
//
// The progress half presses 확인, samples the title line every 50 ms until the
// dialog closes or 30 s pass, and reports each distinct text with the time it
// appeared, whether the dialog closed and where focus went. `convert` runs the
// same on 레지스트 타입 변환 with the first layer ticked.
//
// Usage, after `control-fab start --build` with a designer signed into the jar:
//
//   FAB_VERIFY_PORT=8155 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u295-cursor-progress-probe.mjs <jar> <rowName> <marks|convert> <out prefix> [light|dark] [width] [list]
//
// `list` flips the shelf to its list first, which reaches a layout that is not
// the leading card: at 400 only that card draws its controls.
// Exits 1 on a console error or warning.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, rowName, mode, out, theme = "light", width = "1440", view = "cards"] = process.argv;
if (!jarPath || !rowName || !["marks", "convert"].includes(mode) || !out) {
  console.error("usage: u295-cursor-progress-probe.mjs <jar> <rowName> <marks|convert> <out prefix> [theme] [width]");
  process.exit(2);
}

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(width), height: 900 }, colorScheme: theme });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
await page.goto(`${BASE}/layouts`, { waitUntil: "networkidle" });
await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
if (view === "list") {
  await page.getByRole("button", { name: "카드형 보기 · 목록으로", exact: true }).click();
  await page.waitForTimeout(300);
}

await page.getByRole("button", { name: `${rowName} · 레이아웃 도구`, exact: true }).click();
await page.getByRole("menuitem", { name: mode === "marks" ? "정렬 마크 추가" : "레지스트 타입 변환", exact: true }).click();
const dialog = page.locator("dialog[open]");
await dialog.waitFor();
await page
  .waitForFunction(() => document.querySelector("dialog[open] .layer-pick-figure svg g.gds-layer path") !== null, null, {
    timeout: 15000,
  })
  .catch(() => problems.push("the pattern document never replaced the rectangles"));

const lines = () =>
  page.evaluate(() => [...document.querySelectorAll("dialog[open] .layer-pick-figure > p")].map((p) => p.textContent));
const resting = await lines();

const readings = [];
if (mode === "marks") {
  const fill = (name, value) => dialog.getByRole("spinbutton", { name, exact: true }).fill(String(value));
  await fill("P x(µm)", -1000);
  await fill("P y(µm)", -500);
  await fill("Q x(µm)", 4000);
  await fill("Q y(µm)", 3000);
  await page.waitForTimeout(300);

  /** Where the browser paints mark `index`'s centre, in page pixels. */
  const centre = (index) =>
    page.evaluate((i) => {
      const path = document.querySelectorAll("dialog[open] .align-mark-new > path")[i];
      const m = path?.getScreenCTM();
      return m ? { x: m.e, y: m.f } : null;
    }, index);
  const scaleBar = () =>
    page.evaluate(() => document.querySelector('dialog[open] [data-testid="scale-bar-label"]')?.textContent ?? null);

  async function hover(what, index) {
    await page.locator("dialog[open] .layer-pick-figure").scrollIntoViewIfNeeded();
    const at = await centre(index);
    if (at === null) return readings.push({ what, at: null });
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(120);
    readings.push({ what, at, scaleBar: await scaleBar(), line: (await lines())[0] });
  }

  await hover("P at rest", 0);
  await hover("Q at rest", 1);
  await page.locator("dialog[open]").screenshot({ path: `${out}-cursor-rest.png` });
  for (const notches of [8, 10]) {
    await page.locator("dialog[open] .layer-pick-figure").scrollIntoViewIfNeeded();
    const at = await centre(0);
    await page.mouse.move(at.x, at.y);
    for (let i = 0; i < notches; i += 1) {
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(300);
    await hover(`P after ${notches} more notches`, 0);
    // A wheel notch with the pointer held still: the line must follow the drawing.
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(300);
    readings.push({ what: "one more notch, pointer still", scaleBar: await scaleBar(), line: (await lines())[0] });
    await hover("P again after that notch", 0);
  }
  await page.locator("dialog[open]").screenshot({ path: `${out}-cursor-zoomed.png` });
  await dialog.getByRole("button", { name: "처음 위치로" }).click().catch(() => {});
  await page.waitForTimeout(400);
} else {
  await dialog.getByLabel("1/0", { exact: false }).first().check();
  await page.waitForTimeout(200);
  const box = await page.locator("dialog[open] .layer-pick-figure > div").first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.waitForTimeout(120);
  readings.push({ what: "figure middle", line: (await lines())[0] });
}
await page.mouse.move(2, 2);
await page.waitForTimeout(120);
const leftFigure = await lines();

const status = () =>
  page.evaluate(() => ({
    open: document.querySelector("dialog[open]") !== null,
    line: document.querySelector('dialog[open] .dialog-title-run [role="status"]')?.textContent ?? null,
    heading: document.querySelector("dialog[open] h2")?.textContent ?? null,
    belowNotices: [...document.querySelectorAll("dialog[open] .notice")].map((n) => n.textContent),
  }));
const before = await status();
const started = Date.now();
await dialog.getByRole("button", { name: `${rowName} · 확인`, exact: true }).click();
const seen = [];
let shotRunning = false;
let shotDone = false;
while (Date.now() - started < 30000) {
  const now = await status();
  const last = seen.at(-1);
  if (!last || last.line !== now.line || last.open !== now.open) seen.push({ ms: Date.now() - started, ...now });
  if (!now.open) break;
  if (!shotRunning && now.line?.includes("중...")) {
    await page.locator("dialog[open]").screenshot({ path: `${out}-running.png` });
    await page.locator("dialog[open] .dialog-title-run").screenshot({ path: `${out}-running-title.png` });
    shotRunning = true;
  }
  if (!shotDone && now.line?.includes("완료!")) {
    await page.locator("dialog[open]").screenshot({ path: `${out}-done.png` }).catch(() => {});
    await page.locator("dialog[open] .dialog-title-run").screenshot({ path: `${out}-done-title.png` }).catch(() => {});
    shotDone = true;
  }
  await page.waitForTimeout(50);
}
const afterClose = await page.evaluate(() => ({
  focus: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
  cards: [...document.querySelectorAll(".layout-shelf > .record h2, .layout-rows > .record h2")].map((h) => h.textContent),
  spinning: document.querySelectorAll(".layout-analysis[role=status]").length,
}));
await page.screenshot({ path: `${out}-shelf-after.png` });
const overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
console.log(
  JSON.stringify({ rowName, mode, theme, width, resting, readings, leftFigure, before, seen, afterClose, overflow, problems }, null, 1),
);
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
