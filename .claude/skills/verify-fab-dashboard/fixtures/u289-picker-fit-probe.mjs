// WHETHER A LAYER POPUP FITS ITS WINDOW: the popup's box, its figure's box and
// 확인's box against the viewport and against the popup's own visible area,
// read in the state a person is left in after opening it and typing.
//
// `그 내가 입력한 왼쪽아래/오른쪽위 꼭짓점 영역을 오른쪽 레이아웃에 점선으로 테두리
// 표현을 해주면 좋겠는데. 패턴 불러오기 화면에서 말하는거임.` An outline drawn below
// the popup's fold is an outline the reader has to scroll to, which is what this
// reads.
//
// Usage, after `pattern-row-edit-scene.sh`:
//   FAB_VERIFY_PORT=8136 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//   FAB_PROBE_THEME=dark FAB_PROBE_WIDTH=1366 FAB_PROBE_HEIGHT=768 \
//     node .claude/skills/verify-fab-dashboard/fixtures/u289-picker-fit-probe.mjs \
//       "/loadings?batch=1" +layout:3 \
//       '[{"corner":"오른쪽 위 꼭짓점 y(µm)","value":"6000"}]' <shot path or ->
//
// The second argument opens the popup: `+<radio value>` presses 패턴 불러오기 and
// that radio (a bare `+` leaves every radio off), `pen:<letter>` presses the
// row's own pen, and `button:<name>` presses any button by its accessible name,
// which is how a layout's exposure time calculator is reached on /layouts.
// The verdict's `popupScrolls` is the popup's own scroll and `overflow` the
// document's, because the harness's `shot` reads only the second.
//
// `FAB_PROBE_INJECT_CSS` adds a stylesheet after the page's own, which is how a
// candidate layout is measured before anything is built.
//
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
const HEIGHT = Number(process.env.FAB_PROBE_HEIGHT ?? "900");

const [, , route, opener, stepsJson = "[]", shotPath = "-", jarPath = path.join(DIR, "jar.txt")] =
  process.argv;
const steps = JSON.parse(stepsJson);

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, colorScheme: THEME });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => {
  if (["error", "warning"].includes(m.type())) problems.push(m.text());
});
page.on("pageerror", (e) => problems.push(String(e)));
page.on("response", (res) => {
  if (res.status() >= 400) problems.push(`${res.status()} ${new URL(res.url()).pathname}`);
});

const dialog = () => page.locator("dialog[open]").first();

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
if (process.env.FAB_PROBE_INJECT_CSS) await page.addStyleTag({ content: process.env.FAB_PROBE_INJECT_CSS });
if (opener.startsWith("+")) {
  await page.getByRole("button", { name: "패턴 불러오기", exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 });
  if (opener.length > 1) await dialog().locator(`input[type="radio"][value="${opener.slice(1)}"]`).click();
} else if (opener.startsWith("pen:")) {
  await page.getByRole("button", { name: `${opener.slice(4)} · 패턴 수정`, exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 });
} else if (opener.startsWith("button:")) {
  await page.getByRole("button", { name: opener.slice(7), exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 });
} else {
  throw new Error(`unknown opener ${opener}`);
}
await page.waitForTimeout(800);

for (const step of steps) {
  const box = dialog().getByLabel(step.corner, { exact: true });
  await box.click();
  await box.press("ControlOrMeta+a");
  await box.pressSequentially(step.value, { delay: 30 });
  await page.waitForTimeout(250);
}
await page.waitForTimeout(400);

const report = await dialog().evaluate((node) => {
  const round = (n) => Math.round(n * 10) / 10;
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: round(r.left), top: round(r.top), right: round(r.right), bottom: round(r.bottom), width: round(r.width), height: round(r.height) };
  };
  const style = getComputedStyle(node);
  const borderTop = parseFloat(style.borderTopWidth);
  const own = node.getBoundingClientRect();
  // What the popup shows without scrolling: its client area, clipped to the window.
  const shown = {
    top: Math.max(0, own.top + borderTop),
    bottom: Math.min(innerHeight, own.top + borderTop + node.clientHeight),
    left: Math.max(0, own.left),
    right: Math.min(innerWidth, own.right),
  };
  const inView = (r) =>
    r !== null &&
    r.top >= shown.top - 0.5 &&
    r.bottom <= shown.bottom + 0.5 &&
    r.left >= shown.left - 0.5 &&
    r.right <= shown.right + 0.5;
  const body = node.querySelector(".layer-pick-body");
  const columns = body ? [...body.children].map((child) => ({ className: child.className, box: rect(child) })) : [];
  const figure = rect(node.querySelector(".layer-pick-figure"));
  const drawing = rect(node.querySelector(".layer-pick-figure .react-transform-wrapper"));
  const outline = rect(node.querySelector(".layout-region-outline"));
  const buttons = [...node.querySelectorAll(":scope > .record-actions > button")];
  const confirm = rect(buttons[0] ?? null);
  const cancel = rect(buttons[1] ?? null);
  const fields = body?.querySelector(".layer-pick-list")?.closest(".layer-pick-choices:not(.pattern-pick-figure)");
  return {
    viewport: { width: innerWidth, height: innerHeight },
    popup: {
      box: rect(node),
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      scrollTop: round(node.scrollTop),
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth,
      maxHeight: style.maxHeight,
      width: style.width,
    },
    shown: { top: round(shown.top), bottom: round(shown.bottom), left: round(shown.left), right: round(shown.right) },
    columnTemplate: body ? getComputedStyle(body).gridTemplateColumns : null,
    columns,
    figure,
    drawing,
    outline,
    confirm,
    cancel,
    verdict: {
      popupScrolls: node.scrollHeight > node.clientHeight,
      popupOverflowsSideways: node.scrollWidth > node.clientWidth,
      drawingShown: inView(drawing),
      outlineShown: outline === null ? null : inView(outline),
      confirmShown: inView(confirm),
      cancelShown: inView(cancel),
      figureRightOfFields:
        drawing !== null && fields ? drawing.left >= fields.getBoundingClientRect().right - 0.5 : null,
    },
  };
});

if (shotPath !== "-") {
  await page.screenshot({ path: shotPath });
  report.shot = shotPath;
}
report.route = route;
report.opener = opener;
report.theme = THEME;
report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
