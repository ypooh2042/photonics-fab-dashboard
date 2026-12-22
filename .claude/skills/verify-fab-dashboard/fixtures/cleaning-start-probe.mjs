// Whether picking a cleaning solution fills the time and temperature in, what
// it costs in writes, and whether an edit afterwards survives.
//
// autosave-probe.mjs cannot answer any of it. Its scenes all type into a box,
// and what has to be exercised here is a `<select>` whose change handler writes
// two other controls in the same edit. `drive form` cannot answer it either: it
// sets a select and then clicks a submit, so what it measures is a press rather
// than the debounce a pick goes through.
//
// Three phases, which are the three states the row can be left in. Each runs on
// its own step in its own page session, so the row read back afterwards is that
// phase's own answer and not the one before it.
//
//   pick        choose a solution carrying both defaults. The boxes fill in.
//   edit        the same, then type over the time. The typed figure is the one
//               that lands.
//   repick      the same, then type over the time, then choose a second
//               solution. The second solution's defaults replace the first's,
//               and a figure it does not name is left alone.
//
// The writes are counted at the network, so a beacon counts, which is the same
// reason autosave-probe.mjs counts them there.
//
// Usage, after `control-fab start --build` and a chip holding cleaning steps:
//
//   FAB_VERIFY_PORT=8098 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/cleaning-start-probe.mjs \
//       pick /chips/1 "1 표면 세정 · 아무것도 적지 않음" 1 2
//
// The last two arguments are the option ids of the first and second solution,
// because a select is set by option value and an id is not in any label. What
// the row holds is read separately with `control-fab sql`, deliberately, for
// the reason autosave-probe.mjs gives.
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

const [
  ,
  ,
  phase = "pick",
  route = "/chips/1",
  row = "",
  firstOption = "1",
  secondOption = "2",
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

/** What each gesture of the phase left on screen, so a wrong figure is attributable to the gesture before it. */
const phases = [];
const writes = [];
page.on("request", (request) => {
  if (request.method() !== "POST" || !request.url().endsWith("/api/beta/flows")) return;
  const body = request.postData();
  const parsed = body === null ? {} : JSON.parse(body);
  if (parsed.type === "set_step") {
    writes.push({ at: phases.length, stepId: parsed.stepId, params: parsed.plannedParams, materials: parsed.plannedMaterials });
  }
});

async function boxes() {
  return {
    solution: await page.locator('[name="material_cleaning_chemistry"]').inputValue(),
    durationMin: await page.locator('[name="durationMin"]').inputValue(),
    temperatureC: await page.locator('[name="temperatureC"]').inputValue(),
    // The line above the boxes, which is the whole of what tells a designer a
    // figure is a default rather than theirs.
    says: (await page.locator(".flow-detail-inner .step-sum").allInnerTexts()).filter((text) =>
      /기본값|defaults/.test(text),
    ),
  };
}

async function note(what) {
  phases.push({ after: what, writesSoFar: writes.length, ...(await boxes()) });
}

/** Key by key with a human gap, which is the only way to exercise the debounce. */
async function typeInto(name, text, perKeyMs = 90) {
  const box = page.locator(`[name="${name}"]`);
  await box.click();
  await box.fill("");
  await box.pressSequentially(text, { delay: perKeyMs });
}

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (row !== "") {
  await page.getByRole("button", { name: row, exact: true }).click();
  await page.waitForTimeout(200);
}
await note("open");

await page.locator('[name="material_cleaning_chemistry"]').selectOption(firstOption);
await page.waitForTimeout(2000);
await note("pick");

if (phase === "edit" || phase === "repick") {
  await typeInto("durationMin", "70");
  await page.waitForTimeout(2000);
  await note("edit");
}

if (phase === "repick") {
  await page.locator('[name="material_cleaning_chemistry"]').selectOption(secondOption);
  await page.waitForTimeout(2000);
  await note("repick");
}

await browser.close();
console.log(JSON.stringify({ phase, route, row, phases, writes, writeCount: writes.length, problems }, null, 1));
process.exit(problems.length > 0 ? 1 : 0);
