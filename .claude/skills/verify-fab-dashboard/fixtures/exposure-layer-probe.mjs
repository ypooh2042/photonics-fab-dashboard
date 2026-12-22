// The layer card on a PHOTOLITHO step, driven the way a designer drives it.
//
// It was both lithographies' card and is now photolitho's alone: an e-beam step
// names several doses, each with its own layers, and `exposure-group-probe.mjs`
// is that card's probe. Nothing in this file changed when that one arrived,
// which is the point. 포토리소그래피의 경우 단일 dose만 선택되므로 여러 레이어를
// 선택할 수 있도록 하되 1개 도즈만이 단일 스텝에 적용되도록 함.
//
// Nothing else here can reach it. The card's boxes do not exist until its add
// glyph has been pressed, so `drive form` has no control to fill and
// `drive click` loses the row it added on the next page load; `autosave-probe`
// types into a field name written into it and these selects are not there when
// it starts. The feature file has recorded that gap since unit 98.
//
// Three scenes, one per thing that can go wrong:
//
//   tick     press the glyph once per layer and set each select. Proves the
//            choice reaches the row and prices the booking.
//   untick   press every remove button. The card has to come back to "every
//            allowed layer", which is the key's ABSENCE and not an empty list,
//            so what this proves is read with `control-fab sql`.
//   read     open the step and report the card as it stands, with the boxes it
//            draws. One dose, outside, and no dose inside a row.
//   verdict  open the step, press 슬롯 고르기, take the first slot row the
//            dialog offers, press 확인, and report the verdict the panel then
//            lands. `drive colors` cannot reach this any more: its fields
//            argument fills `[name="bookSlot"]`, which was a select on the
//            panel and is a modal dialog from unit 60, so that recipe times out
//            waiting for a control the page no longer has.
//
// Usage, after `control-fab start --build` and a scene with a flow:
//
//   FAB_VERIFY_PORT=8099 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/exposure-layer-probe.mjs \
//       tick /chips/5 "2 전자빔리소그래피 · 300 µC/cm² · 일반 노광" "1/0,2/0,3/0" doseUcCm2=300
//
// The layer keys are `layer/datatype`, which is the select's own option value.
// The fifth argument is the step's one dose as `<box name>=<value>`, typed key
// by key before the layers are ticked, which is the order the owner put them in:
// 노광할 dose를 선택하고, 레이어를 맞추어 선택해주면. It is `exposureMjCm2`,
// which is mJ/cm² of light and not the e-beam's µC/cm² of charge. Leave it off
// to tick layers onto a dose already stored.
// It exits 1 on a console problem, and what the row holds is read separately,
// deliberately: a probe that checked its own write against its own memory would
// pass on a page that never sent anything.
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
const EVIDENCE = process.env.FAB_VERIFY_EVIDENCE ?? "/tmp/fab-verify-evidence";
const BASE = `http://127.0.0.1:${PORT}`;

const [
  ,
  ,
  scene = "read",
  route = "/chips/1",
  row = "",
  keys = "",
  dose = "",
  jarPath = path.join(DIR, "jar.txt"),
] = process.argv;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));

const writes = [];
page.on("request", (request) => {
  if (request.method() !== "POST" || !request.url().endsWith("/api/beta/flows")) return;
  const parsed = JSON.parse(request.postData() ?? "{}");
  if (parsed.type === "set_step") writes.push({ stepId: parsed.stepId, params: parsed.plannedParams });
});

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (row !== "") {
  await page.getByRole("button", { name: row, exact: true }).click();
  await page.waitForTimeout(200);
}

const ADD = "노광할 레이어 · 레이어 추가";

/** Every box the card and the pane draw, by name, so a dose inside a row would show up here. */
async function boxes() {
  return page.locator(".flow-detail-inner input, .flow-detail-inner select").evaluateAll((nodes) =>
    nodes.map((node) => ({
      name: node.getAttribute("name"),
      value: node.value,
      tag: node.tagName.toLowerCase(),
    })),
  );
}

function says() {
  return page.locator(".flow-detail-inner .record-actions .step-sum").innerText();
}

const report = { scene, route, row };

if (scene === "tick") {
  if (dose !== "") {
    const [name, value] = dose.split("=");
    const box = page.locator(`[name="${name}"]`);
    await box.click();
    await box.fill("");
    // Key by key with a human gap, for the reason autosave-probe gives: a
    // `fill` sets the value in one event and exercises a different debounce.
    await box.pressSequentially(value, { delay: 90 });
    await page.waitForTimeout(1200);
    report.typedDose = { name, value };
  }
  const wanted = keys.split(",").filter((key) => key !== "");
  for (const [index, key] of wanted.entries()) {
    await page.getByRole("button", { name: ADD, exact: true }).click();
    await page.waitForTimeout(150);
    await page.locator(`[name="exposedLayer${index + 1}"]`).selectOption(key);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(2000);
  report.ticked = wanted;
  report.selects = await page
    .locator('.flow-detail-inner select[name^="exposedLayer"]')
    .evaluateAll((nodes) => nodes.map((node) => node.value));
  report.saidAfter = await says();
  report.railSays = await page.locator('.step-row [aria-current="true"]').innerText();
  report.writes = writes.length;
  report.lastWrite = writes.at(-1) ?? null;
} else if (scene === "untick") {
  const removes = page.locator('.flow-detail-inner .layer-row button[aria-label^="노광 레이어 빼기"]');
  report.rowsBefore = await removes.count();
  // Always the first one, because the list shortens under the press and an
  // index taken before the first click names a row that has moved.
  for (let left = report.rowsBefore; left > 0; left -= 1) {
    await removes.first().click();
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(2000);
  report.rowsAfter = await removes.count();
  report.cardSays = await page.locator(".flow-detail-inner .flow-card .step-sum").last().innerText();
  report.saidAfter = await says();
  report.writes = writes.length;
  report.lastWrite = writes.at(-1) ?? null;
} else if (scene === "verdict") {
  // `keys` is the index of the slot row to take, because a row's own name is
  // built from a date this scene computes relative to today.
  const which = Number(keys === "" ? 0 : keys);
  await page.getByRole("button", { name: "슬롯 고르기", exact: true }).click();
  await page.waitForTimeout(400);
  const rows = page.locator(".slot-pick-dialog .slot-pick-row-name");
  report.slotRows = await rows.allInnerTexts();
  await rows.nth(which).click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await page.waitForTimeout(1200);
  report.verdict = await page.locator(".flow-detail-inner .book-card").innerText();
  report.offers = await page
    .locator(".flow-detail-inner .book-card button")
    .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim() ?? ""));
}

report.boxes = await boxes();
report.cardLines = await page.locator(".flow-detail-inner .flow-card .step-sum").allInnerTexts();
await page.screenshot({
  path: path.join(EVIDENCE, `exposure-layer-${scene}.png`),
  fullPage: true,
});
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
