// The layout shelf's long press, which no `drive` verb can make: `drive drag`
// presses and moves at once, and a card only lifts after a press has stayed put.
//
//   move <card> <before card>   hold <card> on its facts line, carry it to the
//                               strip's far edge until the strip stops advancing,
//                               then drop it in front of <before card>
//   clicks <card>               a plain click on the card and a press of its pen,
//                               neither of which may lift it
//
// Usage, after `control-fab start --build` with a designer signed into the jar:
//
//   FAB_VERIFY_PORT=8136 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u269-shelf-reorder-probe.mjs <jar> <light|dark> <out prefix> move "order-9-merged" "order-2"
//
// Card names are the headings as the shelf shows them. Screenshots land at
// <out prefix>-before.png, -hold.png, -carry.png and -after.png. Exits 1 when a
// named expectation fails or a console error or warning fired.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, theme = "light", prefix, mode, card, before] = process.argv;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme });
await ctx.addCookies([...cookies.filter((c) => c.name !== "layoutView"), { name: "layoutView", value: "cards", domain: "127.0.0.1", path: "/" }]);
const page = await ctx.newPage();
const problems = [];
const failures = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
await page.goto(`${BASE}/layouts`, { waitUntil: "networkidle" });

const expect = (ok, sentence) => {
  if (!ok) failures.push(sentence);
};

function shelf() {
  return page.evaluate(() => {
    const track = document.querySelector(".layout-shelf");
    const box = track.getBoundingClientRect();
    return {
      scrollLeft: track.scrollLeft,
      track: { left: box.left, right: box.right },
      cards: [...track.querySelectorAll(":scope > article.record")].map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          name: node.querySelector("h2")?.textContent ?? "",
          left: rect.left,
          right: rect.right,
          inView: rect.left >= box.left - 1 && rect.right <= box.right + 1,
          dragging: node.getAttribute("data-dragging"),
          drop: node.getAttribute("data-drop"),
        };
      }),
    };
  });
}

const cardNamed = (state, name) => state.cards.find((c) => c.name === name);
const report = { mode, theme };

if (mode === "move") {
  const start = await shelf();
  report.orderBefore = start.cards.map((c) => c.name);
  report.targetInViewAtStart = cardNamed(start, before)?.inView ?? null;
  expect(report.targetInViewAtStart === false, `${before} starts out of view`);
  await page.screenshot({ path: `${prefix}-before.png` });

  const facts = page.locator(".layout-shelf > article.record", { has: page.locator("h2", { hasText: new RegExp(`^${card}$`) }) }).locator("p.record-facts");
  const grip = await facts.boundingBox();
  const y = grip.y + grip.height / 2;
  await page.mouse.move(grip.x + 20, y);
  await page.mouse.down();
  await page.waitForTimeout(150);
  report.liftedEarly = cardNamed(await shelf(), card)?.dragging === "true";
  expect(!report.liftedEarly, "nothing lifts before the hold");
  await page.waitForTimeout(500);
  report.liftedAfterHold = cardNamed(await shelf(), card)?.dragging === "true";
  expect(report.liftedAfterHold, "the card lifts after the hold");
  await page.screenshot({ path: `${prefix}-hold.png` });

  await page.mouse.move(start.track.right - 24, y, { steps: 12 });
  let last = -1;
  let still = 0;
  for (let i = 0; i < 40 && still < 3; i += 1) {
    await page.waitForTimeout(400);
    const now = (await shelf()).scrollLeft;
    still = now === last ? still + 1 : 0;
    last = now;
  }
  const carried = await shelf();
  report.scrollLeftAtEdge = carried.scrollLeft;
  expect(carried.scrollLeft > start.scrollLeft, "the strip advanced while the card was held at its edge");
  report.cardStillHeld = cardNamed(carried, card)?.dragging === "true";
  expect(report.cardStillHeld, "the card is still held after the strip moved");

  const target = cardNamed(carried, before);
  expect(target?.inView === true, `${before} is in view once the strip has advanced`);
  await page.mouse.move(target.left - 6, y, { steps: 12 });
  await page.waitForTimeout(300);
  const aimed = await shelf();
  report.dropLine = aimed.cards.filter((c) => c.drop !== null).map((c) => `${c.drop} ${c.name}`);
  await page.screenshot({ path: `${prefix}-carry.png` });
  await page.mouse.up();
  await page.waitForTimeout(2500);

  const after = await shelf();
  report.orderAfter = after.cards.map((c) => c.name);
  const expected = report.orderBefore.filter((n) => n !== card);
  expected.splice(expected.indexOf(before), 0, card);
  expect(JSON.stringify(report.orderAfter) === JSON.stringify(expected), `the order is ${expected.join(", ")}`);
  report.selection = await page.evaluate(() => String(window.getSelection()));
  expect(report.selection === "", "the drag selected no text");
  await page.screenshot({ path: `${prefix}-after.png` });
  await page.reload({ waitUntil: "networkidle" });
  report.orderAfterReload = (await shelf()).cards.map((c) => c.name);
  expect(JSON.stringify(report.orderAfterReload) === JSON.stringify(expected), "the order survives a reload");
} else if (mode === "clicks") {
  const start = await shelf();
  const record = page.locator(".layout-shelf > article.record", { has: page.locator("h2", { hasText: new RegExp(`^${card}$`) }) });
  await record.locator("p.record-facts").click();
  await page.waitForTimeout(800);
  report.liftedByClick = (await shelf()).cards.some((c) => c.dragging === "true");
  expect(!report.liftedByClick, "a plain click lifts nothing");
  await page.getByRole("button", { name: `${card} · 이름 바꾸기`, exact: true }).click();
  await page.waitForTimeout(800);
  report.renameBoxOpen = (await record.locator("input").count()) > 0;
  expect(report.renameBoxOpen, "the pen still opens the rename box");
  // A press held on one of the card's own controls past the hold time is still
  // that control's.
  await record.getByRole("button", { name: /취소/ }).first().hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  report.liftedByHeldControl = (await shelf()).cards.some((c) => c.dragging === "true");
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect(!report.liftedByHeldControl, "a press held on a card's own control lifts nothing");
  report.renameBoxClosedByCancel = (await record.locator("input").count()) === 0;
  expect(report.renameBoxClosedByCancel, "the held 취소 still cancels");
  report.orderUnchanged = JSON.stringify((await shelf()).cards.map((c) => c.name)) === JSON.stringify(start.cards.map((c) => c.name));
  expect(report.orderUnchanged, "the clicks moved nothing");
  await page.screenshot({ path: `${prefix}-clicks.png` });
}

console.log(JSON.stringify({ ...report, failures, problems }, null, 1));
await browser.close();
process.exit(failures.length === 0 && problems.length === 0 ? 0 : 1);
