// What width the one bar needs, and whether it overflows at a given one.
//
// The bar's content is not one row. A designer sees four destinations and the
// site admin sees seven, and a Korean label is about two thirds of its English
// one, so the width at which the destinations have to move into the tray is a
// property of the words rather than of the layout. design-system.css carries
// the two numbers that follow from that and says to re-measure them when a NAV
// entry is added or an English label grows. This is what re-measures them.
//
// NEED is taken at 1900px, where nothing is under pressure, as the sum of the
// bar's own padding, every zone at its natural width, and the gaps between
// them. It is what the viewport must be for the row to render untouched.
//
// SWEEP is the other half, because a need is arithmetic and an overflow is a
// fact. At each width it reports whether the document or the bar scrolls
// sideways and whether the last zone has run past the gutter, which is the one
// defect a screenshot of a bar that happens to end cannot show.
//
// Usage, after `control-fab start --build` and with the account you care about
// logged into the jar:
//
//   FAB_VERIFY_PORT=8087 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/nav-widths.mjs \
//     /chips /tmp/fab-verify-8087/jar.txt
//
// A third argument replaces the sweep's widths, comma separated. Run it once
// per row that matters: signed in as the admin and as a designer, in each
// language, and signed out, which is five. A `lang=en` line appended to a copy
// of the jar is how the English row is driven.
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

const [, , where = "/chips", jarPath = path.join(DIR, "jar.txt"), widthList] = process.argv;
const WIDTHS = (widthList ?? "1920,1440,1280,1279,1100,900,899,768,600,480,479,400,320")
  .split(",")
  .map((n) => Number(n.trim()));

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  // curl marks an httpOnly cookie by prefixing its domain field, and both
  // session cookies here are httpOnly.
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();

async function at(width, read) {
  const ctx = await browser.newContext({ viewport: { width, height: 700 } });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();
  const problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.goto(BASE + where, { waitUntil: "networkidle" });
  const out = await page.evaluate(read);
  await ctx.close();
  return { ...out, problems };
}

const need = await at(1900, () => {
  const bar = document.querySelector(".global-nav");
  if (!bar) return { found: false };
  const style = getComputedStyle(bar);
  const gap = parseFloat(style.columnGap) || 0;
  const pad = parseFloat(style.paddingLeft) || 0;
  const zones = [...bar.children]
    .filter((el) => getComputedStyle(el).display !== "none")
    .map((el) => ({ cls: el.className, width: +el.getBoundingClientRect().width.toFixed(1) }));
  const links = [...bar.querySelectorAll(".global-nav-links > a")].map((a) => a.textContent);
  return {
    found: true,
    zones,
    links,
    need: (() => {
      // The row at its own max-content width, which counts each zone's real
      // margins and gives an auto margin nothing to fill. The sum below is kept
      // beside it because it is how the figures in design-system.css were taken
      // before the version badge pulled itself into the gap with a negative
      // margin, which a sum of boxes cannot see.
      bar.style.width = "max-content";
      return Math.round(bar.getBoundingClientRect().width);
    })(),
    sum: Math.round(2 * pad + zones.reduce((a, z) => a + z.width, 0) + gap * (zones.length - 1)),
  };
});

if (!need.found) {
  console.error(`no .global-nav at ${BASE}${where}; is the jar signed in?`);
  process.exit(2);
}

console.log(`${where} holds ${need.links.length} destinations: ${need.links.join(" | ")}`);
for (const z of need.zones) console.log(`  ${z.cls.padEnd(24)} ${z.width}`);
console.log(`  NEEDS ${need.need}px with nothing shrunk (boxes and gaps summed: ${need.sum}px)`);
if (need.problems.length) console.log(`  problems ${JSON.stringify(need.problems)}`);

let failed = 0;
for (const width of WIDTHS) {
  const r = await at(width, () => {
    const bar = document.querySelector(".global-nav");
    const shown = [...bar.children].filter((el) => getComputedStyle(el).display !== "none");
    const gutter = parseFloat(getComputedStyle(bar).paddingRight) || 0;
    return {
      row: getComputedStyle(document.querySelector(".global-nav-links")).display,
      tray: getComputedStyle(document.querySelector(".global-nav-tray-toggle")).display,
      barOverflows: bar.scrollWidth > bar.clientWidth,
      docOverflows: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      pastGutter: +(shown[shown.length - 1].getBoundingClientRect().right - (bar.clientWidth - gutter)).toFixed(1),
    };
  });
  const bad = r.barOverflows || r.docOverflows || r.pastGutter > 0.5 || r.problems.length > 0;
  if (bad) failed += 1;
  console.log(
    `${bad ? "FAIL" : "ok  "} ${String(width).padStart(5)}  destinations ${r.row === "none" ? "in the tray" : "in the bar "}` +
      `  bar ${r.barOverflows ? "overflows" : "fits"}  document ${r.docOverflows ? "overflows" : "fits"}` +
      `  past the gutter ${r.pastGutter}` +
      (r.problems.length ? `  problems ${JSON.stringify(r.problems)}` : ""),
  );
}
await browser.close();
process.exit(failed === 0 ? 0 : 1);
