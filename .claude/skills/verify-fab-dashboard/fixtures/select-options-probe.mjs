// What one select's options read, before and after each pick, off the running
// page.
//
// NO `drive` VERB ANSWERS THIS. `drive form`'s `selects` reports the label a box
// ended up holding, which is one option out of the list and only after a submit
// press; `drive buttons` does not see a select's contents at all, deliberately,
// since a box wrapped in a label is named by the label. What this unit had to
// read is the whole option list on both sides of a pick, because the defect is
// an option whose own NAME changes as a result of being picked, and no reading
// of one selected label can see that.
//
// Driven rather than asserted, which is the point. A render test can show which
// option a given state draws; only the page can show what a reader gets when
// they click the one in front of them.
//
// Usage, after a scene that leaves a step on screen:
//
//   FAB_VERIFY_PORT=8094 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/select-options-probe.mjs \
//       /chips/1 material_cleaning_recipe "1,," "1 표면 세정 · 아무것도 적지 않음"
//
// The picks are a comma-separated run of option VALUES, applied in order, with
// an empty member meaning the empty option. A value is an option id and is in no
// label, which is the reason cleaning-start-probe.mjs takes ids too.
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

const [, , route = "/chips/1", boxName = "", picks = "", row = "", jarPath = path.join(DIR, "jar.txt")] =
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

const box = () => page.locator(`[name="${boxName}"]`);

/** The whole list, which is what a reader sees with the dropdown open. */
async function options() {
  return box().evaluate((select) => ({
    holds: select.value,
    reads: [...select.options].find((option) => option.selected)?.label ?? null,
    options: [...select.options].map((option) => ({
      value: option.value,
      label: option.label,
      selected: option.selected,
      disabled: option.disabled,
    })),
  }));
}

const phases = [];
async function note(what) {
  phases.push({ after: what, ...(await options()) });
}

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (row !== "") {
  await page.getByRole("button", { name: row, exact: true }).click();
  await page.waitForTimeout(300);
}
await note("open");

for (const pick of picks === "" ? [] : picks.split(",")) {
  await box().selectOption({ value: pick });
  // Longer than FlowEditor's AUTOSAVE_AFTER_MS, so the edit this pick made has
  // landed before the next one reads the box.
  await page.waitForTimeout(2000);
  await note(`pick ${pick === "" ? "(the empty option)" : pick}`);
}

await browser.close();
console.log(JSON.stringify({ route, boxName, row, phases, problems }, null, 1));
process.exit(problems.length > 0 ? 1 : 0);
