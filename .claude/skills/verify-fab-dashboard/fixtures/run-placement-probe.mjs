// What only a browser can say about stopping a run on /slots/timetables: that
// the question names exactly the dates the press then closes, that the press
// leaves half-typed boxes alone and saves none of them, that a page
// left open since before a stop cannot undo it by saving, that the placement
// button names what it skipped, and that the sentence after a restart goes once
// the slots are laid. What was stored is read out of the database.
//
// It CHANGES the scene: run it once, after run-placement-scene.sh.
//
// Usage:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<this skill>/playwright.mjs \
//     node .claude/skills/verify-fab-dashboard/fixtures/run-placement-probe.mjs [shot dir]
//
// Exits 1 when any check fails.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const PAGE = `http://127.0.0.1:${PORT}/slots/timetables`;
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const cookies = fs
  .readFileSync(path.join(DIR, "jar.txt"), "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const sql = (query) =>
  execFileSync("sqlite3", [`file:${DIR}/data/fab_dashboard.sqlite?mode=ro`, query], { encoding: "utf8" }).trim();
const stored = (key) =>
  sql(`SELECT anchor_date, every_weeks, placement_enabled FROM slot_timetable_schedules WHERE timetable_key = '${key}'`);
const laid = (key) => Number(sql(`SELECT COUNT(*) FROM slots WHERE placed_by_timetable = '${key}'`));
const openDates = (key) =>
  sql(`SELECT on_date FROM slots WHERE placed_by_timetable = '${key}' AND closed_at IS NULL ORDER BY on_date`);
const closedCount = (key) =>
  Number(sql(`SELECT COUNT(*) FROM slots WHERE placed_by_timetable = '${key}' AND closed_at IS NOT NULL`));
const switches = () => Number(sql("SELECT COUNT(*) FROM audit_log WHERE action = 'slot_timetable.placement_set'"));

const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

const browser = await chromium.launch();
const problems = [];
async function open(width = 1440, lang = "ko") {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  await context.addCookies([...cookies, { name: "lang", value: lang, domain: "127.0.0.1", path: "/" }]);
  const page = await context.newPage();
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.goto(PAGE, { waitUntil: "networkidle" });
  return page;
}
const card = (page, name) => page.locator(".timetable-card", { has: page.getByRole("heading", { name, exact: true }) });
const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
const placeNow = async (page) => {
  await press(page, "지금 배치하기");
  await page.getByText("새로 깐 슬롯").waitFor();
  await page.waitForLoadState("networkidle");
};
async function shot(page, name) {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
}

const LP = "LP Oxide 500nm 증착";
const PE = "PE Oxide 증착";
const BEAM = "e-beam 노광";

const old = await open();
const page = await open();

// Half-typed boxes, then a stop.
const lp = card(page, LP);
const before = stored("cvd_oxide_lp");
const rows = switches();
await lp.locator('[name="everyWeeks"]').fill("");
await lp.locator('[name="anchorDate"]').fill("2026-11-19");
const stop = page.getByRole("button", { name: `${LP} · 정기 배치 중단`, exact: true });
const offered = openDates("cvd_oxide_lp");
await stop.focus();
await page.keyboard.press("Enter");
const asked = await lp.locator(".escape-scope .meta").innerText();
check("the question names the dates that are open and empty",
  (asked.match(/\d{4}-\d{2}-\d{2}/g) ?? []).join("\n") === offered, asked);
check("asking stores nothing", stored("cvd_oxide_lp") === before && openDates("cvd_oxide_lp") === offered);
await shot(page, "09-asking");
await page.keyboard.press("Escape");
check("Escape drops the question and keeps focus on the switch",
  (await lp.getByText("닫힐 슬롯").count()) === 0 &&
  (await page.evaluate(() => document.activeElement?.textContent)) === "정기 배치 중단");
await page.keyboard.press("Enter");
await press(page, `${LP} · 중단하고 닫기`);
await lp.getByText("정기 배치 중단됨").waitFor();
const shut = offered.split("\n").length;
check("the press closes those dates and says how many",
  openDates("cvd_oxide_lp") === "" && closedCount("cvd_oxide_lp") === shut &&
  (await lp.innerText()).replaceAll("\u00a0", " ").includes(`이번에 닫은 정기 슬롯 · ${shut}`), shut);
check("a stop is stored and the schedule is not", stored("cvd_oxide_lp") === before.replace(/1$/, "0"), stored("cvd_oxide_lp"));
check("the half-typed boxes still hold what was typed",
  (await lp.locator('[name="everyWeeks"]').inputValue()) === "" &&
  (await lp.locator('[name="anchorDate"]').inputValue()) === "2026-11-19");
check("one press is one trail row", switches() === rows + 1);
check("the stopped card names no coming date", !(await lp.innerText()).includes("다음 일정"));
await page.getByRole("button", { name: `${LP} · 정기 배치 다시 시작`, exact: true }).waitFor();
check("focus stays on the switch", (await page.evaluate(() => document.activeElement?.textContent)) === "정기 배치 다시 시작");
await shot(page, "10-stopped-with-unsaved-boxes");

// The page opened before the stop still offers one, and saves without undoing it.
await press(old, `${LP} · 정기 배치 중단`);
await press(old, `${LP} · 중단하고 닫기`);
await card(old, LP).getByText("정기 배치 중단됨").waitFor();
check("and says it closed none", (await card(old, LP).innerText()).replaceAll("\u00a0", " ").includes("이번에 닫은 정기 슬롯 · 0"));
check("a second stop from an older page stays a stop, with no second row",
  stored("cvd_oxide_lp").endsWith("|0") && switches() === rows + 1);
await card(old, LP).locator('[name="everyWeeks"]').fill("1");
await card(old, LP).locator('button[type="submit"]').click();
await card(old, LP).getByText("저장했습니다").waitFor();
check("a schedule saved while stopped is stored and stays stopped", stored("cvd_oxide_lp") === "2026-11-20|1|0", stored("cvd_oxide_lp"));

// The e-beam stopped and taken weekly: a placement would lay the weeks between.
await press(old, `${BEAM} · 정기 배치 중단`);
await press(old, `${BEAM} · 중단하고 닫기`);
await card(old, BEAM).getByText("정기 배치 중단됨").waitFor();
await card(old, BEAM).locator('[name="everyWeeks"]').fill("1");
await card(old, BEAM).locator('button[type="submit"]').click();
await card(old, BEAM).getByText("저장했습니다").waitFor();
await press(old, `${LP} · 정기 배치 다시 시작`);
await card(old, LP).getByText("다시 시작했습니다").waitFor();
await shot(old, "11-just-restarted");
const beam = laid("ebeam_window");
const oxide = laid("cvd_oxide_lp");
await placeNow(old);
const said = await old.getByText("새로 깐 슬롯").innerText();
check("a placement lays the restarted run on its saved schedule and not the stopped e-beam",
  laid("ebeam_window") === beam && laid("cvd_oxide_lp") > oxide,
  { beam: [beam, laid("ebeam_window")], lp: [oxide, laid("cvd_oxide_lp")] });
check("the result names the runs it skipped", said.includes("중단됨") && said.includes(BEAM) && said.includes(PE), said);
await card(old, LP).getByText("다시 시작했습니다").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
check("the restart sentence goes once the slots are laid", !(await card(old, LP).innerText()).includes("다시 시작했습니다"));
check("and leaves the dates the stop closed closed", closedCount("cvd_oxide_lp") === shut);
await shot(old, "12-placed-after-restart");

for (const lang of ["ko", "en"]) {
  const narrow = await open(400, lang);
  const names = await narrow.getByRole("button").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label") ?? b.textContent));
  const links = await narrow.locator(".timetable-card a").evaluateAll((all) => all.map((a) => a.getAttribute("aria-label") ?? a.textContent));
  check(`${lang} 400: no overflow, and no two controls share a name`,
    (await narrow.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) === 0 &&
    new Set([...names, ...links]).size === names.length + links.length);
  await shot(narrow, `13-${lang}-400`);
}

check("no console problem", problems.length === 0, problems);
await browser.close();
process.exit(failed.length === 0 ? 0 : 1);
