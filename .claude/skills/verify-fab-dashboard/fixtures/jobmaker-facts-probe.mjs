// WHAT EVERY JOBMAKER ROW SAYS WAS CHOSEN, read off the page after a person adds
// a chip by typing its centre in millimetres. Run after jobmaker-facts-scene.sh.
//
// It presses 칩 추가, types the centre into `center_x (mm)`, presses 확인, then
// reopens the chip's pen and reports what the box reads back. It prints each
// row's text, its second line where it has one, the document's overflow, and
// writes one screenshot of each row plus the whole page.
//
// Usage:
//   FAB_VERIFY_PORT=8175 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> FAB_PROBE_THEME=dark \
//     node .claude/skills/verify-fab-dashboard/fixtures/jobmaker-facts-probe.mjs \
//       "/loadings?batch=1" 12.345 <out dir> [add|keep]
//
// `keep` skips the add, for a second theme over the chip the first run made.
// It exits 1 on a console problem, which is this harness's own standard.
import fs from "node:fs";
import path from "node:path";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;
const THEME = process.env.FAB_PROBE_THEME ?? "light";
const WIDTH = Number(process.env.FAB_PROBE_WIDTH ?? "1440");
const [, , route, typed = "12.345", outDir = "/tmp/fab-verify-evidence", mode = "add"] = process.argv;
fs.mkdirSync(outDir, { recursive: true });

const cookies = fs
  .readFileSync(path.join(DIR, "jar.txt"), "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, colorScheme: THEME });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => {
  if (["error", "warning"].includes(m.type())) problems.push(m.text());
});
page.on("pageerror", (e) => problems.push(String(e)));

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
const report = { theme: THEME, width: WIDTH };

if (mode === "add") {
  await page.getByRole("button", { name: "칩 추가", exact: true }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel("center_x (mm)", { exact: true }).fill(typed);
  await dialog.getByRole("button", { name: "확인", exact: true }).click();
  await page.waitForTimeout(1200);
}

const chipName = (await page.locator(".loading-line .loading-swatch").first().locator("..").textContent())
  .split(":")[0]
  .trim();
await page.getByRole("button", { name: `${chipName} · 칩 수정`, exact: true }).click();
report.reopenedBox = await page.locator("dialog[open]").getByLabel("center_x (mm)", { exact: true }).inputValue();
await page.locator("dialog[open]").getByRole("button", { name: "취소", exact: true }).click();

const rows = page.locator(".loading-line, .loading-pattern");
report.rows = [];
for (let i = 0; i < (await rows.count()); i += 1) {
  const row = rows.nth(i);
  const sub = row.locator(":scope > .loading-line-sub");
  const kind = (await row.locator(".loading-swatch").count())
    ? "chip"
    : (await row.getAttribute("class")).includes("loading-line-job")
      ? "job"
      : (await row.getAttribute("class")).includes("loading-pattern")
        ? "pattern"
        : "placement";
  const name = (await row.locator(".loading-line-name, .loading-pattern-name").first().innerText()).trim();
  report.rows.push({
    kind,
    name,
    sub: (await sub.count()) ? (await sub.innerText()).trim() : null,
    subFont: (await sub.count()) ? await sub.evaluate((el) => getComputedStyle(el).fontSize) : null,
  });
  await row.screenshot({ path: path.join(outDir, `row-${kind}-${i}-${THEME}-${WIDTH}.png`) });
}
report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
await page.screenshot({ path: path.join(outDir, `page-${THEME}-${WIDTH}.png`), fullPage: true });
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
