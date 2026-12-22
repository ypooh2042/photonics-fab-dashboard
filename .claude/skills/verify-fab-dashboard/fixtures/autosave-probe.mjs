// Whether the flow editor's autosave loses a keystroke, and how many writes a
// typed number costs.
//
// Nothing else here can answer either. `drive colors` and `drive form` fill a
// box with `page.fill`, which sets the value in one event, so the debounce they
// exercise is not the one a person types through. These scenes type key by key
// with a real delay, count the POSTs from inside the page, and then read the
// row back, which is the only proof that what the designer typed is what the
// database holds.
//
// Four scenes, each one of the ways an edit can be lost:
//
//   digits   `240` typed one key at a time. One write, not three.
//   switch   a keystroke still in the debounce when the reader opens another
//            rail row. The row is left and the write still lands.
//   away     a keystroke still in the debounce when the document goes. The
//            beacon carries it.
//   race     two runs of typing with no pause between them, which is the case
//            where an older write could land after a newer one.
//   held     an edit the server would refuse. Nothing is sent, the pane says so,
//            it survives a trip to the row named by the sixth argument and back,
//            and the write goes the moment the value is storable with nothing
//            pressed.
//   heldaway the same edit, abandoned by leaving the document. The beacon must
//            not carry it either, which is the half a page-level probe is the
//            only thing that can see.
//
// Both of those drive a coat's spin stages, because a stage is the one control
// on this surface whose add button alone leaves the boxes unstorable: it makes
// an entry with neither rpm nor seconds and the entry's schema requires both.
// They expect the row argument to name a 레지스트 도포 row, which
// fixtures/autosave-scene.sh lays down as step 1 of chip 1.
//
// Usage, after `control-fab start --build` and a scene with a flow on chip 1:
//
//   FAB_VERIFY_PORT=8107 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/autosave-probe.mjs \
//       digits /chips/1 "5 식각 · <k> 칸 미입력 · 값 없음"
//
// `<k>` is the debt badge unit 173 put into the row's name. It counts this
// scene's own empty boxes, so read the name off `drive buttons` rather than
// substituting a number. The `held` scene below matches on the row's head for
// the same reason it already did.
//
// It prints what it typed, what the page said, and how many writes went out,
// and exits 1 on a console problem. What the row holds is read separately with
// `control-fab sql`, deliberately: a probe that checked its own write against
// its own memory would pass on a page that never sent anything.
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
  scene = "digits",
  route = "/chips/1",
  row = "",
  otherRow = "",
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

// Counted at the network rather than inside the page, so a beacon counts too:
// sendBeacon does not go through window.fetch and a probe that patched fetch
// would report the one case it exists to prove as zero writes.
const writes = [];
page.on("request", (request) => {
  if (request.method() !== "POST" || !request.url().endsWith("/api/beta/flows")) return;
  const body = request.postData();
  const parsed = body === null ? {} : JSON.parse(body);
  if (parsed.type === "set_step") writes.push({ stepId: parsed.stepId, note: parsed.note, params: parsed.plannedParams });
});

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (row !== "") {
  await page.getByRole("button", { name: row, exact: true }).click();
  await page.waitForTimeout(200);
}

/** Key by key with a human gap, which is the only way to exercise a debounce. */
async function typeInto(name, text, perKeyMs = 90) {
  const box = page.locator(`[name="${name}"]`);
  await box.click();
  await box.fill("");
  await box.pressSequentially(text, { delay: perKeyMs });
}

function says() {
  return page.locator(".flow-detail-inner .record-actions .step-sum").innerText();
}

const report = { scene, route, row };

