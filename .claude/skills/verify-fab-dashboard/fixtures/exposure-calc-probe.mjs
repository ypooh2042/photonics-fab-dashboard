// The 노광 시간 계산 dialog on /layouts, driven the way a designer drives it.
//
// Nothing else here can reach it. The dialog exists only after an icon press, so
// `drive form` has no control to fill and `drive fields` reports the boxes
// without ever reading the figure they produce; and the one thing worth proving
// is a SEQUENCE, which is the printed minutes changing with a tick while the
// figure's revealed groups change with it. No `drive` verb reads a page twice.
//
// It reads the figure's visibility OFF THE DOM and not off the screenshot.
// `LayoutGridPreview` hides every `g.gds-layer` with a `display: none` rule in an
// inline `<style>` and re-reveals the keys it is handed, so what a reader gets is
// the browser's resolved `display` per group. A screenshot of a layer drawn as a
// 0.5 µm line in a 14.8 mm frame is a few pixels either way, and counting shapes
// in an image is how a figure that reveals the wrong group passes by eye.
//
// Usage, after `control-fab start --build` and `exposure-layer-scene.sh`:
//
//   FAB_VERIFY_PORT=8095 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/exposure-calc-probe.mjs \
//       "three-layers · 노광 시간 계산" 300 5 "1/0,2/0"
//
// The second argument is the dose, typed key by key. The third is the beam
// current in nA, which is one of the select's six option values. The fourth is a
// comma-separated run of layer keys to tick ONE AT A TIME, with a reading taken
// before the first tick and after every one of them, because the claim is about
// the figure moving rather than about where it ends up.
//
// It exits 1 on a console problem and 1 on a reading that holds no minutes where
// minutes were expected, so a dialog that stopped answering fails the run rather
// than reporting an empty string as a pass.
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
  opener = "three-layers · 노광 시간 계산",
  dose = "300",
  current = "5",
  keys = "1/0,2/0",
  theme = "light",
  width = "1440",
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
const ctx = await browser.newContext({
  viewport: { width: Number(width), height: 900 },
  colorScheme: theme === "dark" ? "dark" : "light",
  deviceScaleFactor: 2,
});
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));

// Nothing in this dialog writes, so a POST during the run is itself the defect:
// a calculator that saved a dose onto something would be changing a row the
// designer was only asking a question about.
const posts = [];
page.on("request", (request) => {
  if (request.method() === "POST") posts.push(request.url());
});

await page.goto(`${BASE}/layouts`, { waitUntil: "networkidle" });
// The calculator is a row of the record's ⁝ menu since unit 291, so the name
// given is still `<rowName> · 노광 시간 계산` and the run presses the ⁝ the row's
// name spells and then the row.
await page
  .getByRole("button", { name: opener.replace(/ · 노광 시간 계산$/, " · 레이아웃 도구"), exact: true })
  .click();
await page.getByRole("menuitem", { name: "노광 시간 계산", exact: true }).click();
await page.waitForTimeout(400);

const dialog = page.locator("dialog.layer-pick-dialog[open]");
const doseBox = dialog.locator('input[name="doseUcCm2"]');

await dialog.locator('select[name="beamCurrentNa"]').selectOption(current);
await doseBox.click();
// Key by key with a human gap, for the reason autosave-probe gives: a `fill`
// sets the value in one event, and this dialog recomputes per keystroke.
await doseBox.pressSequentially(dose, { delay: 90 });
await page.waitForTimeout(300);
// The pattern document arrives in an effect, so the first reading would be the
// fallback rectangles rather than the layout's polygons. Both are correct
// figures and only one of them is the one a designer gets after a moment.
await page.waitForLoadState("networkidle");
await page.waitForTimeout(400);

/**
 * Every fact the answer block prints, plus the figure's groups with the
 * `display` the browser resolved for each.
 */
async function reading(after) {
  // The answer's own element, by the attribute it carries, and NOT the first
  // `p.step-sum` in the dialog. Measured: that selector returns the intro
  // sentence, which stands above the answer and is there in every state, so a
  // refusal read that way reports the wrong sentence and reads as the refusal
  // being wrong rather than the reading.
  const answer = dialog.locator("[data-exposure-answer]");
  const kind = await answer.getAttribute("data-exposure-answer");
  const facts = await dialog.locator("dl.slot-facts > dd").allInnerTexts();
  const groups = await dialog.locator(".layer-pick-figure g.gds-layer").evaluateAll((nodes) =>
    nodes.map((node) => ({
      layer: node.getAttribute("data-layer"),
      display: getComputedStyle(node).display,
      paths: node.querySelectorAll("path, rect, polygon").length,
    })),
  );
  return {
    after,
    kind,
    minutes: facts[0]?.replace(/ /g, " ") ?? null,
    areaMeasured: facts[1]?.replace(/ /g, " ") ?? null,
    layerCount: facts[2] ?? null,
    doses: facts[3]?.replace(/ /g, " ") ?? null,
    refusal: kind === "estimated" ? null : await answer.innerText(),
    listSays: await dialog.locator(".layer-pick-choices p.step-sum").allInnerTexts(),
    figureSays: await dialog.locator(".layer-pick-figure p.step-sum").allInnerTexts(),
    shownGroups: groups.filter((group) => group.display !== "none").map((group) => group.layer),
    hiddenGroups: groups.filter((group) => group.display === "none").map((group) => group.layer),
    // Which of the two drawings is up, read off the group contents rather than
    // off the sentence, so the sentence can be checked against it.
    pathsPerShownGroup: groups
      .filter((group) => group.display !== "none")
      .map((group) => `${group.layer}:${group.paths}`),
  };
}

const readings = [await reading("nothing ticked")];
for (const key of keys.split(",").filter((key) => key !== "")) {
  await dialog.locator(`input[name="exposureLayer${key}"]`).check();
  await page.waitForTimeout(250);
  readings.push(await reading(`ticked ${key}`));
}

// The region the stylesheet's own measured bug was in. `shot` reads the
// document, and `.layer-pick-body` once scrolled inside a document that did
// not, so the dialog's own box is read here as well as the page's.
const boxes = await dialog.evaluate((element) => {
  const body = element.querySelector(".layer-pick-body");
  return {
    dialog: { scrollWidth: element.scrollWidth, clientWidth: element.clientWidth },
    body: body === null ? null : { scrollWidth: body.scrollWidth, clientWidth: body.clientWidth },
    document: {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    },
  };
});

await page.screenshot({
  path: path.join(EVIDENCE, `exposure-calc-${theme}-${width}.png`),
  fullPage: true,
});

// A reading that found no answer element at all is the failure this probe exists
// to catch, and an empty string reads as a pass without it.
for (const entry of readings) {
  if (entry.kind === null) problems.push(`no answer at all after ${entry.after}`);
  if (entry.kind === "estimated" && entry.minutes === null) {
    problems.push(`an estimate printing no minutes after ${entry.after}`);
  }
}
for (const url of posts) problems.push(`the calculator POSTed to ${url}`);

console.log(JSON.stringify({ opener, dose, current, theme, width, readings, boxes, problems }, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
