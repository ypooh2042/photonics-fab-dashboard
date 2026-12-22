// The gap between a record's name and that record's own first fact.
//
// `drive rows` reports two gaps, name-to-control and facts-to-control, and
// features/design-review.md explains why both: they differ by exactly what the
// record says, so 1218px from the name and 12px from the facts means the white
// is the record's own information. Neither of them is the distance between a
// record and its information, which is what D34 measured by hand off a PNG
// (`SiN300 E5` right edge at CSS x=107, next ink at x=969.5, 862px of nothing)
// and what no verb here could take again.
//
// This is that figure. It is a fixture and not a `drive` verb because it answers
// one row's question; fold it into `drive rows` as a third gap if a second wave
// needs it.
//
// Usage, with the instance already up and seeded:
//   FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> node \
//     fixtures/record-name-gap.mjs <url> <record selector> <jar> [theme] [width]
//
// Measured over a Range across each element's contents rather than over the
// element, for the reason drive.mjs gives: a record's name is a block filling
// its grid column, so its own box ends where the column does and the gap reads
// as 12px on a row whose last glyph is 300px from the next thing.

import { readFileSync } from "node:fs";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
// A named import fails: the package is CommonJS, which drive.mjs records too.
const { chromium } = pkg.default ?? pkg;

const [url, recordSelector, jarPath, theme = "light", width = "1440"] = process.argv.slice(2);
if (!url || !recordSelector || !jarPath) {
  console.error("usage: record-name-gap.mjs <url> <record selector> <jar> [theme] [width]");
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

const browser = await chromium.launch();
const context = await browser.newContext({
  colorScheme: theme,
  viewport: { width: Number(width), height: 900 },
});
await context.addCookies(cookiesFrom(jarPath));
const page = await context.newPage();
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForTimeout(400);

const records = await page.evaluate((selector) => {
  const inkEdges = (node) => {
    if (!node) return null;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
    if (rects.length === 0) return null;
    return {
      left: Math.min(...rects.map((rect) => rect.left)),
      right: Math.max(...rects.map((rect) => rect.right)),
    };
  };
  return [...document.querySelectorAll(selector)]
    .filter((node) => node.offsetParent !== null)
    .map((node) => {
      // `.record-name` where the record names it, and otherwise the first child
      // that is neither a run of buttons nor empty, which is how drive.mjs finds
      // the same element on a page that predates the class.
      const name =
        node.querySelector(":scope > .record-name") ??
        [...node.children].find(
          (child) =>
            !child.classList.contains("record-actions") &&
            !child.classList.contains("record-controls") &&
            child.textContent.trim() !== "",
        );
      const nameInk = inkEdges(name);
      const factsInk = inkEdges(node.querySelector(":scope > .record-facts"));
      return {
        label: (name?.textContent ?? "").trim().slice(0, 22),
        nameToFactsPx: nameInk && factsInk ? Math.round(factsInk.left - nameInk.right) : null,
      };
    });
}, recordSelector);

const gaps = records.map((record) => record.nameToFactsPx).filter((gap) => gap !== null);
const sorted = [...gaps].sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      url,
      theme,
      width: Number(width),
      selector: recordSelector,
      records,
      nameToFactsPx:
        gaps.length === 0
          ? null
          : {
              min: sorted[0],
              median: sorted[Math.floor(sorted.length / 2)],
              max: sorted[sorted.length - 1],
              measured: gaps.length,
            },
    },
    null,
    1,
  ),
);
await browser.close();
