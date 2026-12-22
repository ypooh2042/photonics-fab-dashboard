// How much of a scrolling pane sits under its last piece of ink.
//
// `drive frame` measures ink across the viewport and says nothing down it, so
// the one complaint it cannot answer is `페이지 아래쪽에 쓸데없는 여백이 너무
// 많아`. The figure that complaint is about is vertical and it has two parts
// that have to be separated, because only one of them is anybody's decision:
//
//   padTailPx   the gap from the last ink to the bottom of the scrolled
//               content, which is the pane's own bottom padding.
//   paneTailPx  the gap from the last ink to the bottom of the pane's box,
//               which on a short step is mostly the viewport-height shell
//               having more room than the step needs.
//
// Reported per pane state, because a flow editor's pane holds whichever step
// the reader opened and a chip prep has six boxes where an etch has eight. The
// press argument takes a comma-separated run of accessible names, which is how
// a step other than the one a fresh load selects gets measured: `drive frame`
// takes no such argument, which is `docs/beta-design-debt.md` row D119.
//
// Usage, after `control-fab start --build` with a signed-in jar:
//
//   FAB_VERIFY_PORT=8107 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/pane-tail.mjs \
//       /chips/1 .flow-detail <jar> 1440 "5 식각 · 170 · 300 · 50 · 500 · 5"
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
  route = "/chips/1",
  scope = ".flow-detail",
  jarPath = path.join(DIR, "jar.txt"),
  width = "1440",
  press = "",
  height = "900",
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
const ctx = await browser.newContext({ viewport: { width: Number(width), height: Number(height) } });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });

for (const name of press.split(",").filter((label) => label.trim() !== "")) {
  await page.getByRole("button", { name: name.trim(), exact: true }).first().click();
  await page.waitForTimeout(250);
}

const measured = await page.evaluate((selector) => {
  const pane = document.querySelector(selector);
  if (pane === null) return null;

  // Over a Range across the text and over each control's own box, which is the
  // same reason `drive frame` does it that way: the container's box ends where
  // its padding does and says nothing about where the reading stops.
  let inkBottom = -Infinity;
  const walker = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeValue.trim() === "") continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) {
      if (box.width > 0 || box.height > 0) inkBottom = Math.max(inkBottom, box.bottom);
    }
  }
  for (const control of pane.querySelectorAll("input, select, textarea, button, a, img, svg, canvas")) {
    const box = control.getBoundingClientRect();
    if (box.width > 0 || box.height > 0) inkBottom = Math.max(inkBottom, box.bottom);
  }
  if (inkBottom === -Infinity) return null;

  const paneBox = pane.getBoundingClientRect();
  // The pane's own padded content block, not the pane: when the step is
  // shorter than the shell, the pane's box runs on past where the content
  // stops and one figure over both cannot say which half is a declaration.
  const inner = [...pane.children].pop() ?? pane;
  const innerBox = inner.getBoundingClientRect();
  return {
    paneHeightPx: Math.round(paneBox.height),
    scrollHeightPx: pane.scrollHeight,
    scrolls: pane.scrollHeight > pane.clientHeight,
    inkBottomPx: Math.round(inkBottom - paneBox.top),
    padTailPx: Math.round(innerBox.bottom - inkBottom),
    paneTailPx: Math.round(paneBox.bottom - inkBottom),
    paddingBottom: getComputedStyle(inner).paddingBottom,
    documentOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}, scope);

await browser.close();

if (measured === null) {
  console.error(`nothing inked inside ${scope} on ${route}`);
  process.exit(3);
}

console.log(JSON.stringify({ route, scope, width: Number(width), height: Number(height), press, ...measured, problems }, null, 1));
process.exit(problems.length > 0 ? 1 : 0);
