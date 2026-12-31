// Presses each PDF button as its person and keeps the file the browser saved.
//
// Run after flow-pdf-scene.mjs, with the ids it printed. It writes the PDFs, a
// picture of each button at both widths, and one JSON line per press: the file
// name, its size, how long the press took, and what the page says after it.
//
// Usage:
//   FAB_VERIFY_PORT=8305 FAB_VERIFY_PLAYWRIGHT=<.../playwright.mjs> \
//     node .claude/skills/verify-fab-dashboard/fixtures/flow-pdf-probe.mjs '<scene json>' <out dir>
// It exits 1 on a console problem or a press that saved nothing.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;
const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;
const CF = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "control-fab");
const scene = JSON.parse(process.argv[2]);
const out = process.argv[3] ?? "/tmp/fab-verify-evidence/flow-pdf";
fs.mkdirSync(out, { recursive: true });

const problems = [];
const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const browser = await chromium.launch();

async function pageAs(username, password, width) {
  execFileSync(CF, ["login"]);
  execFileSync(CF, ["account-login", username, password]);
  const cookies = fs
    .readFileSync(path.join(DIR, "jar.txt"), "utf8")
    .split("\n")
    .map((line) => line.replace(/^#HttpOnly_/, "").split("\t"))
    .filter((field) => field.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));
  const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
  await context.addCookies(cookies);
  const page = await context.newPage();
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(String(error)));
  return page;
}

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`) });

/** Press what saves a file, and keep the file under its own name. */
async function save(page, press, what) {
  const began = Date.now();
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), press()]);
  const name = download.suggestedFilename();
  await download.saveAs(path.join(out, name));
  say({ what, name, bytes: fs.statSync(path.join(out, name)).size, ms: Date.now() - began });
}

for (const width of [1440, 400]) {
  const designer = await pageAs("designer_u10", "DesignPass_123", width);
  await designer.goto(`${BASE}/chips/${scene.flow}`, { waitUntil: "networkidle" });
  const tools = designer.getByRole("button", { name: / · 플로우 도구$/ });
  const flowPdf = designer.getByRole("menuitem", { name: "플로우 PDF", exact: true });
  await tools.click();
  await flowPdf.scrollIntoViewIfNeeded();
  await shot(designer, `flow-button-${width}`);
  await flowPdf.click();
  const dialog = designer.locator("dialog[open]");
  await dialog.waitFor();
  await shot(designer, `flow-dialog-${width}`);
  if (width === 1440) await save(designer, () => button(dialog, "PDF 받기").click(), "flow, Jobs in");
  await designer.goto(`${BASE}/chips/${scene.commissionedFlow}`, { waitUntil: "networkidle" });
  if (width === 1440) {
    await tools.click();
    await save(designer, () => flowPdf.click(), "flow without a Job, no question");
  }
  await designer.goto(`${BASE}/slots/${scene.slot}`, { waitUntil: "networkidle" });
  say({ what: `buttons a designer sees on the slot at ${width}`, count: await button(designer, "슬롯 Job PDF").count() });

  const operator = await pageAs("admin_u10", "AdminPass_123", width);
  await operator.goto(`${BASE}/slots/${scene.slot}`, { waitUntil: "networkidle" });
  await button(operator, "슬롯 Job PDF").scrollIntoViewIfNeeded();
  await shot(operator, `slot-button-${width}`);
  if (width === 1440) await save(operator, () => button(operator, "슬롯 Job PDF").click(), "slot");
  await operator.goto(`${BASE}/slots/${scene.emptySlot}`, { waitUntil: "networkidle" });
  await operator.getByText("아직 저장된 Job이 없습니다.").scrollIntoViewIfNeeded();
  await shot(operator, `slot-no-batch-${width}`);
  await operator.goto(`${BASE}/loadings?batch=${scene.batch}`, { waitUntil: "networkidle" });
  await button(operator, "Batch PDF").scrollIntoViewIfNeeded();
  await shot(operator, `batch-button-${width}`);
  if (width === 1440) {
    await save(operator, () => button(operator, "Batch PDF").click(), "one Batch");
    // A name being saved, held back long enough to press in the middle of it.
    await operator.route("**/api/beta/ebeam-jobs", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    let asked = 0;
    operator.on("request", (request) => (asked += request.url().endsWith("/pdf") ? 1 : 0));
    await operator.getByRole("button", { name: /Batch 수정$/ }).click();
    const naming = operator.locator("dialog[open]");
    const box = naming.locator('input[type="text"], input:not([type])').first();
    await box.fill(`${await box.inputValue()} (고친 이름)`);
    await button(naming, "확인").click();
    const saving = button(operator, "저장 중...");
    // Forced, because Playwright itself waits for a button that says it is disabled.
    await saving.click({ force: true });
    const disabled = await saving.getAttribute("aria-disabled");
    await shot(operator, "batch-saving-1440");
    say({ what: "a press while the page is saving", requests: asked, disabled });
    await button(operator, "Batch PDF").waitFor();
    await save(operator, () => button(operator, "Batch PDF").click(), "one Batch, once its new name is saved");
    await operator.unroute("**/api/beta/ebeam-jobs");
    await operator.route("**/pdf", (route) => route.abort());
    const before = problems.length;
    await button(operator, "Batch PDF").click();
    await operator.getByRole("alert").filter({ hasText: "서버에 연결하지 못했습니다" }).waitFor();
    problems.splice(before);
    await shot(operator, "batch-failed-1440");
    say({ what: "a cut connection is said beside the button" });
  }
}

await browser.close();
say({ problems });
process.exit(problems.length === 0 ? 0 : 1);
