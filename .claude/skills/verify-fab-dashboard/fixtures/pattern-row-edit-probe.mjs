// THE PATTERN ROW'S PEN, DRIVEN: open it, type into the region's corners, tick a
// layer, press 확인, and report what the popup held at each step and what went
// on the wire.
//
// NO `drive` VERB CAN TYPE INTO THESE BOXES. `fillFields` addresses a control as
// `[name="…"]` and the corner boxes are named by `aria-label` alone, which is the
// same trap references/forms-and-dialogs.md records for the selects on /loadings.
//
// Usage, after a scene that holds a Batch with a pattern in its list:
//   FAB_VERIFY_PORT=8136 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//   FAB_PROBE_THEME=dark FAB_PROBE_WIDTH=400 \
//     node .claude/skills/verify-fab-dashboard/fixtures/pattern-row-edit-probe.mjs \
//       "/loadings?batch=1" a \
//       '[{"shot":"opened"},{"corner":"왼쪽 아래 꼭짓점 x(µm)","value":"-6000"},{"press":"확인"}]'
//
// The second argument is the row's letter, whose pen opens the popup, or `+`
// and a radio's value (`+layout:3`), which opens the card's `+` picker and
// presses that row instead: the picker's `(선택됨)` path to the same fields.
//
// A step is one of:
//   {"corner": "<box's aria-label>", "value": "<typed>"}
//   {"tick": "<layer key, as 1/0>"}
//   {"press": "확인" | "취소"}
//   {"shot": "<evidence name>"}   a screenshot of the page with the popup open
//
// Each step reports the popup's heading, its radios, whether it carries the
// import press, its ticks, its corners, its refusal sentence and whether 확인 is
// on offer, beside the dialog's own scrollWidth and clientWidth: a dialog body
// can overflow inside a document that does not, which `shot` cannot see.
//
// It exits 1 on a console problem, which is this harness's own standard.
import fs from "node:fs";
import path from "node:path";
import { fileIdOf, whyFile404 } from "../file-404.mjs";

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
const EVIDENCE = process.env.FAB_VERIFY_EVIDENCE ?? "/tmp/fab-verify-evidence";
const BASE = `http://127.0.0.1:${PORT}`;
const THEME = process.env.FAB_PROBE_THEME ?? "light";
const WIDTH = Number(process.env.FAB_PROBE_WIDTH ?? "1440");

const [, , route = "/loadings", letter = "a", stepsJson = "[]", jarPath = path.join(DIR, "jar.txt")] =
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
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, colorScheme: THEME });
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
const DB = path.join(DIR, "data", "fab_dashboard.sqlite");

page.on("console", (m) => {
  if (!["error", "warning"].includes(m.type())) return;
  const fileId = /status of 404/.test(m.text()) ? fileIdOf(m.location()?.url ?? "") : null;
  const verdict = fileId === null ? null : whyFile404(fileId, DB);
  problems.push(verdict?.gone ? `known: ${m.text()} (${verdict.why})` : m.text());
});
page.on("pageerror", (e) => problems.push(String(e)));
page.on("response", (res) => {
  if (res.status() < 400) return;
  const url = new URL(res.url()).pathname;
  const fileId = res.status() === 404 ? fileIdOf(url) : null;
  const verdict = fileId === null ? null : whyFile404(fileId, DB);
  const line = `${res.status()} ${url}${verdict ? ` (${verdict.why})` : ""}`;
  problems.push(verdict?.gone ? `known: ${line}` : line);
});

const sent = [];
page.on("request", (request) => {
  if (request.method() !== "POST" || !request.url().endsWith("/api/beta/ebeam-jobs")) return;
  sent.push(JSON.parse(request.postData() ?? "{}"));
});

const flat = (text) => (text ?? "").replace(/\s+/gu, " ").trim();
const dialog = () => page.locator("dialog[open]").first();

async function listed() {
  return page.locator("div.loading-pattern").evaluateAll((nodes) =>
    nodes.map((node) => (node.textContent ?? "").replace(/\s+/gu, " ").trim()),
  );
}

async function popup() {
  if ((await page.locator("dialog[open]").count()) === 0) return null;
  return dialog().evaluate((node) => {
    const confirm = [...node.querySelectorAll("button")].find((b) => b.textContent === "확인");
    return {
      heading: node.querySelector("h2")?.textContent ?? null,
      radios: node.querySelectorAll('input[type="radio"]').length,
      importPress: [...node.querySelectorAll("button")].some((b) => b.textContent === "내 패턴 가져오기"),
      ticks: [...node.querySelectorAll('input[type="checkbox"]')].map((box) => ({
        name: box.getAttribute("name"),
        checked: box.checked,
        disabled: box.disabled,
      })),
      corners: Object.fromEntries(
        [...node.querySelectorAll('input[type="number"]')].map((box) => [box.getAttribute("aria-label"), box.value]),
      ),
      refusal: node.querySelector(".notice-error")?.textContent?.replace(/\s+/gu, " ").trim() ?? null,
      confirmOffered: confirm ? confirm.getAttribute("aria-disabled") === null : null,
      overflow: { scrollWidth: node.scrollWidth, clientWidth: node.clientWidth },
    };
  });
}

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
const row = page.locator("div.loading-pattern").filter({ has: page.locator(".loading-letter", { hasText: letter }) });
const report = {
  route,
  theme: THEME,
  width: WIDTH,
  listedBefore: await listed(),
  rowControls: await row
    .first()
    .locator(":scope > button")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label"))),
  steps: [],
};

if (letter.startsWith("+")) {
  await page.getByRole("button", { name: "패턴 불러오기", exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 }).catch(() => undefined);
  await dialog().locator(`input[type="radio"][value="${letter.slice(1)}"]`).click();
} else {
  await page.getByRole("button", { name: `${letter} · 패턴 수정`, exact: true }).click();
  await page.waitForSelector("dialog[open]", { timeout: 5000 }).catch(() => undefined);
}
await page.waitForTimeout(400);
report.opened = await popup();

for (const step of steps) {
  if (step.corner !== undefined) {
    await dialog().getByLabel(step.corner, { exact: true }).fill(step.value);
  } else if (step.tick !== undefined) {
    await dialog().locator(`input[type="checkbox"][name="exposeLayer${step.tick}"]`).click();
  } else if (step.press !== undefined) {
    // `force`, because Playwright counts `aria-disabled` as not enabled and waits
    // out its timeout, where a person's press reaches the handler that refuses.
    await dialog().getByRole("button", { name: step.press, exact: true }).click({ force: true });
    await page.waitForTimeout(1200);
  } else if (step.shot !== undefined) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(EVIDENCE, `${step.shot}.png`), fullPage: true });
  }
  await page.waitForTimeout(150);
  report.steps.push({ step, popup: await popup() });
}

report.sent = sent;
report.listedAfter = await listed();
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.some((line) => !line.startsWith("known:")) ? 1 : 0);
