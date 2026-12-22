// Choosing on the fit graph which measured etches the fit uses, through the
// running app. One group with a dead time that two long, near-film records hide,
// and four records of one time that land within a few pixels of each other.
//
// Usage, after equipment-scene.sh, whose accounts it assumes:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u332-etch-fit-choice-probe.mjs [shot dir]
//
// It seeds its own machine, recipe and flows once, and clears every choice on
// them before it starts, so a second run begins where the first did. Every
// figure is invented. Exits 1 when any check fails.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const CF = path.join(path.dirname(fileURLToPath(import.meta.url)), "../control-fab");
const BASE = `http://127.0.0.1:${PORT}`;
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

const sql = (query) => execFileSync(CF, ["sql", query], { encoding: "utf8" }).trim();
function cookiesOf(username, password) {
  execFileSync(CF, ["account-login", username, password], { stdio: "ignore" });
  return fs
    .readFileSync(path.join(DIR, "jar.txt"), "utf8")
    .split("\n")
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((f) => f.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));
}
const accounts = {
  designer: cookiesOf("designer_u305", "DesignPass_123"),
  operator: cookiesOf("operator_u305", "OperatorPass_123"),
  admin: cookiesOf("admin_u305", "AdminPass_123"),
};

function send(who, method, at, body) {
  return fetch(`${BASE}${at}`, {
    method,
    headers: {
      "content-type": "application/json",
      origin: BASE,
      cookie: accounts[who].map((c) => `${c.name}=${c.value}`).join("; "),
    },
    body: JSON.stringify(body),
  });
}
async function must(who, method, at, body) {
  const response = await send(who, method, at, body);
  const answer = await response.json();
  if (response.status >= 400) throw new Error(`${method} ${at} ${response.status} ${JSON.stringify(answer)}`);
  return answer;
}

const CLUSTER = ["pick 90 a", "pick 90 b", "pick 90 c", "pick 90 d"];
const LONG = ["pick long a", "pick long b"];
const MEASURED = [...CLUSTER, "pick 150", "pick 210", ...LONG];

async function seed() {
  const machine = async (group, name) =>
    (
      await must("operator", "POST", "/api/beta/equipment", {
        group, name, institution: "Fab A", info: "", spec: [], capabilities: [], method: null, directUse: true,
        sampleSizes: [], substrates: [], etchMaterials: [],
      })
    ).equipment.id;
  const etcher = await machine("etch", "Etcher Pick A");
  const profiler = await machine("measurement", "Profiler Pick");
  const option = async (catalogKey, label, details = null) => {
    await must("admin", "POST", "/api/beta/admin/catalog", { catalogKey, label, labelEn: label, details });
    return Number(sql(`SELECT id FROM step_catalog_options WHERE catalog_key='${catalogKey}' AND label='${label}'`));
  };
  const recipe = { kind: "listed", optionId: await option("etch_chemistry", "Pick etch", { etchRateNmPerMin: 90 }) };
  const substrate = {
    kind: "listed",
    optionId: await option("substrate", "Pick nitride 300", { topMaterial: "Si3N4", topThicknessNm: 300 }),
  };
  const flow = (command) => must("designer", "POST", "/api/beta/flows", command);
  const etch = async (name, t, a) => {
    const chip = (await flow({ type: "create_chip", name, layoutId: null, ebeamMode: "self_run", substrate })).chip.id;
    const step = (await flow({ type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 })).step.id;
    if (a !== null) await flow({ type: "set_flow_progress", chipId: chip, doneThrough: 1 });
    await flow({
      type: "set_step", stepId: step, note: null, equipmentId: etcher,
      measuredEquipmentId: a === null ? null : profiler,
      plannedParams: { durationS: t }, plannedMaterials: { etch_chemistry: recipe },
      actualParams: a === null ? {} : { stepHeightAfterStripNm: a },
    });
  };
  for (const [index, [t, a]] of [[90, 84], [90, 88], [92, 86], [90, 90], [150, 171], [210, 262], [330, 292], [360, 288]].entries())
    await etch(MEASURED[index], t, a);
  await etch("pick plan", 150, null);
}

if (sql("SELECT COUNT(*) FROM equipment WHERE name='Etcher Pick A'") === "0") await seed();
const etcher = Number(sql("SELECT id FROM equipment WHERE name='Etcher Pick A'"));
const planned = Number(sql("SELECT id FROM chips WHERE name='pick plan'"));
const stepOf = (chip) => Number(sql(`SELECT s.id FROM flow_steps s JOIN chips c ON c.id = s.chip_id WHERE c.name='${chip}'`));
sql(`DELETE FROM etch_fit_choices WHERE step_id IN (SELECT id FROM flow_steps WHERE equipment_id = ${etcher})`);
sql("UPDATE chips SET updated_at = '2026-01-01 00:00:00' WHERE name LIKE 'pick %'");

