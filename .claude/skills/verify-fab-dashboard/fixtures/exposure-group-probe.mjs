// The dose-group card on an e-beam step, driven the way a designer drives it.
//
// 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각 도즈마다 레이어
// 지정해주는 식으로. A step holds one or more exposure groups, each with its own
// dose box and its own layer dialog behind a pen, so nothing else in this directory
// can reach it: `exposure-layer-probe.mjs` drives the PHOTOLITHO card, whose
// boxes are named `exposedLayer<n>` and whose dose is in the parameter pack,
// and `drive form` has no control to fill until the add glyph has been pressed.
//
// Scenes, one per thing that can go wrong:
//
//   read     open the step and report the card as it stands: every box with its
//            name and value, the notices, and the rail row's own line.
//   set      drive the card to a spec and report what was written. The spec is
//            `<dose>:<layer>+<layer>;<dose>:` with groups separated by `;` and a
//            group's layers by `+`; a group with nothing after its colon states
//            no layers, which means every pattern layer.
//            It adds and removes groups until the count matches, types each dose
//            key by key, and ticks each group's layers in its dialog. One layer may
//            be in several groups. `dialogs` is each dialog's rows as it opened,
//            which is where a row says which other doses write it.
//   delete   press one group's remove glyph and report the card after it.
//   cap      press the add glyph until the control stops offering one, which is
//            how the eighth group and the refused ninth are read.
//   verdict  open the step, press 슬롯 고르기, take a slot row by index, press
//            확인, and report the verdict the panel lands.
//
// Usage, after `control-fab start --build` and `exposure-layer-scene.sh`:
//
//   FAB_VERIFY_PORT=8199 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/exposure-group-probe.mjs \
//       set /chips/3 "2 전자빔리소그래피" "1200:1/0;300:2/0"
//
// The row is matched by regex and not by exact name, because `drive.mjs`
// truncates a computed accessible name at 60 characters and a filled-in step's
// rail row is longer than that.
//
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

const [, , scene = "read", route = "/chips/1", row = "", spec = "", jarPath = path.join(DIR, "jar.txt")] =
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

const writes = [];
page.on("request", (request) => {
  if (request.method() !== "POST" || !request.url().endsWith("/api/beta/flows")) return;
  const parsed = JSON.parse(request.postData() ?? "{}");
  if (parsed.type === "set_step") writes.push({ stepId: parsed.stepId, params: parsed.plannedParams });
});

