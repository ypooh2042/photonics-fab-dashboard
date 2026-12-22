// The ⁝ on a 내 레이아웃 record and 정렬 마크 추가 behind it, driven by keys and
// read off the browser's own state.
//
// Two halves, because there are two claims. The menu half walks the menu-button
// keys one at a time and reports, after each, whether the popover is open, where
// focus is and what the ⁝'s `aria-expanded` says: Enter opens on the first row,
// the arrows move and wrap, Escape shuts it and hands focus back to the ⁝,
// ArrowDown opens it too, Tab out shuts it, and a press outside shuts it. A
// screenshot shows none of those.
//
// The dialog half opens 정렬 마크 추가 from the menu, types the marks given, and
// reads the figure: how many new-mark paths it draws, the letters pinned beside
// them, whether the layout's own 99:0 group is rendered and in which fill, and
// the zoomed drawing's viewBox, which grows to hold a mark placed off the
// pattern. Then it ticks 기존 99번 도형 지우기 off and on and reads the 99:0
// group again. With `confirm` it presses 확인 and reports the line beside the
// title once it reads 추가 중...; u295-cursor-progress-probe.mjs follows it to
// 완료! and the dialog closing itself. Last it presses 닫기 and reports where
// focus landed.
//
// Usage, after `control-fab start --build` with a designer signed into the jar
// and a ready layout on their shelf:
//
//   FAB_VERIFY_PORT=8142 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u291-layout-tools-probe.mjs <jar> <rowName> '<marks json>' <out prefix> \
//       [light|dark] [width] [confirm]
//
// `marks json` is `{"P":[x,y],"Q":[x,y]}` in µm, with optional `"arm"` (the
// 길이 box, half the cross, as JobMaker takes it),
// `"width"`, `"brackets"` and `"clear"` keys for the other four boxes. Writes
// `<out prefix>-menu.png` with the menu open and `<out prefix>-dialog.png` with
// the dialog filled. Exits 1 on a console error or warning.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, rowName, marksJson = "{}", out, theme = "light", width = "1440", confirm = ""] = process.argv;
if (!jarPath || !rowName || !out) {
  console.error("usage: u291-layout-tools-probe.mjs <jar> <rowName> '<marks json>' <out prefix> [theme] [width] [confirm]");
  process.exit(2);
}
const marks = JSON.parse(marksJson);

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

const triggerName = `${rowName} · 레이아웃 도구`;
const trigger = page.getByRole("button", { name: triggerName, exact: true });

function state() {
  return page.evaluate((name) => {
    const button = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === name);
    const menu = button ? document.getElementById(button.getAttribute("popovertarget")) : null;
    const active = document.activeElement;
    const box = menu?.matches(":popover-open") ? menu.getBoundingClientRect() : null;
    const at = button?.getBoundingClientRect();
    return {
      open: menu?.matches(":popover-open") ?? null,
      expanded: button?.getAttribute("aria-expanded") ?? null,
      focus:
        active === null || active === document.body
          ? "body"
          : (active.getAttribute("aria-label") ?? active.textContent?.trim() ?? null),
      focusRole: active?.getAttribute("role") ?? active?.tagName.toLowerCase() ?? null,
      items: menu ? [...menu.querySelectorAll("[role=menuitem]")].map((item) => item.textContent) : [],
      // Where the menu hangs against the ⁝: its top under the ⁝'s bottom and
      // its right edge on the ⁝'s.
      hang:
        box && at
          ? {
              topMinusTriggerBottom: Math.round(box.top - at.bottom),
              rightMinusTriggerRight: Math.round(box.right - at.right),
              width: Math.round(box.width),
              insideViewport: box.left >= 0 && box.right <= window.innerWidth,
            }
          : null,
    };
  }, triggerName);
}

const steps = [];
async function step(what, act) {
  await act();
  await page.waitForTimeout(250);
  steps.push({ what, ...(await state()) });
}

await step("at rest", async () => {});
await step("focus the ⁝ and press Enter", async () => {
  await trigger.focus();
  await page.keyboard.press("Enter");
});
await step("ArrowDown", () => page.keyboard.press("ArrowDown"));
await step("ArrowDown", () => page.keyboard.press("ArrowDown"));
await step("ArrowDown, which wraps", () => page.keyboard.press("ArrowDown"));
await step("ArrowUp, which wraps back", () => page.keyboard.press("ArrowUp"));
await step("End", () => page.keyboard.press("End"));
await step("Home", () => page.keyboard.press("Home"));
await step("Escape", () => page.keyboard.press("Escape"));
await step("ArrowDown on the ⁝", () => page.keyboard.press("ArrowDown"));
await step("Escape", () => page.keyboard.press("Escape"));
await step("Space on the ⁝", () => page.keyboard.press("Space"));
await step("Tab out of the menu", () => page.keyboard.press("Tab"));
await step("press the ⁝", () => trigger.click());
await page.screenshot({ path: `${out}-menu.png` });
await step("press outside", () => page.mouse.click(5, 450));