if (scene === "digits") {
  await typeInto("durationS", "240");
  report.saidWhileTyping = await says();
  await page.waitForTimeout(2000);
  report.saidAfter = await says();
  report.railSays = await page.locator('.step-row [aria-current="true"]').innerText();
} else if (scene === "switch") {
  // Typed and then abandoned inside the debounce window, which is the case a
  // save button could not lose because there was nothing queued to lose.
  await typeInto("stepNote", "스위치 중 입력", 60);
  report.leftAfterMs = 0;
  await page.getByRole("button", { name: otherRow, exact: true }).click();
  await page.waitForTimeout(2000);
  report.openedRow = await page.locator('.step-row [aria-current="true"]').innerText();
} else if (scene === "away") {
  await typeInto("stepNote", "탭 닫는 중 입력", 60);
  // Straight out of the document with the timer still counting. The beacon is
  // the only thing that can carry this.
  await page.goto(`${BASE}/chips`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
} else if (scene === "race") {
  // Two runs with no pause between them, so the second starts while the first
  // is still out. An editor that let both go at once could land them in either
  // order and leave the first one's value on the row.
  await typeInto("durationS", "111", 60);
  await page.waitForTimeout(900);
  await typeInto("durationS", "222", 40);
  await page.waitForTimeout(2500);
  report.saidAfter = await says();
} else if (scene === "held" || scene === "heldaway") {
  // The add button is the whole of the first stop. It writes an entry with
  // neither number in it, which is an edit the designer has made and the server
  // would refuse, and before the fix the timer posted it 800 ms later for a 400
  // with nobody having typed a character.
  const stops = [];
  const stop = async (at) => {
    await page.waitForTimeout(2000);
    stops.push({
      at,
      writes: writes.length,
      says: await says(),
      notices: await page.locator(".flow-detail-inner .notice-error").allInnerTexts(),
      rail: await page.locator('.step-row [aria-current="true"]').innerText(),
    });
  };
  await page.getByRole("button", { name: "스핀 단계, 한 번 도포 · 이 도포에 단계 추가", exact: true }).click();
  await stop("stage added, neither number in it");
  await typeInto("stageRpm1", "2000");
  await stop("rpm typed, seconds still empty");
  if (scene === "held") {
    // Away to another row and back. A held edit has nowhere to go, so the only
    // thing that can keep it is the editor's own `edits` map, and the question
    // this answers is whether leaving the row throws it away.
    await page.getByRole("button", { name: otherRow, exact: true }).click();
    await page.waitForTimeout(600);
    // Back by the row's head and not by its whole name. An edit the row does
    // not hold puts ` · 저장 안 됨` into that name, so the name this was clicked
    // away from no longer matches anything once the edit is held. The head is
    // the position and the step type, which do not move.
    await page.getByRole("button", { name: new RegExp(`^${row.split(" · ")[0]} `) }).click();
    await page.waitForTimeout(600);
    report.boxHoldsAfterSwitch = await page.locator('[name="stageRpm1"]').inputValue();
    await stop("back on the row");
  }
  if (scene === "heldaway") {
    // Straight out of the document with the boxes unstorable. The beacon is the
    // only thing that could carry this, and it must not.
    await page.goto(`${BASE}/chips`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
  } else {
    // Nothing is pressed here. The edit becoming storable is the whole trigger.
    await typeInto("stageSeconds1", "30");
    await stop("seconds typed, nothing pressed");
  }
  report.stops = stops;
} else if (scene === "trailing") {
  // A pause in the middle of a sentence, which is where autosave fires and a
  // save button never did. The server trims the note, so a page that wrote the
  // stored form back into the box would take the space out from under the next
  // word and the designer would type `공정앞` where they typed `공정 앞`.
  await typeInto("stepNote", "공정 ", 60);
  await page.waitForTimeout(2000);
  report.boxHolds = await page.locator('[name="stepNote"]').inputValue();
  report.saidAfterPause = await says();
  report.railSays = await page.locator('.step-row [aria-current="true"]').innerText();
  await typeInto("stepNote", "공정 앞", 60);
  await page.waitForTimeout(2000);
  report.boxHoldsAfter = await page.locator('[name="stepNote"]').inputValue();
  report.saidAfter = await says();
} else if (scene === "refused") {
  // IT NO LONGER REFUSES, AND THE SCENE IS KEPT FOR THAT. The pane was editable
  // when it was drawn, the booking lands from somewhere this page is not
  // watching, and the write used to meet assertStepUnbooked; setStep dropped
  // that guard when the owner asked for a booked step's boxes back, so what
  // this now proves is that the write lands and the pane says 저장됨 with no
  // notice. Booked through the real route from inside the page rather than by
  // this driver, so no refresh runs and the pane stays as the designer is
  // looking at it, which is exactly the state a second tab would leave it in.
  // fixtures/booked-edit-probe.mjs is what reads the warning that replaced the
  // refusal.
  // `<stepId>,<slotId>` in this scene, because the ids are the subject of the
  // booking and no accessible name carries either.
  const [stepId, slotId] = otherRow.split(",").map(Number);
  const booked = await page.evaluate(async ([step, slot]) => {
    const response = await fetch("/api/beta/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "book", subject: { kind: "step", stepId: step }, slotId: slot }),
    });
    return { status: response.status, body: await response.text() };
  }, [stepId, slotId]);
  report.booked = booked;
  await typeInto("stepNote", "예약 뒤 입력", 60);
  await page.waitForTimeout(2500);
  report.saidAfter = await says();
  report.notice = await page
    .locator(".flow-detail-inner .notice-error")
    .allInnerTexts()
    .catch(() => []);
  report.railSays = await page.locator('.step-row [aria-current="true"]').innerText();
} else {
  console.error(`unknown scene ${scene}`);
  await browser.close();
  process.exit(3);
}

await browser.close();
console.log(JSON.stringify({ ...report, writes, writeCount: writes.length, problems }, null, 1));
process.exit(problems.length > 0 ? 1 : 0);