const ADD_GROUP = "노광 도즈 · 도즈 추가";
const pickLayers = (group) => `도즈 ${group} · 노광 레이어 고르기`;
const removeGroup = (group) => `도즈 ${group} · 도즈 빼기`;

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (row !== "") {
  await page.getByRole("button", { name: new RegExp(row.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first().click();
  await page.waitForTimeout(250);
}

/** Every box the card and the pane draw, by name, which is how a dose inside a group is told from one outside. */
function boxes() {
  return page.locator(".flow-detail-inner input, .flow-detail-inner select").evaluateAll((nodes) =>
    nodes.map((node) => ({
      name: node.getAttribute("name"),
      value: node.value,
      tag: node.tagName.toLowerCase(),
      options:
        node.tagName === "SELECT"
          ? [...node.options].filter((option) => !option.disabled).map((option) => option.value)
          : undefined,
    })),
  );
}

function groupCount() {
  return page.locator(".flow-detail-inner .exposure-group").count();
}

function notices() {
  return page.locator(".flow-detail-inner .notice-error").allInnerTexts();
}

function cardLines() {
  return page.locator(".flow-detail-inner .flow-card .step-sum").allInnerTexts();
}

async function typeInto(name, value) {
  const box = page.locator(`[name="${name}"]`);
  await box.click();
  await box.fill("");
  // Key by key with a human gap, for the reason autosave-probe gives: a `fill`
  // sets the value in one event and exercises a different debounce.
  await box.pressSequentially(String(value), { delay: 80 });
  await page.waitForTimeout(150);
}

/** `1200:1/0+2/0;300:` as the card's own terms. */
function parseSpec(text) {
  return text
    .split(";")
    .filter((part) => part !== "")
    .map((part) => {
      const [dose, layers = ""] = part.split(":");
      return { dose, layers: layers.split("+").filter((key) => key !== "") };
    });
}

const report = { scene, route, row };

if (scene === "set") {
  const wanted = parseSpec(spec);
  report.groupsBefore = await groupCount();
  report.dialogs = [];
  while ((await groupCount()) > wanted.length) {
    await page.getByRole("button", { name: removeGroup(await groupCount()), exact: true }).click();
    await page.waitForTimeout(200);
  }
  while ((await groupCount()) < wanted.length) {
    await page.getByRole("button", { name: ADD_GROUP, exact: true }).click();
    await page.waitForTimeout(250);
  }
  for (const [index, group] of wanted.entries()) {
    const at = index + 1;
    await typeInto(`doseUcCm2${at}`, group.dose);
    await page.getByRole("button", { name: pickLayers(at), exact: true }).click();
    const rows = page.locator(".layer-pick-dialog[open] .layer-pick-row");
    report.dialogs.push(await rows.allInnerTexts());
    for (const box of await rows.locator("input:enabled").all()) {
      const key = (await box.getAttribute("name")).replace("exposureLayer", "");
      await box.setChecked(group.layers.includes(key));
    }
    await page.screenshot({ path: path.join(EVIDENCE, `exposure-group-dialog-${at}.png`) });
    await page.locator(".layer-pick-dialog[open]").getByRole("button", { name: "확인", exact: true }).click();
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(2200);
  report.wanted = wanted;
  report.groupsAfter = await groupCount();
} else if (scene === "addgroup") {
  // One gesture and then one dose, which is the smallest thing that can land:
  // the add seeds the group with the first unwritten layer and leaves its dose box
  // empty, and an empty dose is a card no save could store, so the write goes
  // when the dose is typed. `writes` is therefore the number this scene is
  // about.
  report.groupsBefore = await groupCount();
  await page.getByRole("button", { name: ADD_GROUP, exact: true }).click();
  await page.waitForTimeout(1400);
  report.writesAfterAdd = writes.length;
  report.noticesAfterAdd = await notices();
  await typeInto(`doseUcCm2${report.groupsBefore + 1}`, spec === "" ? "600" : spec);
  await page.waitForTimeout(2200);
  report.groupsAfter = await groupCount();
} else if (scene === "delete") {
  report.groupsBefore = await groupCount();
  await page.getByRole("button", { name: removeGroup(Number(spec || 1)), exact: true }).click();
  await page.waitForTimeout(2200);
  report.groupsAfter = await groupCount();
} else if (scene === "cap") {
  const add = page.getByRole("button", { name: ADD_GROUP, exact: true });
  report.presses = [];
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const offered = (await add.isEnabled()) && (await add.getAttribute("disabled")) === null;
    report.presses.push({ groups: await groupCount(), offered });
    if (!offered) break;
    await add.click();
    await page.waitForTimeout(200);
  }
  report.groupsAfter = await groupCount();
  await page.waitForTimeout(2200);
} else if (scene === "verdict" || scene === "book") {
  const which = Number(spec === "" ? 0 : spec);
  await page.getByRole("button", { name: "슬롯 고르기", exact: true }).click();
  await page.waitForTimeout(400);
  const rows = page.locator(".slot-pick-dialog .slot-pick-row-name");
  report.slotRows = await rows.allInnerTexts();
  await rows.nth(which).click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await page.waitForTimeout(1500);
  report.verdict = await page.locator(".flow-detail-inner .book-card").innerText();
  if (scene === "book") {
    // The slot has to be picked before this button exists, which is why the two
    // scenes share everything above.
    await page.getByRole("button", { name: "이 슬롯에 예약", exact: true }).click();
    await page.waitForTimeout(1800);
    report.booked = await page.locator(".flow-detail-inner .book-card").innerText();
  }
}

report.groups = await groupCount();
// The booking panel as it stands, which is where a standing reservation says it
// no longer covers the work: the dose is what it was priced from, so every
// scene here can change it.
const panel = page.locator(".flow-detail-inner .book-card");
report.panel = (await panel.count()) === 0 ? null : await panel.innerText();
report.boxes = await boxes();
report.notices = await notices();
report.cardLines = await cardLines();
report.railSays = await page.locator('.step-row [aria-current="true"]').innerText();
report.writes = writes.length;
report.lastWrite = writes.at(-1) ?? null;
const shot = path.join(EVIDENCE, `exposure-group-${scene}.png`);
await page.screenshot({ path: shot, fullPage: true });
report.shot = shot;
report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
