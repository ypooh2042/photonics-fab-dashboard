// What a booked step's form offers, and what typing into it costs the window.
//
// Nothing else here can answer either half. `drive fields` reports a box's
// width and not whether a reader may type into it, so a locked box and an open
// one are the same row to it; and `drive colors` and `drive form` fill with
// `page.fill`, which sets a value in one event, so the debounce they exercise
// is not the one a person types through. This types key by key, counts the
// POSTs from inside the page, and reads back what the panel and the rail then
// say.
//
// Three scenes:
//
//   boxes   every control in the detail pane with its name, whether it is
//           enterable, and what it holds. The one measurement behind `의뢰
//           공정인 경우엔 애초에 이 파라미터 자체가 입력가능한 란으로 제공되어서는
//           안됨`: a commissioned exposure's 빔 전류 is present, shut, and
//           holding the booked slot's own figure.
//   edits   a parameter that does not move the exposure estimate, then a dose
//           that does, then the dose put back. Each stop records what was
//           written, what the panel says and what the rail says, which is the
//           whole of `확보한 시간 103분, 지금 조건으로는 N분` as a reader meets it.
//   panel   the booked panel's heading and every sentence under it, read once.
//
// Usage, after `control-fab start --build`, a scene with a commissioned chip,
// and a booking on its body:
//
//   FAB_VERIFY_PORT=8107 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/booked-edit-probe.mjs \
//       edits /chips/1 "4 전자빔리소그래피 · 300 µC/cm² · 5 nA · 일반 노광"
//
// What the row holds is read separately with `control-fab sql`, deliberately: a
// probe that checked its own write against its own memory would pass on a page
// that never sent anything.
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

const [, , scene = "boxes", route = "/chips/1", row = "", jarPath = path.join(DIR, "jar.txt")] =
  process.argv;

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

// Counted at the network, as autosave-probe.mjs counts them and for its reason:
// a beacon does not go through window.fetch.
const writes = [];
page.on("request", (request) => {
  if (request.method() !== "POST" || !request.url().endsWith("/api/beta/flows")) return;
  const body = request.postData();
  const parsed = body === null ? {} : JSON.parse(body);
  if (parsed.type === "set_step") writes.push({ stepId: parsed.stepId, params: parsed.plannedParams });
});

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (row !== "") {
  await page.getByRole("button", { name: new RegExp(`^${row.split(" · ")[0]} `) }).click();
  await page.waitForTimeout(300);
}

/** Key by key with a human gap, which is the only way to exercise a debounce. */
async function typeInto(name, text, perKeyMs = 90) {
  const box = page.locator(`[name="${name}"]`);
  await box.click();
  await box.fill("");
  await box.pressSequentially(text, { delay: perKeyMs });
}

/**
 * Every control in the pane with whether a reader may type into it.
 *
 * `disabled` is read off the element rather than off the markup's attribute, so
 * a box shut by a parent fieldset would report the same as one shut by its own
 * attribute. `enterable` is the question the owner asked, which is narrower than
 * presence: a locked box is a fact about the step and the surface shows it
 * rather than hiding it, which FieldBoxes' own comment argues for.
 */
function boxes() {
  return page.$$eval(".flow-detail-inner input, .flow-detail-inner select, .flow-detail-inner textarea", (nodes) =>
    nodes.map((node) => ({
      name: node.getAttribute("name"),
      label: node.closest("label")?.querySelector("span")?.textContent?.trim() ?? null,
      enterable: !node.disabled && node.getAttribute("aria-disabled") !== "true",
      holds: "value" in node ? node.value : null,
    })),
  );
}

function says() {
  return page
    .locator(".flow-detail-inner .record-actions .step-sum")
    .innerText()
    .catch(() => "");
}

/** Every sentence the booking panel is showing, heading first. */
async function panel() {
  return {
    heading: await page
      .locator(".book-card .tagline")
      .innerText()
      .catch(() => ""),
    facts: await page.locator(".book-card .slot-facts").allInnerTexts(),
    sentences: await page.locator(".book-card .step-sum").allInnerTexts(),
    warnings: await page.locator(".book-card .notice-warn").allInnerTexts(),
  };
}

function railSays() {
  return page
    .locator('.step-row [aria-current="true"]')
    .innerText()
    .catch(() => "");
}

const report = { scene, route, row };

if (scene === "boxes") {
  report.boxes = await boxes();
  report.sentences = await page.locator(".flow-detail-inner > .step-sum").allInnerTexts();
  report.panel = await panel();
} else if (scene === "panel") {
  report.panel = await panel();
} else if (scene === "edits") {
  const stops = [];
  const stop = async (at) => {
    await page.waitForTimeout(2200);
    stops.push({
      at,
      writes: writes.length,
      says: await says(),
      rail: await railSays(),
      warnings: (await panel()).warnings,
      errors: await page.locator(".flow-detail-inner .notice-error").allInnerTexts(),
    });
  };

  // A develop time is not an input to the exposure estimate, so this is the
  // write that must land and say nothing.
  await typeInto("developS", "95");
  await stop("develop time typed, which the estimate does not read");

  // The dose is. 9000 over 300 is thirty times the charge, which is the one
  // edit that can leave a reservation too small.
  await typeInto("doseUcCm2", "9000");
  await stop("dose raised to 9000");

  await typeInto("doseUcCm2", "300");
  await stop("dose put back to 300");

  report.stops = stops;
  report.boxes = await boxes();
} else if (scene === "clear") {
  // The dose box emptied on a step a window is holding, which the gate refuses
  // before a booking and nothing can refuse after one: PLANNED_STEP_PARAMS
  // relaxes presence, so the key is simply dropped and the row stores. There is
  // no estimate left to compare, so the panel says so instead of a figure.
  const box = page.locator('[name="doseUcCm2"]');
  await box.click();
  await box.fill("");
  await page.waitForTimeout(2200);
  report.says = await says();
  report.rail = await railSays();
  report.panel = await panel();
} else {
  console.error(`unknown scene ${scene}`);
  await browser.close();
  process.exit(3);
}

await browser.close();
console.log(JSON.stringify({ ...report, writes, writeCount: writes.length, problems }, null, 1));
process.exit(problems.length > 0 ? 1 : 0);