const browser = await chromium.launch();
async function open(who, at, { width = 1440, theme = "light", lang = "ko" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, deviceScaleFactor: 2 });
  await context.addCookies([...accounts[who], { name: "lang", value: lang, domain: "127.0.0.1", path: "/" }]);
  const page = await context.newPage();
  page.problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  await page.goto(`${BASE}${at}`, { waitUntil: "networkidle" });
  return page;
}
const machinePage = `/equipment/${etcher}`;
const plain = (text) => text.replaceAll("\u00a0", " ");
const pointOf = (page, chip) => page.locator(`.etch-fit-press > button[title^="${chip.replaceAll(" ", "\u00a0")}\u00a0"]`);
const lines = async (page) => (await page.locator(".etch-fit-records > li > span").allTextContents()).map(plain);
const fitText = async (page) => plain(await page.locator(".equipment-etch-fit").first().textContent());

/** A real pointer at the middle of the mark, whatever is painted there. */
async function press(page, chip) {
  const point = pointOf(page, chip);
  await point.scrollIntoViewIfNeeded();
  const at = await point.boundingBox();
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
}
/** Sets one record's box, opening its point when it is not listed, and waits for the page the server sends back. */
async function choose(page, chip, included) {
  const box = page.locator(`input[name="etchFit${stepOf(chip)}"]`);
  if ((await box.count()) === 0) await press(page, chip);
  await box.click();
  const hollow = page.locator(`.etch-fit-press > button[title^="${chip.replaceAll(" ", "\u00a0")}\u00a0"][aria-label$="${(included ? "피팅에 쓴 기록" : "피팅에서 뺀 기록").replaceAll(" ", "\u00a0")}"]`);
  await hollow.waitFor({ state: "attached", timeout: 10000 });
  return box;
}
/** Every state is shot at each width and theme on a page of its own, reached the way a person reaches it. */
async function shoot(name, pressed) {
  if (!shots) return;
  for (const [width, theme, lang] of [[1440, "light", "ko"], [1440, "dark", "ko"], [400, "light", "ko"], [400, "dark", "en"]]) {
    const page = await open("operator", machinePage, { width, theme, lang });
    if (pressed !== null) await press(page, pressed);
    await page.mouse.move(0, 0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${name} ${width} ${theme}: overflow 0, problems []`, overflow === 0 && page.problems.length === 0, [overflow, page.problems]);
    await page.evaluate(() => window.scrollTo(0, 0));
    const clip = await page.locator(".equipment-etch").boundingBox();
    await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}-${lang}.png`), fullPage: true, clip });
    await page.context().close();
  }
}
/** The flow editor's 예상 식각 깊이 card, as the designer of an etch nobody has measured. */
async function predicted() {
  const page = await open("designer", `/chips/${planned}`);
  const card = page.locator(".flow-card", { hasText: "예상 식각 깊이" }).first();
  if ((await card.count()) === 0) await page.locator(".step-pick").first().click();
  const text = plain(await card.locator(".flow-card-head").textContent());
  await page.context().close();
  return text;
}

const before = await predicted();
const page = await open("operator", machinePage);
const flat = await fitText(page);
check("the two long records hold the fit at the origin", /\(n=8\)/.test(flat) && !flat.includes("지연"), flat);
check("an editor is told what a press does", (await page.getByText("점을 누르면 그 기록을 피팅에 넣거나 뺄 수 있습니다.").count()) === 1);

for (const chip of CLUSTER) {
  await press(page, chip);
  const listed = await lines(page);
  check(
    `pressing ${chip} lists the whole cluster and marks it`,
    listed.length === 4 && CLUSTER.every((name) => listed.some((line) => line.startsWith(name))) &&
      (await page.locator('.etch-fit-rings > span').count()) === 4,
    listed,
  );
  await press(page, chip);
  check(`a second press on ${chip} closes it`, (await lines(page)).length === 0);
}
await shoot("cluster-open", CLUSTER[0]);

await page.route("**/etch-fit", (route) => route.abort());
await press(page, LONG[0]);
const refusedBox = page.locator(`input[name="etchFit${stepOf(LONG[0])}"]`);
await refusedBox.click();
await page.locator(".etch-fit-picked .notice-error").waitFor();
check("a failed save says so and the box is back where it was", await refusedBox.isChecked(), await page.locator(".etch-fit-picked .notice-error").textContent());
await page.unroute("**/etch-fit");
page.problems.length = 0;