// The dialog half.
await trigger.click();
await page.getByRole("menuitem", { name: "정렬 마크 추가", exact: true }).click();
const dialog = page.locator("dialog[open]");
await dialog.waitFor();
await page
  .waitForFunction(() => document.querySelector("dialog[open] .layer-pick-figure svg g.gds-layer path") !== null, null, {
    timeout: 10000,
  })
  .catch(() => problems.push("the pattern document never replaced the rectangles"));
const opened = await page.evaluate(() => ({
  heading: document.querySelector("dialog[open] h2")?.textContent,
  focus: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
}));

async function fill(name, value) {
  await dialog.getByRole("spinbutton", { name, exact: true }).fill(String(value));
}
for (const letter of ["P", "Q", "R", "S"]) {
  if (!marks[letter]) continue;
  await fill(`${letter} x(µm)`, marks[letter][0]);
  await fill(`${letter} y(µm)`, marks[letter][1]);
}
if (marks.arm !== undefined) await fill("길이(µm)", marks.arm);
if (marks.width !== undefined) await fill("십자 선 폭 (µm)", marks.width);
if (marks.brackets === false) await dialog.getByLabel("꺾쇠 넣기").uncheck();
await page.waitForTimeout(300);

function figure() {
  return page.evaluate(() => {
    const zoomed = document.querySelector("dialog[open] .layer-pick-figure svg[viewBox]");
    const old = document.querySelector('dialog[open] .layer-pick-figure g.gds-layer[data-layer="99:0"]');
    const oldPath = old?.querySelector("path");
    const clear = [...document.querySelectorAll("dialog[open] label")].find((l) => l.textContent === "기존 99번 도형 지우기");
    return {
      viewBox: zoomed?.getAttribute("viewBox") ?? null,
      newMarkPaths: document.querySelectorAll("dialog[open] .align-mark-new > path").length,
      newMarkFill: (() => {
        const p = document.querySelector("dialog[open] .align-mark-new > path");
        return p ? getComputedStyle(p).fill : null;
      })(),
      newMarkVectorEffect: (() => {
        const p = document.querySelector("dialog[open] .align-mark-new > path");
        return p ? getComputedStyle(p).vectorEffect : null;
      })(),
      letters: [...document.querySelectorAll("dialog[open] .align-mark-letter")].map((t) => t.textContent),
      // Whether each letter is drawn whole inside the figure, which a letter
      // hung outside its mark was not for a mark at the frame's edge.
      lettersInside: (() => {
        const frame = document.querySelector("dialog[open] .layer-pick-figure")?.getBoundingClientRect();
        return [...document.querySelectorAll("dialog[open] .align-mark-letter")].map((t) => {
          const box = t.getBoundingClientRect();
          return frame !== undefined && box.left >= frame.left && box.top >= frame.top && box.right <= frame.right && box.bottom <= frame.bottom;
        });
      })(),
      old99: old ? { rendered: getComputedStyle(old).display !== "none", fill: oldPath ? getComputedStyle(oldPath).fill : null } : null,
      clearTick: clear ? clear.querySelector("input").checked : null,
      span: document.querySelector("dialog[open] .layer-pick-choices .step-sum")?.textContent ?? null,
      notices: [...document.querySelectorAll("dialog[open] .notice")].map((n) => n.textContent),
    };
  });
}

const filled = await figure();
const toggles = [];
if (filled.clearTick !== null) {
  await dialog.getByLabel("기존 99번 도형 지우기").uncheck();
  await page.waitForTimeout(200);
  toggles.push({ clear: false, ...(await figure()).old99 });
  await page.locator("dialog[open]").screenshot({ path: `${out}-dialog-keep.png` });
  await dialog.getByLabel("기존 99번 도형 지우기").check();
  await page.waitForTimeout(200);
  toggles.push({ clear: true, ...(await figure()).old99 });
  if (marks.clear === false) await dialog.getByLabel("기존 99번 도형 지우기").uncheck();
}
await page.locator("dialog[open]").screenshot({ path: `${out}-dialog.png` });

let confirmed = null;
if (confirm === "confirm") {
  await dialog.getByRole("button", { name: `${rowName} · 확인`, exact: true }).click();
  await page
    .waitForFunction(() => document.querySelector('dialog[open] [role="status"]')?.textContent?.includes("중..."), null, {
      timeout: 10000,
    })
    .catch(() => {});
  confirmed = await page.evaluate(() => document.querySelector('dialog[open] [role="status"]')?.textContent ?? null);
  await page.locator("dialog[open]").screenshot({ path: `${out}-dialog-done.png` });
}

// 닫기, and where focus lands: the menu row closed the menu before the dialog
// opened, so the dialog hands focus back to the ⁝.
await dialog.getByRole("button", { name: `${rowName} · 닫기`, exact: true }).click();
const closed = await page.evaluate(() => ({
  dialogOpen: document.querySelector("dialog[open]") !== null,
  focus: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
}));

const overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
console.log(JSON.stringify({ rowName, theme, width, steps, opened, filled, toggles, confirmed, closed, overflow, problems }, null, 1));
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
