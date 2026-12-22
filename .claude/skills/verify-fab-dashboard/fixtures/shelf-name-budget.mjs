// What a shelf card's heading has left before it truncates, and what one more
// glyph cell costs it.
//
// `drive rows` cannot answer this and says so by returning null: it reports the
// gap from a name's last glyph to its record's control run, measured only when
// the two share a line in a list's tracks. A shelf card's head is one flex run
// with `flex: 1 1 0` and an ellipsis on the heading, so there is no gap at all
// and the figure that matters is the opposite one, which is how much room the
// heading was given and whether its text fits in it.
//
// IT MEASURES THE COST RATHER THAN THE STATE, because the state alone settles
// nothing. A heading 252px wide is neither good nor bad; what a reviewer needs
// to know is what the cell that was just added took away from it. So this runs
// the same page twice, once as it is and once with one named control hidden, and
// reports the difference. Hiding is `display: none` through an injected
// stylesheet, which takes the cell out of the flex run exactly as not rendering
// it would, and the page under test is not edited.
//
// Usage, with the instance already up and seeded:
//   FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> node \
//     fixtures/shelf-name-budget.mjs <url> <jar> [theme] [widths] [hidden selector]
//
// `widths` is comma-separated and swept inside one page, because a flex run's
// squeeze is a function of the width and one reading says nothing about the
// width nobody measured. `fact-break.mjs` sweeps for the same reason.

import { readFileSync } from "node:fs";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
// A named import fails: the package is CommonJS, which drive.mjs records too.
const { chromium } = pkg.default ?? pkg;

const [
  url,
  jarPath,
  theme = "light",
  widthList = "1440,400",
  hidden = ".layout-shelf .record-actions > button.icon-btn:nth-of-type(3)",
] = process.argv.slice(2);
if (!url || !jarPath) {
  console.error(
    "usage: shelf-name-budget.mjs <url> <jar> [theme] [widths] [hidden selector]",
  );
  process.exit(2);
}

// curl marks an httpOnly cookie with a `#HttpOnly_` domain prefix, so a parser
// that drops every `#` line drops the whole session and measures a login page.
function cookiesFrom(path) {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "" && !line.startsWith("# ") && line.includes("\t"))
    .map((line) => line.replace(/^#HttpOnly_/, "").split("\t"))
    .filter((parts) => parts.length >= 7)
    .map(([domain, , cookiePath, secure, expires, name, value]) => ({
      name,
      value,
      domain,
      path: cookiePath,
      expires: Number(expires) || -1,
      httpOnly: false,
      secure: secure === "TRUE",
      sameSite: "Lax",
    }));
}

const widths = widthList.split(",").map((width) => Number(width.trim()));

const browser = await chromium.launch();
const context = await browser.newContext({
  colorScheme: theme,
  viewport: { width: widths[0], height: 900 },
});
await context.addCookies(cookiesFrom(jarPath));
const page = await context.newPage();
await page.goto(url, { waitUntil: "networkidle" });

function readings() {
  return page.evaluate(() =>
    [...document.querySelectorAll(".layout-shelf > .record")]
      .filter((record) => record.offsetParent !== null)
      .map((record) => {
        const head = record.querySelector(":scope > .record-actions");
        const name = head?.querySelector(":scope > .record-name") ?? null;
        const cells = [...(head?.children ?? [])].filter(
          (child) => child.classList.contains("icon-btn") && getComputedStyle(child).display !== "none",
        );
        return {
          label: (name?.textContent ?? "").trim(),
          cardPx: Math.round(record.getBoundingClientRect().width),
          // What the heading was given, against what its text wants. The second
          // exceeding the first is the ellipsis being drawn, which is the shelf's
          // stated answer to 제목이 길면 도중에 ... 으로 생략하는게 좋을듯 and not
          // a defect.
          namePx: name === null ? null : Math.round(name.clientWidth),
          nameWantsPx: name === null ? null : Math.round(name.scrollWidth),
          cells: cells.length,
        };
      }),
  );
}

const report = [];
for (const width of widths) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(250);
  const withAll = await readings();

  const style = await page.addStyleTag({ content: `${hidden} { display: none !important; }` });
  await page.waitForTimeout(250);
  const without = await readings();
  // Through the handle rather than by query, because the tag carries no id.
  await page.evaluate((node) => node.remove(), style);
  await page.waitForTimeout(250);

  report.push({
    width,
    records: withAll.map((record, index) => ({
      ...record,
      // Positive means the hidden cell was costing the heading this much room.
      costOfHiddenCellPx: without[index] ? Math.round(without[index].namePx - record.namePx) : null,
      cellsWithoutIt: without[index]?.cells ?? null,
      truncating: record.nameWantsPx !== null && record.nameWantsPx > record.namePx,
    })),
  });
}

console.log(JSON.stringify({ url, theme, hidden, widths, report }, null, 1));
await browser.close();
