// A FINISHED FLOW BECOMES EACH MACHINE'S 사용 이력, driven the way a designer
// does it: a flow built through the editor, a recipe picked so the 장비 box
// fills, a 실측값 recorded against a 측정 장비, the spine filled to its end on
// the listing, and the closing popup's 장비 answered.
//
// Usage, after `equipment-scene.sh` and the machines features/equipment.md's
// slice 3 section names, signed in as the designer:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u308-equipment-history-probe.mjs \
//       <chip name> <etch recipe option id> <measuring machine id> <dicing machine id|-> <shot dir>
//
// It prints one JSON verdict: what each press left on the page, and every
// console problem, 4xx and page error seen on the way. It exits 1 on a problem.
import fs from "node:fs";
import path from "node:path";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;
const SETTLE_MS = 1200;

const [, , chipName, recipeId, semId, sawId, shotDir] = process.argv;

const cookies = fs
  .readFileSync(path.join(DIR, "jar.txt"), "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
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

const verdict = {};
const settle = () => page.waitForTimeout(SETTLE_MS);
const button = (name) => page.getByRole("button", { name, exact: true });
const dot = (position, label) =>
  page.getByRole("button", { name: new RegExp(`^${chipName} · ${position} ${label} · 여기까지 완료`) });
const railRow = (position, label) => page.getByRole("button", { name: new RegExp(`^${position} ${label}`) }).first();
const overflow = () =>
  page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));

await page.goto(`${BASE}/chips`, { waitUntil: "networkidle" });
await button("새 공정 플로우 · 추가").click();
const newFlow = page.getByRole("dialog", { name: "새 공정 플로우" });
await newFlow.locator('input[name="name"]').fill(chipName);
await newFlow.locator('input[name="ebeamMode"][value="self_run"]').check();
await newFlow.locator('select[name="substrate"]').selectOption("other");
await newFlow.locator('input[name="substrate_typed"]').fill("SiN300");
await newFlow.getByRole("button", { name: "공정 플로우 추가" }).click();
// Creation opens the editor directly. Check that Back finds its new row
// before following the same pen as before.
await page.waitForURL(/\/chips\/\d+$/);
await page.goBack({ waitUntil: "networkidle" });
await page.getByRole("link", { name: `${chipName} · 공정 편집`, exact: true }).click();
await page.waitForURL(/\/chips\/\d+/);
await page.waitForLoadState("networkidle");
verdict.chipUrl = page.url();

for (const label of ["전자빔리소그래피", "식각", "칩 다이싱"]) {
  await button("스텝 추가").click();
  await page.locator(".type-list").getByRole("button", { name: label, exact: true }).click();
  await settle();
}

await railRow(1, "전자빔리소그래피").click();
verdict.ebeamBox = await page.locator('select[name="equipment"]').inputValue();

await railRow(2, "식각").click();
await page.selectOption('select[name="material_etch_chemistry"]', recipeId);
verdict.etchBoxAfterRecipe = await page.locator('select[name="equipment"]').inputValue();
await railRow(1, "전자빔리소그래피").click();
await settle();

await page.goto(`${BASE}/chips`, { waitUntil: "networkidle" });
await dot(2, "식각").click();
await settle();

await page.goto(verdict.chipUrl, { waitUntil: "networkidle" });
await railRow(2, "식각").click();
await page.fill('input[name="stepHeightAfterStripNmMeasured"]', "182");
await page.selectOption('select[name="measuredEquipment"]', semId);
await settle();
verdict.measuringBox = await page.locator('select[name="measuredEquipment"]').inputValue();
await page.locator('select[name="measuredEquipment"]').scrollIntoViewIfNeeded();
await page.screenshot({ path: path.join(shotDir, "pane-measuring-box-1440-light.png") });
await railRow(1, "전자빔리소그래피").click();
await settle();

await page.goto(`${BASE}/chips`, { waitUntil: "networkidle" });
await dot(3, "칩 다이싱").click();
await page.waitForSelector("dialog[open]", { timeout: 5000 });
const dialog = page.locator("dialog[open]");
const onward = dialog.getByRole("button", { name: /^(실측값 입력으로|다음 단계로)$/ });
if (await onward.count()) await onward.click();
verdict.dialogRows = await dialog.locator(".completion-step > legend").allTextContents();
verdict.dialogSelects = await dialog
  .locator("select")
  .evaluateAll((all) => all.map((s) => ({ name: s.name, value: s.value, label: s.getAttribute("aria-label") })));
await page.screenshot({ path: path.join(shotDir, "completion-dialog-1440-light.png") });
verdict.dialogOverflow1440 = await overflow();
await page.setViewportSize({ width: 400, height: 900 });
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(shotDir, "completion-dialog-400-light.png") });
verdict.dialogOverflow400 = await overflow();
await page.setViewportSize({ width: 1440, height: 900 });
if (sawId !== "-") await dialog.locator("select").first().selectOption(sawId);
await dialog.getByRole("button", { name: "공정 최종 완료", exact: true }).click();
await settle();
verdict.rowFacts = await page
  .locator(".record")
  .filter({ hasText: chipName })
  .locator(".record-facts")
  .first()
  .textContent();

verdict.problems = problems;
console.log(JSON.stringify(verdict, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
