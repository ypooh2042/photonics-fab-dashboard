// The pattern preview's cursor line, driven by a real pointer and read off the
// page, after `u299-batch-cursor-scene.sh`.
//
// It opens 패턴 미리보기 on the Batch, hovers the pixel the browser paints each
// placement's centre at (the placement box's own `getScreenCTM`, so the probe
// does not share the page's arithmetic), at rest and after wheel zooms, in the
// window view and in the overview, and reads the line each time. It also reads
// the line between two windows of the overview, off the figure, and after a
// wheel notch with the pointer held still.
//
// RENDERS ARE COUNTED WITHOUT INSTRUMENTING THE PAGE. A stand-in for React's
// devtools hook is installed before the page loads, and on every commit the
// probe checks whether the props object of three host elements changed: the
// frame `<div>` (re-created whenever the figure renders), the drawing `<svg>`
// and the cursor line `<p>`. A pointer move that re-rendered the figure would
// show as a new props object on the frame.
//
// Usage, after `control-fab start --build` with the designer signed into the jar:
//
//   FAB_VERIFY_PORT=8180 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u299-batch-cursor-probe.mjs <jar> <batch id> <job B name> <job D name> <out prefix> [light|dark] [width]
//
// Exits 1 on a console error or warning.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, batch, jobB, jobD, out, theme = "light", width = "1440"] = process.argv;
if (!jarPath || !batch || !jobB || !jobD || !out) {
  console.error("usage: u299-batch-cursor-probe.mjs <jar> <batch> <job B> <job D> <out prefix> [theme] [width]");
  process.exit(2);
}

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(width), height: 900 }, colorScheme: theme });
await ctx.addCookies(cookies);
await ctx.addInitScript(() => {
  const seen = { frame: null, drawing: null, line: null };
  const counts = { commits: 0, frame: 0, drawing: 0, line: 0 };
  window.__u299 = counts;
  const find = (fiber, test) => {
    const stack = [fiber];
    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;
      if (test(node)) return node;
      if (node.sibling) stack.push(node.sibling);
      if (node.child) stack.push(node.child);
    }
    return null;
  };
  const cls = (node) => (typeof node.type === "string" ? node.memoizedProps?.className ?? "" : "");
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers: new Map(),
    inject() {
      return 1;
    },
    onScheduleFiberRoot() {},
    onCommitFiberRoot(_id, root) {
      counts.commits += 1;
      const frame = find(root.current, (n) => cls(n) === "pattern-preview-figure");
      if (!frame) return;
      const pick = {
        frame: find(frame.child, (n) => cls(n) === "pattern-preview-frame"),
        drawing: find(frame.child, (n) => n.type === "svg" && cls(n) === "pattern-preview"),
        line: find(frame.child, (n) => n.type === "p"),
      };
      for (const key of Object.keys(pick)) {
        const props = pick[key]?.memoizedProps ?? null;
        if (props !== null && seen[key] !== null && props !== seen[key]) counts[key] += 1;
        seen[key] = props;
      }
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    checkDCE() {},
  };
});
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
await page.goto(`${BASE}/loadings?batch=${batch}`, { waitUntil: "networkidle" });
await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);

await page.getByRole("button", { name: "패턴 미리보기", exact: true }).click();
const dialog = page.locator("dialog[open]");
await dialog.waitFor();
await page
  .waitForFunction(() => document.querySelector("dialog[open] g[data-exposure] path") !== null, null, { timeout: 15000 })
  .catch(() => problems.push("the pattern document never arrived"));

const line = () =>
  page.evaluate(() => document.querySelector("dialog[open] .pattern-preview-figure > p")?.textContent ?? null);
const scale = () =>
  page.evaluate(() => document.querySelector('dialog[open] [data-testid="preview-scale-label"]')?.textContent ?? null);
/** Where the browser paints the centre of `job`'s placement box, and how many screen px one mm is there. */
const centre = (job) =>
  page.evaluate((name) => {
    const rect = [...document.querySelectorAll("dialog[open] g[aria-label]")]
      .find((g) => g.getAttribute("aria-label").endsWith(` · ${name}`))
      ?.querySelector(":scope > rect");
    const m = rect?.getScreenCTM();
    if (!m) return null;
    const x = Number(rect.getAttribute("x")) + Number(rect.getAttribute("width")) / 2;
    const y = Number(rect.getAttribute("y")) + Number(rect.getAttribute("height")) / 2;
    const p = new DOMPoint(x, y).matrixTransform(m);
    return { x: p.x, y: p.y, pxPerMm: m.d };
  }, job);

const readings = [];
async function hover(what, job, dyMm = 0) {
  const at = await centre(job);
  if (at === null) return readings.push({ what, at: null });
  await page.mouse.move(at.x, at.y - dyMm * at.pxPerMm);
  await page.waitForTimeout(150);
  const frame = await page.evaluate(() => {
    const r = document.querySelector("dialog[open] .pattern-preview-frame").getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  readings.push({ what, at, frame, scale: await scale(), line: await line() });
}
// The pointer is put back on the centre before every notch, as a person keeps it
// on the spot they are pulling in: the first notch brings 처음 위치로 in, which
// grows the dialog and moves the drawing 8.5 px under a still pointer.
async function zoomOn(job, notches) {
  for (let i = 0; i < notches; i += 1) {
    const at = await centre(job);
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(300);
}
const renders = () => page.evaluate(() => ({ ...window.__u299 }));

readings.push({ what: "opened, pointer elsewhere", line: await line() });
await hover("window B view, B's centre at rest", jobB);
await page.locator("dialog[open]").screenshot({ path: `${out}-window-rest.png` });

const before = await renders();
const start = await centre(jobB);
for (let i = 0; i < 40; i += 1) {
  await page.mouse.move(start.x + i * 3, start.y + i);
  await page.waitForTimeout(16);
}
const after = await renders();
readings.push({ what: "40 pointer moves over window B", renders: { before, after } });

await zoomOn(jobB, 12);
await hover("window B view, B's centre after 12 notches", jobB);
await page.mouse.wheel(0, -100);
await page.waitForTimeout(300);
readings.push({ what: "one more notch, pointer still", scale: await scale(), line: await line() });
await hover("window B view, B's centre again", jobB);
await page.locator("dialog[open]").screenshot({ path: `${out}-window-zoomed.png` });
const reset = dialog.getByRole("button", { name: "처음 위치로" });
if (await reset.count()) await reset.click();
await page.waitForTimeout(400);

await page.mouse.move(2, 2);
await page.waitForTimeout(150);
readings.push({ what: "off the figure", line: await line() });

await dialog.getByRole("combobox", { name: "Window", exact: true }).selectOption("overview");
await page.waitForTimeout(400);
await hover("overview, B's centre at rest", jobB);
await page.locator("dialog[open]").screenshot({ path: `${out}-overview-rest.png` });
await hover("overview, D's centre at rest", jobD);
await hover("overview, 13 mm above B's centre (between windows)", jobB, 13);
await zoomOn(jobB, 12);
await hover("overview, B's centre after 12 notches", jobB);
await page.locator("dialog[open]").screenshot({ path: `${out}-overview-zoomed.png` });

const overflow = await page.evaluate(() => {
  const d = document.querySelector("dialog[open]");
  return {
    doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    dialog: [d.scrollWidth, d.clientWidth],
    lineHeight: d.querySelector(".pattern-preview-figure > p")?.getBoundingClientRect().height ?? null,
  };
});

console.log(JSON.stringify({ readings, overflow, problems }, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
