// THE CARD SHELF'S CONTROLS ACROSS A VIEW FLIP, WHICH NO `drive` VERB CAN SEE.
//
// `drive buttons` reads text content and a layout card's controls are icon
// buttons with none, so a card that has lost every one of them prints the same
// empty list as a card that never had any. This counts the controls inside each
// card by accessible name, at three moments: the first cards render, after the
// toggle has been pressed to list, and after it has been pressed back.
//
// Exits 1 when the cards view comes back with fewer controls than it opened
// with, which is the owner's report.
//
//   node shelf-view-flip.mjs [jar] [width] [shot]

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

const [, , jarPath = path.join(DIR, "jar.txt"), width = "1440", shotName = ""] = process.argv;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(width), height: 900 } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));

const read = () =>
  page.evaluate(() => {
    const shelf = document.querySelector(".layout-shelf");
    const rows = document.querySelectorAll(".layout-rows > *");
    const nameOf = (el) =>
      el.getAttribute("aria-label") ?? el.textContent.trim() ?? "";
    return {
      view: shelf ? "cards" : rows.length > 0 ? "list" : "neither",
      cards: shelf
        ? [...shelf.children].map((card) => ({
            name: (card.querySelector(".record-name, h2, h3") ?? card).textContent.trim().slice(0, 24),
            controls: [...card.querySelectorAll("button, a")].map(nameOf),
          }))
        : [],
      rows: [...rows].map((row) => [...row.querySelectorAll("button, a")].length),
      // The pager exists only while its own direction still travels, so its
      // presence is the readout, and the live region beside the heading says
      // where the strip is standing.
      arrows: [...document.querySelectorAll(".shelf-arrow")].map((b) => b.dataset.step),
      place: document.querySelector(".shelf-head-end [aria-live]")?.textContent.trim() ?? null,
    };
  });

const total = (s) => s.cards.reduce((n, c) => n + c.controls.length, 0);

await page.goto(`${BASE}/layouts`, { waitUntil: "networkidle" });
// The cut-card rule settles one frame after hydration, so the opening count is
// read after the observer has had a turn rather than off the server's HTML.
await page.waitForTimeout(600);
const opened = await read();

const toggle = page.locator(".shelf-head-end button.icon-btn");
await toggle.click();
await page.waitForTimeout(400);
const listed = await read();

await toggle.click();
await page.waitForTimeout(600);
const returned = await read();

// The arrows live in the same remounted subtree as the cards, and their
// ResizeObserver had the same dead dependency, so a press after the round trip
// is what proves the second half of the fix.
const forward = page.locator('.shelf-arrow[data-step="forward"]');
const travelled = (await forward.count()) > 0;
if (travelled) {
  await forward.click();
  await page.waitForTimeout(700);
}
const afterTravel = await read();

if (shotName) {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  await page.screenshot({ path: path.join(EVIDENCE, `${shotName}.png`), fullPage: true });
}

const report = {
  opened: { view: opened.view, cards: opened.cards.length, controls: total(opened) },
  listed: { view: listed.view, rows: listed.rows.length, controlsPerRow: listed.rows },
  returned: { view: returned.view, cards: returned.cards.length, controls: total(returned) },
  perCard: {
    opened: opened.cards.map((c) => c.controls.length),
    returned: returned.cards.map((c) => c.controls.length),
  },
  namesOnFirstCard: { opened: opened.cards[0]?.controls ?? [], returned: returned.cards[0]?.controls ?? [] },
  arrows: { opened: opened.arrows, returned: returned.arrows, afterTravel: afterTravel.arrows },
  place: { opened: opened.place, returned: returned.place, afterTravel: afterTravel.place },
  travelPressed: travelled,
  problems,
};
console.log(JSON.stringify(report, null, 2));

await browser.close();
const lostControls = total(returned) < total(opened);
// A strip that still overflows after the flip must still offer the direction it
// can travel; an unmoved readout after a press means the observer is dead.
const deadPager =
  opened.arrows.length > 0 && (returned.arrows.length === 0 || returned.place === afterTravel.place);
process.exit(lostControls || deadPager ? 1 : 0);
