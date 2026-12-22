// The drawing's Ctrl+C, Ctrl+V and Delete, pressed through `page.keyboard` the
// way a person presses them, after picking marks with the real pointer.
//
//   paste  <url> <mark label>                 pick one mark, Ctrl+C, Ctrl+V twice
//   other  <url> <job radio name>             select another Job, Ctrl+V once
//   delete <url> <mark label> <mark label>    pick two (the second with Shift), Delete
//   typing <url> <mark label>                 pick one, open its parameters with a double
//                                             click, type in the first box, press every
//                                             key, then 취소
//
// Usage, after `control-fab start --build` with the loading's owner in the jar:
//
//   FAB_VERIFY_PORT=8128 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u282-window-keys-probe.mjs <jar> <out prefix> <theme> paste /loadings?step=8 "a · Job1 · 배치 수정"
//
// Each mode reloads, so the clipboard does not carry between modes; `other` runs
// paste's copy first. Prints one JSON report. Exits 1 on a console error.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, prefix, theme, mode, route, ...names] = process.argv;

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
page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
const report = { mode, theme };

const canvas = page.locator("svg.loading-canvas");
const state = () =>
  canvas.evaluate((svg) => ({
    chosen: svg.getAttribute("data-chosen"),
    marks: [...svg.querySelectorAll(".loading-mark:not(.loading-mark-other)")].map((mark) => ({
      label: mark.getAttribute("aria-label"),
      picked: mark.getAttribute("data-picked") === "true",
    })),
  }));
const markCount = async () => (await state()).marks.length;
const settle = async (count) => {
  await page.waitForFunction(
    (n) => document.querySelectorAll("svg.loading-canvas .loading-mark:not(.loading-mark-other)").length === n,
    count,
    { timeout: 10_000 },
  );
  await page.waitForLoadState("networkidle");
};

async function pressMark(label, modifiers = []) {
  const letter = page.locator(`svg.loading-canvas [aria-label="${label}"] text`).first();
  const box = await letter.boundingBox();
  if (box === null) throw new Error(`no mark answers to ${label}`);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  for (const key of modifiers) await page.keyboard.up(key);
}

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
report.before = await state();

if (mode === "paste" || mode === "other") {
  await pressMark(names[0] ?? "");
  report.picked = await state();
  await page.keyboard.press("Control+c");
}

if (mode === "paste") {
  const start = await markCount();
  await page.keyboard.press("Control+v");
  await settle(start + 1);
  report.afterFirst = await state();
  await page.keyboard.press("Control+v");
  await settle(start + 2);
  report.afterSecond = await state();
  await page.screenshot({ path: `${prefix}-paste-${theme}.png`, fullPage: true });
}

if (mode === "other") {
  await page.getByRole("radio", { name: names[1] ?? "" }).click();
  await page.waitForLoadState("networkidle");
  const start = await markCount();
  report.otherBefore = await state();
  await page.keyboard.press("Control+v");
  await settle(start + 1);
  report.otherAfter = await state();
  await page.screenshot({ path: `${prefix}-other-${theme}.png`, fullPage: true });
}

if (mode === "delete") {
  const start = await markCount();
  await pressMark(names[0] ?? "");
  await pressMark(names[1] ?? "", ["Shift"]);
  report.picked = await state();
  await page.screenshot({ path: `${prefix}-delete-picked-${theme}.png`, fullPage: true });
  await page.keyboard.press("Delete");
  await settle(start - 2);
  report.after = await state();
  await page.screenshot({ path: `${prefix}-delete-after-${theme}.png`, fullPage: true });
}

if (mode === "typing") {
  await pressMark(names[0] ?? "");
  await page.keyboard.press("Control+c");
  const letter = await page.locator(`svg.loading-canvas [aria-label="${names[0]}"] text`).first().boundingBox();
  await page.mouse.dblclick(letter.x + letter.width / 2, letter.y + letter.height / 2);
  const box = page.locator("dialog[open] input").first();
  await box.waitFor();
  report.picked = await state();
  report.box = await box.evaluate((input) => input.getAttribute("aria-label") ?? input.name);
  await box.click();
  await box.press("End");
  await page.keyboard.type("1");
  for (const key of ["Delete", "Backspace", "Control+c", "Control+v", "Backspace"]) await page.keyboard.press(key);
  await page.waitForTimeout(1_500);
  report.focused = await page.evaluate(() => document.activeElement?.tagName);
  report.boxValue = await box.inputValue();
  await page.screenshot({ path: `${prefix}-typing-${theme}.png`, fullPage: true });
  await page.locator("dialog[open]").getByRole("button", { name: "취소" }).click();
  await page.waitForTimeout(1_000);
  report.after = await state();
}

report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