const timed = async () => plain(await page.locator(".etch-fit-time output").textContent());
await page.locator('input[name="targetDepthNm"]').fill("120");
const longer = await timed();
for (const chip of LONG) {
  const box = await choose(page, chip, false);
  check(`${chip} is out, its line still open and its box clear`, !(await box.isChecked()) && (await lines(page)).some((line) => line.startsWith(chip)));
}
const steep = await fitText(page);
check("the fit has its dead time back", /지연 \d+ s \(n=6\)/.test(steep), steep);
const labelled = (await page.locator(".etch-fit-label > tspan").allTextContents()).map(plain);
check("the line is labelled with the new rate and its delay", labelled.length === 2 && labelled.every((said) => steep.includes(said)), labelled);
const expectedS = (rate, delay) => Number(delay) + (120 * 60) / Number(rate);
const [, steepRate, steepDelay] = steep.match(/([\d.]+) nm\/min, 지연 (\d+) s/);
const shorter = await timed();
check(
  "the time for a typed depth follows the fit",
  longer !== shorter && Math.abs(Number(shorter.match(/식각 시간 (\d+) s/)?.[1]) - expectedS(steepRate, steepDelay)) <= 1.1,
  [longer, shorter],
);
await page.reload({ waitUntil: "networkidle" });
check("a reload holds it", (await fitText(page)) === steep);
const remarks = await page.locator(".equipment-etch-table tbody tr").evaluateAll((rows) => rows.map((row) => [row.children[1].textContent, row.lastElementChild.textContent.replaceAll("\u00a0", " ")]));
check("비고 names the two taken out and no other", remarks.every(([chip, remark]) => remark === (LONG.includes(chip) ? "피팅 제외" : "")), remarks);
const after = await predicted();
check("the flow editor's 예상 식각 깊이 follows", before !== after && before.includes("8건") && after.includes("6건"), [before, after]);
await shoot("taken-out", LONG[0]);

await choose(page, LONG[0], true);
check("putting one back takes it in again", /\(n=7\)/.test(await fitText(page)), await fitText(page));

for (const chip of MEASURED.filter((name) => name !== LONG[1])) await choose(page, chip, false);
check(
  "with everything out the points stay and the line and its label go",
  (await page.locator(".etch-fit-point").count()) >= MEASURED.length && (await page.locator(".etch-fit-line, .etch-fit-label").count()) === 0,
  await fitText(page),
);
check("the flow editor falls back to the recipe's own value", (await predicted()).includes("레시피 값"), await predicted());
await shoot("nothing-fitted", null);
await choose(page, "pick 150", true);
check("a record goes back in from there", /\(n=1\)/.test(await fitText(page)), await fitText(page));

await page.reload({ waitUntil: "networkidle" });
const last = pointOf(page, LONG[1]);
await pointOf(page, LONG[0]).focus();
await page.keyboard.press("Tab");
const ring = await last.evaluate((node) => ({ focused: node === document.activeElement, outline: getComputedStyle(node).outline, name: node.getAttribute("aria-label") }));
check("Tab reaches a point, with a ring and a name", ring.focused && ring.outline.includes("2px") && ring.outline.includes("solid") && ring.name !== "", ring);
await page.keyboard.press("Enter");
check("Enter opens it", (await lines(page)).some((line) => line.startsWith(LONG[1])));
await page.locator(`input[name="etchFit${stepOf(LONG[1])}"]`).focus();
await page.keyboard.press("Space");
await page.waitForFunction(() => document.querySelector(".equipment-etch-fit").textContent.includes("n=2"));
check("Space in the box puts it in and keeps the focus there", (await page.evaluate(() => document.activeElement.getAttribute("name"))) === `etchFit${stepOf(LONG[1])}`);
await page.getByRole("button", { name: "닫기" }).click();
check("닫기 closes the list and hands the point its focus back", (await lines(page)).length === 0 && (await last.evaluate((node) => node === document.activeElement)));
check("nothing on the console", page.problems.length === 0, page.problems);

const reader = await open("designer", machinePage);
check(
  "a plain member sees the graph and no press",
  (await reader.locator(".etch-fit-point").count()) >= MEASURED.length &&
    (await reader.locator(".etch-fit-press, .etch-fit-graph button").count()) === 0 &&
    (await reader.getByText("점을 누르면").count()) === 0,
);
const refusal = await send("designer", "POST", `/api/beta/flow-steps/${stepOf("pick 150")}/etch-fit`, { included: false });
check("and the route refuses them", refusal.status === 403, refusal.status);
check(
  "no choice touched a flow's modified time",
  sql("SELECT COUNT(*) FROM chips WHERE name LIKE 'pick %' AND updated_at <> '2026-01-01 00:00:00'") === "0",
);

await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed`);
  process.exit(1);
}
