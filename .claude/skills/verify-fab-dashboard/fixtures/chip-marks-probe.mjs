// A placement's chip marks, driven the way a person sets them: a double click on
// the placed pattern in the window, the 칩 마크 boxes under the centre, 확인.
//
//   edit    <url> <mark label> <index> '<marks json>'   open the index-th mark of
//                                                       that label, type the set, 확인
//   clear   <url> <mark label> <index>                  open it, empty every mark box, 확인
//   partial <url> <mark label> <index>                  open it, type the arm alone,
//                                                       report the refusal, then 취소
//   paste   <url> <mark label> <index>                  pick it, Ctrl+C, Ctrl+V
//   preview <url>                                       open 패턴 미리보기, count the dots
//   row     <url>                                       the 패턴 목록 rows' controls
//
// `<marks json>` is `{"arm":50,"width":2,"p":[-400,300],"q":[400,300],"s":[0,0]}`;
// R and S are ticked only when named. Two placements of one pattern share one
// accessible name, which is why a mark is addressed by its index as well.
//
// Usage, after `control-fab start --build` with the loading's owner in the jar:
//
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node chip-marks-probe.mjs <jar> <out prefix> <theme> <width> edit \
//       "/loadings?batch=1" "a · Job1 · 배치 수정" 0 '{"arm":50,...}'
//
// Prints one JSON report and writes `<out prefix>-<mode>-<theme>-<width>.png`.
// Exits 1 on a console error.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, prefix, theme, width, mode, route, label, index, marksJson] = process.argv;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: Number(width), height: 900 },
  colorScheme: theme,
});
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
const report = { mode, theme, width: Number(width) };

const canvas = page.locator("svg.loading-canvas");
const drawn = () =>
  canvas.evaluate((svg) => ({
    marks: svg.querySelectorAll(".loading-mark:not(.loading-mark-other)").length,
    chipMarks: [...svg.querySelectorAll('g[role="img"]')]
      .filter((group) => (group.getAttribute("aria-label") ?? "").includes("칩 마크"))
      .map((group) => ({
        label: group.getAttribute("aria-label"),
        rings: [...group.querySelectorAll("circle")].map((ring) => [
          Number(ring.getAttribute("cx")),
          Number(ring.getAttribute("cy")),
        ]),
      })),
  }));

function mark() {
  return page.locator(`svg.loading-canvas [aria-label="${label}"] text`).nth(Number(index ?? 0));
}

async function openPopup() {
  const box = await mark().boundingBox();
  if (box === null) throw new Error(`no mark ${index} answers to ${label}`);
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const dialog = page.locator("dialog[open]");
  await dialog.waitFor();
  return dialog;
}

const popupState = (dialog) =>
  dialog.evaluate((el) => ({
    heading: el.querySelector("h2")?.textContent ?? null,
    section: el.querySelector(".loading-dialog-section")?.textContent ?? null,
    boxes: [...el.querySelectorAll("input:not([type=checkbox])")].map((input) => [
      input.getAttribute("aria-label"),
      input.value,
    ]),
    refusal: el.querySelector(".notice-error")?.textContent ?? null,
    confirmDisabled:
      [...el.querySelectorAll("button")]
        .find((button) => button.textContent === "확인")
        ?.getAttribute("aria-disabled") ?? null,
  }));

async function fill(dialog, name, value) {
  await dialog.getByRole("spinbutton", { name, exact: true }).fill(value);
}

async function confirm(dialog) {
  await dialog.getByRole("button", { name: "확인", exact: true }).click({ force: true });
  await page.waitForFunction(() => document.querySelector("dialog[open]") === null, null, { timeout: 10_000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
}

const shot = () => page.screenshot({ path: `${prefix}-${mode}-${theme}-${width}.png`, fullPage: true });

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
report.before = mode === "row" || mode === "preview" ? undefined : await drawn();

if (mode === "edit" || mode === "clear") {
  const dialog = await openPopup();
  report.opened = await popupState(dialog);
  if (mode === "edit") {
    const marks = JSON.parse(marksJson);
    await fill(dialog, "길이(µm)", String(marks.arm));
    await fill(dialog, "폭(µm)", String(marks.width));
    for (const letter of ["P", "Q", "R", "S"]) {
      const at = marks[letter.toLowerCase()];
      if (at === undefined) continue;
      if (letter === "R" || letter === "S") {
        const tick = dialog.locator(`input[name="marker${letter}"]`);
        if (!(await tick.isChecked())) await tick.check();
      }
      await fill(dialog, `${letter} x(µm)`, String(at[0]));
      await fill(dialog, `${letter} y(µm)`, String(at[1]));
    }
  } else {
    for (const letter of ["R", "S"]) {
      const tick = dialog.locator(`input[name="marker${letter}"]`);
      if (await tick.isChecked()) await tick.uncheck();
    }
    for (const name of ["길이(µm)", "폭(µm)", "P x(µm)", "P y(µm)", "Q x(µm)", "Q y(µm)"]) {
      await fill(dialog, name, "");
    }
  }
  report.typed = await popupState(dialog);
  await page.screenshot({ path: `${prefix}-${mode}-popup-${theme}-${width}.png`, fullPage: true });
  await confirm(dialog);
  report.after = await drawn();
  await shot();
}

if (mode === "partial") {
  const dialog = await openPopup();
  await fill(dialog, "길이(µm)", "50");
  report.typed = await popupState(dialog);
  await page.screenshot({ path: `${prefix}-${mode}-${theme}-${width}.png`, fullPage: true });
  await dialog.getByRole("button", { name: "확인", exact: true }).click({ force: true });
  await page.waitForTimeout(800);
  report.stillOpen = (await page.locator("dialog[open]").count()) === 1;
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  await page.waitForTimeout(500);
  report.after = await drawn();
}

if (mode === "paste") {
  const box = await mark().boundingBox();
  if (box === null) throw new Error(`no mark ${index} answers to ${label}`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.press("Control+c");
  const start = report.before.marks;
  await page.keyboard.press("Control+v");
  await page.waitForFunction(
    (n) => document.querySelectorAll("svg.loading-canvas .loading-mark:not(.loading-mark-other)").length === n,
    start + 1,
    { timeout: 10_000 },
  );
  await page.waitForLoadState("networkidle");
  report.after = await drawn();
  await shot();
}

if (mode === "preview") {
  await page.getByRole("button", { name: "패턴 미리보기", exact: true }).click();
  await page.locator("dialog[open] svg").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  report.dots = await page.evaluate(() =>
    [...document.querySelectorAll("dialog[open] circle.pattern-preview-mark")].map((dot) => {
      const box = dot.getBoundingClientRect();
      return {
        kind: dot.classList.contains("pattern-preview-mark-chip") ? "chip" : "global",
        letter: dot.parentElement?.querySelector("text")?.textContent ?? null,
        screenPx: Math.round(box.width * 10) / 10,
      };
    }),
  );
  await shot();
}

if (mode === "row") {
  report.rows = await page.evaluate(() =>
    [...document.querySelectorAll(".loading-pattern")].map((row) => ({
      controls: [...row.querySelectorAll(":scope > button")].map((button) => button.getAttribute("aria-label")),
      columns: getComputedStyle(row).gridTemplateColumns,
    })),
  );
  await shot();
}

report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
