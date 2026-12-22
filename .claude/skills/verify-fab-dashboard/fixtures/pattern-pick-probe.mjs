// THE PATTERN PICKER'S RADIO GROUP, WHICH NO `drive` VERB CAN PRESS.
//
// `namedControl` queries `button` and `link` only, so every press-first argument
// in this harness misses a radio and the one gesture the `+` popup is made of
// could not be driven at all. references/finding-and-pressing.md records that
// measurement; this is the instrument it asks for.
//
// WHAT IT PROVES THAT A SCREENSHOT CANNOT. React's `key` never reaches the
// document and a production bundle strips the duplicate-key warning, so a group
// whose rows share an identity shows no console line and renders as a correct
// list of rows -- it is only when a reader presses the third row and the first
// one lights that anything is visibly wrong. So the pressed row and the checked
// row are compared here, by the `value` each radio carries.
//
// Scenes:
//
//   offer  open the popup and report every row: its value, its text, whether it
//          is checked and whether it is marked as already in the list.
//   pick   open it, press the row at an index, and report which row ended up
//          checked, and the layer tick list that pick offers: each row's key,
//          whether its box is disabled and whether it carries `data-locked`.
//          Exits 1 when the pressed and checked rows differ.
//   place  pick a row, press 확인, then report the pattern list the page draws.
//   import open the picker, press 내 패턴 가져오기, and report the rows of the
//          SECOND popup, which holds this person's uploads and nothing else.
//   bring  open both, press the upload at an index, press that popup's 확인, and
//          report the pattern list, what went on the wire and what the popups
//          offer when they are opened again.
//   escape open both, press Escape once, and report which dialogs are still
//          open. The inner one must close and the outer one must not.
//
// Usage, after a scene:
//   FAB_VERIFY_PORT=8120 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/pattern-pick-probe.mjs \
//       pick "/loadings?step=8" 2
//
// It exits 1 on a console problem too, which is this harness's own standard.
import fs from "node:fs";
import path from "node:path";
import { fileIdOf, whyFile404 } from "../file-404.mjs";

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
  scene = "offer",
  route = "/loadings",
  index = "0",
  shotName = "",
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

// light or dark, through `colorScheme` like every `drive` verb's theme argument.
const THEME = process.env.FAB_PROBE_THEME ?? "light";

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: THEME });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
const DB = path.join(DIR, "data", "fab_dashboard.sqlite");

/**
 * Chromium's own line for a failed resource carries no URL, so it is matched to
 * the request through `location()`, as drive.mjs does. Without that the line
 * failed the run for every file 404, the recorded exception included, while the
 * response line beside it said `known:`.
 */
page.on("console", (m) => {
  if (!["error", "warning"].includes(m.type())) return;
  const fileId = /status of 404/.test(m.text()) ? fileIdOf(m.location()?.url ?? "") : null;
  const verdict = fileId === null ? null : whyFile404(fileId, DB);
  problems.push(verdict?.gone ? `known: ${m.text()} (${verdict.why})` : m.text());
});
page.on("pageerror", (e) => problems.push(String(e)));

/**
 * The URL behind a failed resource, because the console line does not carry
 * one. references/evidence-and-cleanup.md: a layout row that outlived its bytes makes
 * `/api/beta/files/<id>` answer 404 and no component can stop Chromium logging
 * it, and that is the one recorded exception. A refusal answers the same 404,
 * so `whyFile404` reads this instance's database and only a soft-deleted row
 * or missing bytes is `known:`.
 */
page.on("response", (res) => {
  if (res.status() < 400) return;
  const url = new URL(res.url()).pathname;
  const fileId = res.status() === 404 ? fileIdOf(url) : null;
  const verdict = fileId === null ? null : whyFile404(fileId, DB);
  const line = `${res.status()} ${url}${verdict ? ` (${verdict.why})` : ""}`;
  problems.push(verdict?.gone ? `known: ${line}` : line);
});

/** What the popup sends, read off the wire, because a page may draw a row it never stored. */
const sent = [];
page.on("request", (request) => {
  if (request.method() !== "POST" || !request.url().endsWith("/api/beta/ebeam-jobs")) return;
  sent.push(JSON.parse(request.postData() ?? "{}"));
});

const ROWS = "li.layer-pick-row:has(input[type=\"radio\"])";

/**
 * The popups, innermost last.
 *
 * TWO DIALOGS OF ONE CLASS, so nothing here addresses either by class. The
 * import popup is rendered INSIDE the picker, so document order puts the outer
 * one first, and `dialog[open]` is the browser's own answer to which of them a
 * reader can see.
 */
const outer = () => page.locator("dialog[open]").first();
const inner = () => page.locator("dialog[open]").nth(1);

/** How many popups are open, which is what Escape is measured on. */
async function openDialogs() {
  return page.locator("dialog[open]").count();
}

/**
 * Every row of the group, by the `value` its radio carries.
 *
 * The whitespace is flattened because `factRun` binds a fact to its unit with
 * U+00A0, which is invisible in a report and would make every text comparison
 * here a comparison on a character nobody can see.
 */
