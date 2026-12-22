// Every form control's accessible name and description, read out of Chrome's own
// accessibility tree through CDP. That tree is what assistive technology is
// handed, which is the thing `drive buttons`' own name walk cannot answer for.
//
// Usage: u185-axnames.mjs <base> <path> <jar> <theme> <width> [press labels] [steps json]
//
// `steps` is an ordered array of [control name, value] pairs applied after the
// presses, in order, with a settle between each. Ordered rather than a bag,
// because the free-text box of a choice control exists only once its select has
// been moved to 기타(직접입력).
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

const CONTROLS = new Set([
  "textbox",
  "combobox",
  "checkbox",
  "radio",
  "spinbutton",
  "slider",
  "listbox",
  "searchbox",
  "switch",
  "menuitemcheckbox",
]);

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
  const target = page.getByRole("button", { name: label, exact: true }).or(
    page.getByRole("link", { name: label, exact: true }),
  );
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

const cdp = await context.newCDPSession(page);
await cdp.send("Accessibility.enable");
const { nodes } = await cdp.send("Accessibility.getFullAXTree");

const read = (node, field) => node[field]?.value ?? "";
// A file input's role is `button` in Chromium, so the two file boxes on this
// surface would be invisible to a control-role filter, and they are two of the
// three places this unit rewired a description. A button carrying a description
// is one of them or is another box with a sentence bound to it; a button with
// none is an ordinary button and not what this reads.
const rows = nodes
  .filter(
    (node) =>
      !node.ignored &&
      (CONTROLS.has(read(node, "role")) ||
        (read(node, "role") === "button" && read(node, "description") !== "")),
  )
  .map((node) => ({
    role: read(node, "role"),
    // The harness collapses U+00A0 before comparing and this does not, because
    // the raw byte is what reaches a reader. fact-run.ts's withUnit is why any
    // name here can carry one.
    name: read(node, "name"),
    description: read(node, "description"),
  }));

console.log(
  JSON.stringify(
    { route: routePath, theme, width: Number(width), controls: rows, problems },
    null,
    1,
  ),
);
await browser.close();
