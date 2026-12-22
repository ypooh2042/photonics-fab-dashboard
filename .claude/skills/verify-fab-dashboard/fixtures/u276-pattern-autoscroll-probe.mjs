// One drag of a pattern list's grip from the top row to the list's bottom edge,
// held there with the pointer still, which is the gesture `drive drag` cannot
// make: it walks to a second handle, and the handle a long list needs is the one
// that is not in view yet.
//
//   drag <url> <grip name> <hold ms>   press the grip, carry it to 4px above the
//                                      list's bottom edge, hold still, release
//   html5                              whether page.mouse produces dragstart,
//                                      dragover and drop on a draggable element
//
// Usage, after `control-fab start --build` with a designer signed into the jar:
//
//   FAB_VERIFY_PORT=8133 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node u276-pattern-autoscroll-probe.mjs <jar> <out prefix> drag /loadings?step=8 "패턴 순서 a" 2500
//
// Screenshots land at <out prefix>-before.png, -hold.png and -after.png. Prints
// one JSON report. Exits 1 when a console error or warning fired.
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const BASE = `http://127.0.0.1:${PORT}`;
const [, , jarPath, prefix, mode, route, grip, holdMs = "2500"] = process.argv;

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
const report = { mode };

if (mode === "html5") {
  await page.setContent(`
    <div id="src" draggable="true" style="width:80px;height:40px;background:#ccc">src</div>
    <div id="dst" style="margin-top:80px;width:200px;height:80px;background:#eee">dst</div>
    <script>
      window.seen = [];
      for (const type of ["dragstart", "dragover", "drop", "dragend"]) {
        document.addEventListener(type, (e) => { if (type !== "dragover" || !seen.includes("dragover")) seen.push(type); if (type === "dragover") e.preventDefault(); });
      }
    </script>`);
  const src = await page.locator("#src").boundingBox();
  const dst = await page.locator("#dst").boundingBox();
  await page.mouse.move(src.x + 20, src.y + 20);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) {
    await page.mouse.move(src.x + 20, src.y + 20 + ((dst.y + 40 - src.y - 20) * i) / 10);
  }
  await page.mouse.up();
  report.events = await page.evaluate(() => window.seen);
} else {
  await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
  const list = page.locator(".loading-scroll");
  const state = () =>
    list.evaluate((node) => ({
      scrollTop: Math.round(node.scrollTop),
      clientHeight: node.clientHeight,
      scrollHeight: node.scrollHeight,
      order: [...node.querySelectorAll(".loading-pattern")].map(
        (row) => row.querySelector(".loading-pattern-name")?.textContent ?? "",
      ),
      dragging: [...node.querySelectorAll(".loading-pattern")].findIndex((row) => row.dataset.dragging === "true"),
      dropBefore: [...node.querySelectorAll(".loading-pattern")].findIndex((row) => row.dataset.drop === "before"),
    }));
  const before = await state();
  report.before = before;
  await page.screenshot({ path: `${prefix}-before.png` });
  const handle = page.getByRole("button", { name: grip, exact: true });
  const g = await handle.boundingBox();
  const box = await list.boundingBox();
  const x = g.x + g.width / 2;
  const y0 = g.y + g.height / 2;
  const y1 = box.y + box.height - 4;
  await page.mouse.move(x, y0);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) {
    await page.mouse.move(x, y0 + ((y1 - y0) * i) / 10);
    await page.waitForTimeout(16);
  }
  const samples = [];
  const started = Date.now();
  while (Date.now() - started < Number(holdMs)) {
    const s = await state();
    samples.push({ t: Date.now() - started, scrollTop: s.scrollTop, dropBefore: s.dropBefore });
    await page.waitForTimeout(250);
  }
  report.hold = samples;
  report.held = await state();
  await page.screenshot({ path: `${prefix}-hold.png` });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  report.after = await state();
  await page.screenshot({ path: `${prefix}-after.png` });
}

report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
