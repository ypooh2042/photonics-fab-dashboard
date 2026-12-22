// Every `.field` box on a page with the width class it wears and the control it
// holds. The other half of D310's proof: the accessible-name diff says no box
// was renamed, and this says none was resized.
//
// Usage: u185-classes.mjs <base> <path> <jar> <theme> <width> [press labels] [steps json]
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const [base, routePath, jarPath, theme = "light", width = "1440", pressLabels = "", stepsJson = "[]"] =
  process.argv.slice(2);

function cookiesFromJar(jar, forBase) {
  if (!jar || jar === "-" || !fs.existsSync(jar)) return [];
  const { hostname } = new URL(forBase);
  return fs
    .readFileSync(jar, "utf8")
    .split("\n")
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((f) => f.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({
      name,
      value,
      domain: hostname,
      path: cookiePath,
    }));
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: Number(width), height: 900 },
  deviceScaleFactor: 2,
  colorScheme: theme === "dark" ? "dark" : "light",
});
const cookies = cookiesFromJar(jarPath, base);
if (cookies.length) await context.addCookies(cookies);
const page = await context.newPage();
const problems = [];
page.on("console", (message) => {
  if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
});
page.on("pageerror", (error) => problems.push(String(error)));

await page.goto(new URL(routePath, base).toString(), { waitUntil: "load" });
await page.waitForTimeout(900);

for (const label of pressLabels.split(",").map((one) => one.trim()).filter(Boolean)) {
  const target = page
    .getByRole("button", { name: label, exact: true })
    .or(page.getByRole("link", { name: label, exact: true }));
  if ((await target.count()) === 0) {
    problems.push(`no control answers to ${label}`);
    continue;
  }
  await target.first().click();
  await page.waitForTimeout(1200);
}

for (const [name, value] of JSON.parse(stepsJson)) {
  const control = page.locator(`[name="${name}"]`).first();
  if ((await control.count()) === 0) {
    problems.push(`no control is named ${name}`);
    continue;
  }
  const tag = await control.evaluate((el) => el.tagName);
  if (tag === "SELECT") await control.selectOption(value);
  else await control.fill(value);
  await page.waitForTimeout(600);
}

const boxes = await page.evaluate(() => {
  const found = [];
  for (const box of document.querySelectorAll(".beta-root .field")) {
    const control = box.querySelector("input, select, textarea");
    found.push({
      classes: [...box.classList].sort().join(" "),
      // The box's measure comes off the width class, and its own ruled width is
      // what the stylesheet then resolves, so both are read.
      measurePx: Math.round(box.getBoundingClientRect().width),
      control: control === null ? null : control.getAttribute("name"),
      controlPx: control === null ? null : Math.round(control.getBoundingClientRect().width),
    });
  }
  return found;
});

console.log(JSON.stringify({ route: routePath, theme, width: Number(width), boxes, problems }, null, 1));
await browser.close();
