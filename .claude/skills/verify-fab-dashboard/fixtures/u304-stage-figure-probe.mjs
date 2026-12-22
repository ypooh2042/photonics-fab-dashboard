// A coat stage's popup with the resist's spin curve beside the RPM box, driven
// the way a designer drives it: a press on each control by its accessible name,
// a resist picked in the popup's own box, an RPM typed key by key.
//
// Usage, after `control-fab start --build` and `u304-spin-stage-scene.sh`:
//
//   FAB_VERIFY_PORT=8205 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u304-stage-figure-probe.mjs \
//       /chips/1 "~레지스트 도포|스핀 단계 1 · 단계 수정" <resist option value|-> <rpm|-> \
//       light 1440 900 <shot.png|->
//
// Presses are `|`-separated; a name starting with `~` is a pattern, any other
// is exact. With an RPM the popup is closed after typing and the autosave is
// waited out, and the row is read back separately with `control-fab sql`.
// It exits 1 on a console problem, a failed response, or an overflowing page.
import fs from "node:fs";
import path from "node:path";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;

const [, , route, presses, resist = "-", rpm = "-", theme = "light", width = "1440", height = "900", shot = "-"] =
  process.argv;

const cookies = fs
  .readFileSync(path.join(DIR, "jar.txt"), "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: Number(width), height: Number(height) },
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

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
for (const press of presses.split("|").filter(Boolean)) {
  const name = press.startsWith("~") ? new RegExp(press.slice(1)) : press;
  const target = page
    .getByRole("button", { name, exact: typeof name === "string" })
    .or(page.getByRole("link", { name, exact: typeof name === "string" }))
    .first();
  if ((await target.count()) === 0) {
    problems.push(`no control named ${press}`);
    break;
  }
  await target.click();
  await page.waitForTimeout(600);
}

const dialog = page.locator("dialog[open]");
if (resist !== "-") {
  await dialog.locator('select[name^="resist"]').first().selectOption(resist);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
}

async function popup() {
  if ((await dialog.count()) === 0) return null;
  return dialog.evaluate((node) => {
    const rect = (el) => {
      if (el === null) return null;
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) };
    };
    const boxes = node.querySelector(".recipe-stage");
    const figures = [...node.querySelectorAll(".recipe-stage-figures .catalog-figure")];
    const rpmBox = node.querySelector('input[name^="rpm"]');
    const select = node.querySelector('select[name^="resist"]');
    const photo = node.querySelector(".spin-curve-photo");
    const b = rect(boxes);
    const place = (r) => (r.left >= b.right ? "right" : r.top >= b.bottom ? "under" : "overlapping");
    return {
      heading: node.querySelector("h2")?.textContent ?? null,
      resist: select === null ? null : select.options[select.selectedIndex]?.textContent ?? null,
      dialog: rect(node),
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      scrolls: node.scrollHeight > node.clientHeight,
      boxes: b,
      rpmBox: rect(rpmBox),
      figures: figures.map((figure) => {
        const r = rect(figure);
        return { ...r, kind: figure.querySelector(".spin-curve-photo") === null ? "drawn" : "photo", placement: place(r) };
      }),
      captions: [...node.querySelectorAll("figcaption")].map((caption) => caption.textContent),
      photo:
        photo === null
          ? null
          : {
              ...rect(photo),
              width: Math.round(photo.getBoundingClientRect().width),
              height: Math.round(photo.getBoundingClientRect().height),
              natural: `${photo.naturalWidth}x${photo.naturalHeight}`,
              loaded: photo.complete && photo.naturalWidth > 0,
            },
      chart: rect(node.querySelector("svg.spin-curve")),
    };
  });
}

const report = { route, theme, viewport: `${width}x${height}`, picked: resist, popup: await popup() };

if (shot !== "-") await page.screenshot({ path: shot, fullPage: true });

if (rpm !== "-") {
  const box = dialog.locator('input[name^="rpm"]').first();
  await box.click();
  await box.press("Control+A");
  await page.keyboard.type(rpm, { delay: 60 });
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  await page.waitForTimeout(2500);
  report.typedRpm = rpm;
  report.dialogsOpenAfterClose = await page.locator("dialog[open]").count();
}

report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
if (report.overflow.scrollWidth !== report.overflow.clientWidth) problems.push("horizontal overflow");
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length === 0 ? 0 : 1);
