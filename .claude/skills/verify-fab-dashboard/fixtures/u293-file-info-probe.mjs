// 파일 정보 on a 내 레이아웃 record, driven the way a person drives it, and read
// off the browser's own state.
//
// Reports the record's fact line, the ⁝'s rows, and then, in 파일 정보, the
// title, how far the pen stands from it and the facts. Then the rename:
// the pen opens the box with focus in it, Escape drops the draft and keeps the
// dialog open with focus back on the pen, and a second press, a typed name and
// Enter save it, close the box and hand focus back to the pen with the new
// title. Last, 닫기 shuts the dialog. The row itself is read back by the caller
// with `control-fab sql`, since a probe cannot see the database.
//
// Usage, after `control-fab start --build` with a designer signed into the jar:
//
//   FAB_VERIFY_PORT=8150 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u293-file-info-probe.mjs <jar> <rowName> <new name|-> <out prefix> [light|dark] [width]
//
// With `-` as the new name the rename is not driven, which is how the dialog is
// shot at another width without renaming twice. Writes `<out prefix>-dialog.png`
// with the dialog open. Exits 1 on a console error or warning, or on a horizontal
// overflow.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, rowName, newName, out, theme = "light", width = "1440"] = process.argv;
if (!jarPath || !rowName || !newName || !out) {
  console.error("usage: u293-file-info-probe.mjs <jar> <rowName> <new name|-> <out prefix> [theme] [width]");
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

const settle = () => page.waitForTimeout(400);
const byName = (name) => page.locator(`[aria-label="${name}"]`).first();

function focused() {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) return "body";
    return active.getAttribute("aria-label") ?? active.getAttribute("name") ?? active.textContent?.trim() ?? "";
  });
}

function dialogState() {
  return page.evaluate(() => {
    const dialog = document.querySelector("dialog[open]");
    if (dialog === null) return { open: false };
    const title = dialog.querySelector("h2:not(.said-aloud)");
    const pen = dialog.querySelector('button[aria-label$="· 이름 바꾸기"]');
    const t = title?.getBoundingClientRect();
    const p = pen?.getBoundingClientRect();
    const box = dialog.getBoundingClientRect();
    return {
      open: true,
      title: title?.textContent ?? null,
      penAfterTitlePx: t && p ? Math.round(p.left - t.right) : null,
      penOnTitleLine: t && p ? Math.abs(p.top + p.height / 2 - (t.top + t.height / 2)) < 4 : null,
      box: dialog.querySelector('input[name="name"]') !== null,
      facts: [...dialog.querySelectorAll("dl dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
      notice: dialog.querySelector(".notice")?.textContent ?? null,
      dialogInsideViewport: box.left >= 0 && box.right <= window.innerWidth,
      dialogScrollsSideways: dialog.scrollWidth > dialog.clientWidth,
    };
  });
}

const facts = await page.evaluate((name) => {
  const record = [...document.querySelectorAll(".record")].find((r) => r.querySelector("h2")?.textContent === name);
  return record?.querySelector(".record-facts")?.textContent ?? null;
}, rowName);

const steps = [];
async function step(what, act) {
  await act();
  await settle();
  steps.push({ what, focus: await focused(), ...(await dialogState()) });
}

await byName(`${rowName} · 레이아웃 도구`).click();
await settle();
const menuRows = await page.evaluate(() =>
  [...document.querySelectorAll("[role=menu]:popover-open [role=menuitem]")].map((item) => item.textContent),
);
await step("파일 정보", () => page.getByRole("menuitem", { name: "파일 정보" }).click());
await page.screenshot({ path: `${out}-dialog.png` });

if (newName !== "-") {
  await step("press the pen", () => byName(`${rowName} · 이름 바꾸기`).click());
  await step("Escape in the box", () => page.keyboard.press("Escape"));
  await step("press the pen again", () => byName(`${rowName} · 이름 바꾸기`).click());
  await step("type and Enter", async () => {
    await page.locator('dialog[open] input[name="name"]').fill(newName);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1200);
  });
}
await step("닫기", () => page.locator("dialog[open]").getByRole("button", { name: /닫기$/ }).click());

const overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
await browser.close();

const report = { facts, menuRows, steps, overflow, problems };
console.log(JSON.stringify(report, null, 2));
process.exit(problems.length > 0 || overflow.scrollWidth !== overflow.clientWidth ? 1 : 0);
