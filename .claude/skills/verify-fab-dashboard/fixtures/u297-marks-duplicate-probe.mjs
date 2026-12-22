// An aligned e-beam step's mark boxes behind 「R, S 마크 사용」, and 공정 복제 on
// the listing row, driven the way a designer drives them.
//
// Scenes:
//
//   marks      open the step, shoot the card with R and S off, type the spec's
//              P and Q key by key, reload and read the boxes back; tick
//              R, S 마크 사용, shoot, type R and S, wait out the autosave, untick
//              it and wait again. Each stage reports the boxes on the page.
//              The spec is `P:-8000,5000;Q:8000,5000;R:-8000,-5000;S:8000,-5000`.
//   duplicate  open /chips, shoot the row, press `<row> · 공정 복제`, shoot
//              the dialog and read its text and which layout row is pressed,
//              press the layout row named by the spec argument (`-` presses
//              none, so 레이아웃 없음 stays), shoot, press 확인 and shoot where
//              it lands.
//
// Usage, after `control-fab start --build` and `commission-scene.sh`:
//
//   FAB_VERIFY_PORT=8170 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u297-marks-duplicate-probe.mjs \
//       marks /chips/1 "전자빔리소그래피" "<spec>" light 1440 <shot prefix>
//   ... duplicate /chips "<row name>" "<layout row name>|-" light 1440 <shot prefix>
//
// It exits 1 on a console problem or a failed response. What the rows hold is
// read separately with `control-fab sql`.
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
const AUTOSAVE_WAIT_MS = 2500;

const [, , scene, route, row, spec = "", theme = "light", width = "1440", prefix = "-", jarPath = path.join(DIR, "jar.txt")] =
  process.argv;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: Number(width), height: 900 },
  colorScheme: theme === "dark" ? "dark" : "light",
});
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
page.on("response", (res) => {
  if (res.status() >= 400) problems.push(`${res.status()} ${new URL(res.url()).pathname}`);
});

async function shoot(name, locator) {
  if (prefix === "-") return null;
  const file = `${prefix}-${name}-${theme}-${width}.png`;
  if (locator) await locator.screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: false });
  return file;
}

const report = { scene, route, theme, width: Number(width), shots: [] };

if (scene === "marks") {
  const rowPattern = new RegExp(row);
  async function openStep() {
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: rowPattern }).first().click();
    await page.waitForTimeout(600);
  }
  const card = () => page.locator(".flow-card", { has: page.locator('input[name^="alignMark"]') }).first();
  async function read() {
    const toggle = page.getByRole("checkbox", { name: "R, S 마크 사용" });
    return {
      heading: await card().locator(".caption-strong").first().textContent(),
      boxes: await page.locator('input[name^="alignMark"][type=number]').evaluateAll((nodes) =>
        nodes.map((node) => `${node.closest("label")?.textContent?.trim()}=${node.value}`),
      ),
      extraOn: (await toggle.count()) === 0 ? null : await toggle.isChecked(),
    };
  }
  async function type(letters) {
    for (const entry of spec.split(";").filter(Boolean)) {
      const [letter, centre] = entry.split(":");
      if (!letters.includes(letter)) continue;
      const [x, y] = centre.split(",");
      for (const [axis, figure] of [["X", x], ["Y", y]]) {
        await page.locator(`input[name="alignMark${letter}${axis}"]`).click();
        await page.keyboard.type(figure, { delay: 40 });
      }
    }
    await page.waitForTimeout(AUTOSAVE_WAIT_MS);
  }
  await openStep();
  report.opened = await read();
  report.shots.push(await shoot("marks-off", card()));
  await type(["P", "Q"]);
  await openStep();
  report.afterPQReload = await read();
  await page.getByRole("checkbox", { name: "R, S 마크 사용" }).click();
  await page.waitForTimeout(300);
  report.toggledOn = await read();
  report.shots.push(await shoot("marks-on", card()));
  await type(["R", "S"]);
  report.afterRS = await read();
  await openStep();
  report.afterRSReload = await read();
  await page.getByRole("checkbox", { name: "R, S 마크 사용" }).click();
  await page.waitForTimeout(AUTOSAVE_WAIT_MS);
  report.toggledOff = await read();
  await openStep();
  report.afterOffReload = await read();
}

if (scene === "duplicate") {
  await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
  const press = page.getByRole("button", { name: `${row} · 공정 복제`, exact: true });
  report.pressCount = await press.count();
  const record = page.locator(".record", { has: press }).first();
  report.shots.push(await shoot("row", record));
  await press.click();
  await page.waitForTimeout(400);
  const dialog = page.locator("dialog[open]");
  report.dialogText = (await dialog.innerText()).split("\n").filter(Boolean);
  report.dialogButtons = await dialog
    .getByRole("button")
    .evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));
  report.focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? null);
  const pressed = () =>
    dialog.locator('li button[aria-pressed="true"]').evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()));
  report.pressedOnOpen = await pressed();
  report.shots.push(await shoot("dialog"));
  if (spec !== "-" && spec !== "") {
    await dialog.getByRole("button", { name: spec, exact: true }).click();
    report.pressedAfterPick = await pressed();
    report.shots.push(await shoot("dialog-picked"));
  }
  report.dialogFit = await dialog.evaluate((node) => {
    const ok = [...node.querySelectorAll("button")].find((b) => b.textContent?.trim() === "확인");
    const box = node.getBoundingClientRect();
    return {
      dialog: { top: box.top, bottom: box.bottom, width: box.width },
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      viewport: { width: innerWidth, height: innerHeight },
      confirmInViewport: (() => {
        ok.scrollIntoView({ block: "nearest" });
        const r = ok.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
      })(),
    };
  });
  await dialog.getByRole("button", { name: "확인", exact: true }).click();
  await page.waitForURL((url) => url.pathname !== route, { timeout: 10000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
  report.landed = page.url().replace(BASE, "");
  report.landedTitle = await page.locator("h1, .flow-head .tagline").first().textContent();
  report.shots.push(await shoot("landed"));
}

report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
