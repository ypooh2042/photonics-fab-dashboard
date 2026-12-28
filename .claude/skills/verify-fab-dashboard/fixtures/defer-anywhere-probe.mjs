// What only a browser can say about moving a stopped run's work into a slot a
// person opened: that the stop leaves the reserved day alone, that the popup
// offers the hand-opened slot and sends it, that the minutes it showed before the
// press are the ones stored, and what the designer then reads.
// What was stored is read out of the database.
//
// It CHANGES the scene: run it once, after defer-anywhere-scene.sh.
//
// Usage:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<this skill>/playwright.mjs \
//     node .claude/skills/verify-fab-dashboard/fixtures/defer-anywhere-probe.mjs [shot dir]
//
// Exits 1 when any check fails.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;
const CF = path.join(import.meta.dirname, "..", "control-fab");
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const sql = (query) =>
  execFileSync("sqlite3", [`file:${DIR}/data/fab_dashboard.sqlite?mode=ro`, query], { encoding: "utf8" }).trim();
const plain = (text) => text.replaceAll("\u00a0", " ");
const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

const browser = await chromium.launch();
const problems = [];
/** A page signed in as this person, through the harness's own login. */
async function as(username, password) {
  execFileSync(CF, ["login"], { stdio: "ignore" });
  execFileSync(CF, ["account-login", username, password], { stdio: "ignore" });
  const cookies = fs
    .readFileSync(path.join(DIR, "jar.txt"), "utf8")
    .split("\n")
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((f) => f.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([...cookies, { name: "lang", value: "ko", domain: "127.0.0.1", path: "/" }]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  return page;
}
const go = (page, where) => page.goto(`${BASE}${where}`, { waitUntil: "networkidle" });
const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** The same state at both widths, with nothing spilling out of either. `about` is what the picture is of. */
async function shot(page, name, about = null) {
  for (const width of [1440, 400]) {
    await page.setViewportSize({ width, height: 900 });
    check(`${name} at ${width}: no overflow`, (await overflow(page)) === 0);
    if (about) await about.evaluate((element) => element.scrollIntoView({ block: "center" }));
    if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: about === null });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const optionsOf = async (page) => (await page.locator('[name="deferTarget"] option').allInnerTexts()).map(plain);

const BEAM = "e-beam 노광";
const PLACED = "placed_by_timetable = 'ebeam_window'";
const source = sql(`SELECT slot_id FROM bookings ORDER BY id LIMIT 1`);
const sourceDay = sql(`SELECT on_date FROM slots WHERE id = ${source}`);

const admin = await as("admin_u10", "AdminPass_123");

// Stop the run.
await go(admin, "/slots/timetables");
const open = sql(`SELECT on_date FROM slots WHERE ${PLACED} AND closed_at IS NULL ORDER BY on_date`).split("\n");
await button(admin, `${BEAM} · 정기 배치 중단`).click();
const asked = (await admin.locator(".timetable-card .escape-scope .meta").innerText()).match(/\d{4}-\d{2}-\d{2}/g);
check("the stop names every open date but the reserved one",
  asked.join() === open.filter((date) => date !== sourceDay).join(), { asked, reserved: sourceDay });
await shot(admin, "20-stop-question", button(admin, `${BEAM} · 중단하고 닫기`));
await button(admin, `${BEAM} · 중단하고 닫기`).click();
await admin.getByText("정기 배치 중단됨").first().waitFor();
check("and closes exactly those",
  sql(`SELECT on_date FROM slots WHERE ${PLACED} AND closed_at IS NOT NULL ORDER BY on_date`) === asked.join("\n") &&
  sql(`SELECT id FROM slots WHERE ${PLACED} AND closed_at IS NULL`) === source);

// Open a later day by hand at another current.
const later = new Date(`${sourceDay}T00:00:00Z`);
later.setUTCDate(later.getUTCDate() + 2);
const handDay = later.toISOString().slice(0, 10);
const post = (page, where, body) =>
  page.evaluate(
    async ([url, sent]) =>
      (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sent) })).json(),
    [where, body],
  );
const openByHand = async (onDate, beamCurrentNa) =>
  (
    await post(admin, "/api/beta/slots", {
      type: "open",
      stepType: "ebeam_litho",
      schedule: { kind: "rationed", onDate, durationMinutes: 120 },
      beamCurrentNa,
      ebeamLoadingCount: 1,
      operatorMemo: null,
      requirementSet: "kanc_ebeam_v1",
      inChargeUserId: null,
    })
  ).slot.id;
const opened = await openByHand(handDay, 5);

// Move the reserved day's work into it.
await go(admin, `/slots/${source}`);
const subject = `${BEAM} · ${sourceDay}`;
await button(admin, `${subject} · 다음 런으로 미루기`).click();
const offered = await optionsOf(admin);
check("the popup starts at 차례로 넣기 and offers the hand-opened slot first",
  offered[0] === "차례로 넣기" && offered[1].startsWith(handDay) && offered[1].endsWith("직접 연 슬롯") &&
  (await admin.locator('[name="deferTarget"]').inputValue()) === "in-turn", offered);