async function rows(scope = outer()) {
  return scope.locator(ROWS).evaluateAll((nodes) =>
    nodes.map((node) => {
      const radio = node.querySelector("input[type=\"radio\"]");
      return {
        value: radio?.getAttribute("value") ?? null,
        checked: radio instanceof HTMLInputElement ? radio.checked : null,
        text: (node.textContent ?? "").replace(/\s+/gu, " ").trim(),
      };
    }),
  );
}

/** The pattern list on the page behind the popup, which is what a letter is read off. */
async function listed() {
  return page.locator("div.loading-pattern").evaluateAll((nodes) =>
    nodes.map((node) => (node.textContent ?? "").replace(/\s+/gu, " ").trim()),
  );
}

async function openPicker() {
  await page.getByRole("button", { name: "패턴 불러오기", exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 }).catch(() => undefined);
  await page.waitForTimeout(200);
}

/** The second popup, from inside the first. */
async function openImport() {
  await outer().getByRole("button", { name: "내 패턴 가져오기", exact: true }).click();
  await page.waitForTimeout(300);
}

/** 확인 inside one named popup, because two open popups each carry one. */
async function confirmIn(scope) {
  await scope.getByRole("button", { name: "확인", exact: true }).click();
  await page.waitForTimeout(1200);
}

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
const report = { scene, route, listedBefore: await listed() };

await openPicker();
report.offered = await rows();
report.distinctValues = new Set(report.offered.map((row) => row.value)).size;
report.distinctTexts = new Set(report.offered.map((row) => row.text)).size;

if (scene === "pick" || scene === "place") {
  const at = Number(index);
  const target = report.offered[at];
  if (target === undefined) {
    problems.push(`no row at index ${at}; the popup offered ${report.offered.length}`);
  } else {
    await page.locator(ROWS).nth(at).click();
    await page.waitForTimeout(200);
    const after = await rows();
    report.pressedValue = target.value;
    report.checkedValue = after.find((row) => row.checked)?.value ?? null;
    report.checkedCount = after.filter((row) => row.checked).length;
    if (report.checkedValue !== target.value) {
      problems.push(`pressed ${target.value} and ${report.checkedValue} is checked`);
    }
    if (report.checkedCount !== 1) problems.push(`${report.checkedCount} rows are checked`);
    report.layerRows = await outer()
      .locator("li.layer-pick-row:has(input[type=\"checkbox\"])")
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const box = node.querySelector("input[type=\"checkbox\"]");
          return {
            text: (node.textContent ?? "").replace(/\s+/gu, " ").trim(),
            disabled: box instanceof HTMLInputElement ? box.disabled : null,
            locked: node.getAttribute("data-locked"),
          };
        }),
      );
  }
}

if (scene === "import" || scene === "bring" || scene === "escape") {
  report.importPressPresent =
    (await outer().getByRole("button", { name: "내 패턴 가져오기", exact: true }).count()) === 1;
  await openImport();
  report.dialogsOpen = await openDialogs();
  report.imported = await rows(inner());
}

if (scene === "bring") {
  const at = Number(index);
  const target = report.imported[at];
  if (target === undefined) {
    problems.push(`no upload at index ${at}; the import popup offered ${report.imported.length}`);
  } else {
    await inner().locator(ROWS).nth(at).click();
    await page.waitForTimeout(200);
    const after = await rows(inner());
    report.pressedValue = target.value;
    report.checkedValue = after.find((row) => row.checked)?.value ?? null;
    if (report.checkedValue !== target.value) {
      problems.push(`pressed ${target.value} and ${report.checkedValue} is checked`);
    }
    await confirmIn(inner());
    report.dialogsOpenAfterImport = await openDialogs();
    report.listedAfter = await listed();
    await page.reload({ waitUntil: "networkidle" });
    await openPicker();
    report.offeredAfter = await rows();
    report.markedAfter = report.offeredAfter
      .filter((row) => row.text.includes("(선택됨)"))
      .map((row) => row.value);
    await openImport();
    report.importedAfter = await rows(inner());
    report.markedImports = report.importedAfter
      .filter((row) => row.text.includes("(선택됨)"))
      .map((row) => row.value);
  }
}

/* ESCAPE IS MEASURED AND NOT ASSERTED, because nesting two `showModal()`
   dialogs is the whole bet this design makes: the browser keeps a stack and
   closes the top of it. One press has to leave the picker standing. */
if (scene === "escape") {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  report.dialogsOpenAfterEscape = await openDialogs();
  report.pickerStillOpen = (await outer().count()) === 1;
  report.offeredAfterEscape = await rows();
  if (report.dialogsOpenAfterEscape !== 1) {
    problems.push(`${report.dialogsOpenAfterEscape} dialogs open after one Escape`);
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  report.dialogsOpenAfterSecondEscape = await openDialogs();
}

if (scene === "place" && report.checkedValue !== null) {
  await confirmIn(outer());
  report.listedAfter = await listed();
  await openPicker();
  report.offeredAfter = await rows();
  report.markedAfter = report.offeredAfter.filter((row) => row.text.includes("(선택됨)")).map((row) => row.value);
}

report.sent = sent;
report.problems = problems;
if (shotName !== "" && shotName !== "-") {
  const file = path.join(EVIDENCE, `${shotName}.png`);
  fs.mkdirSync(EVIDENCE, { recursive: true });
  await page.screenshot({ path: file, fullPage: true });
  report.shot = file;
}
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.some((line) => !line.startsWith("known:")) ? 1 : 0);