check("and names its current and the minutes it has left", offered[1].includes("· 5 nA · 120 분 남음 ·"));
const rows = async () => (await admin.locator(".layer-pick-row").allInnerTexts()).slice(1).map(plain);
const inTurnRows = await rows();
await shot(admin, "21-defer-in-turn");
await admin.locator('[name="deferPickAll"]').check();
await admin.locator('[name="deferTarget"]').selectOption(String(opened));
const pickedRows = await rows();
await shot(admin, "22-defer-picked");
const before = sql("SELECT id, reserved_minutes FROM bookings WHERE slot_id = " + source);
await button(admin, `${subject} · 옮기기`).click();
await admin.getByText("뒤 슬롯으로 옮겼습니다.").waitFor();
await admin.waitForLoadState("networkidle");
const moved = sql(`SELECT id, reserved_minutes FROM bookings WHERE slot_id = ${opened}`);
const minutes = moved.split("\n").map((row) => Number(row.split("|")[1]));
check("both moved, at the new slot's longer minutes",
  minutes.length === 2 && minutes.every((one, at) => one > Number(before.split("\n")[at].split("|")[1])), { before, moved });
check("the popup had shown each one's stored minutes, and no change while filling in turn",
  minutes.every((one, at) => pickedRows[at].includes(`7 분 → ${one} 분`)) && inTurnRows.every((row) => !row.includes("→")),
  { inTurnRows, pickedRows });
await shot(admin, "23-moved");

// The same figure on one commitment's own page, out of the slot it is in now.
later.setUTCDate(later.getUTCDate() + 1);
const slower = await openByHand(later.toISOString().slice(0, 10), 2);
await go(admin, `/slots/holdings/${moved.split("|")[0]}`);
await admin.getByRole("button", { name: /다음 런으로 미루기$/ }).click();
await admin.locator('[name="deferTarget"]').selectOption(String(slower));
const line = plain(await admin.locator(".escape-scope .meta").innerText());
check("a commitment's page shows what it will take in the picked slot",
  new RegExp(`^예상 노광 시간 ${minutes[0]} 분 → \\d+ 분$`).test(line), line);
await shot(admin, "24-holding-picked", admin.locator(".escape-scope .meta"));
const pageOf = async (page) => (await page.request.get(`${BASE}/slots/${opened}`)).text();
const offeredToAdmin = (await pageOf(admin)).includes("minutesLeft");

// Out of a hand-opened oxide day, where the furnace is not certain.
const oxide = sql("SELECT id FROM bookings WHERE reserved_minutes IS NULL");
await go(admin, `/slots/holdings/${oxide}`);
await admin.getByRole("button", { name: /다음 런으로 미루기$/ }).click();
const furnaces = await optionsOf(admin);
const move = admin.getByRole("button", { name: /옮기기$/ });
check("the oxide question asks which slot, names the runs, and holds 옮기기",
  furnaces[0] === "슬롯을 고르세요" && furnaces.some((one) => one.startsWith("LP")) && furnaces.some((one) => one.startsWith("PE")) &&
  (await move.getAttribute("aria-disabled")) === "true", furnaces);
await shot(admin, "25-oxide-choose");
const lp = sql("SELECT id FROM slots WHERE placed_by_timetable = 'cvd_oxide_lp' AND on_date > (SELECT s.on_date FROM slots s JOIN bookings b ON b.slot_id = s.id WHERE b.id = " + oxide + ") ORDER BY on_date LIMIT 1");
await admin.locator('[name="deferTarget"]').selectOption(lp);
check("and lets it go once one is picked", (await move.getAttribute("aria-disabled")) === null);

// What the designer reads.
const chip = sql("SELECT chip_id FROM commissions WHERE id = (SELECT commission_id FROM bookings ORDER BY id LIMIT 1)");
const step = sql(`SELECT id FROM flow_steps WHERE chip_id = ${chip} AND step_type = 'ebeam_litho'`);
const designer = await as("designer_u10", "DesignPass_123");
await go(designer, `/chips/${chip}?step=${step}`);
check("the slot's page carries the offer to the operator and not to the designer",
  offeredToAdmin && !(await pageOf(designer)).includes("minutesLeft"));
const card = designer.locator(".book-card");
await card.scrollIntoViewIfNeeded();
const told = plain(await card.innerText());
check("the designer reads both days, the new minutes and why they may differ",
  told.includes(handDay) && told.includes(sourceDay) && told.includes(`${minutes[0]} 분`) &&
  told.includes("뒤 슬롯으로 옮겼습니다") && told.includes("그 슬롯에 맞춰 다시 계산"), told);
await designer.setViewportSize({ width: 400, height: 900 });
await button(designer, "선택한 스텝 열기").click();
await shot(designer, "26-designer", card.locator(".notice").first());

// What each slot has left, as the booking gate quotes it to the next designer.
const spare = Number(sql("SELECT m.id FROM commissions m JOIN chips c ON c.id = m.chip_id WHERE c.name = '칩 8 정렬'"));
const left = async (slotId) =>
  (await post(designer, "/api/beta/bookings", { type: "preflight", subject: { kind: "commission", commissionId: spare }, slotId }))
    .preflight.hold.remainingMinutes;
const remaining = [await left(Number(source)), await left(opened)];
check("the old slot has its whole length back and the new one is short by what moved",
  remaining[0] === 30 && remaining[1] === 120 - minutes[0] - minutes[1], remaining);

check("no console problem", problems.length === 0, problems);
await browser.close();
process.exit(failed.length === 0 ? 0 : 1);
