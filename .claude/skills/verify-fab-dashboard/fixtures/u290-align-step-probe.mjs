// An e-beam step's 노광 종류 and its 정렬 마크, driven the way a designer drives
// them: a real key on the select and real keys into the mark boxes.
//
// Marks are made and placed differently by different people, so an e-beam step
// says whether it is aligned, and an aligned step carries two to four mark
// centres its designer types. Nothing else in this directory reaches the marks
// card: `drive form` fills with `page.fill`, and the card is not on the page
// until the select says 정렬 노광.
//
// Scenes:
//
//   read     open the step and report the select, its options, and every mark
//            box with its value. No key is pressed.
//   align    open the step, move the select to 정렬 노광 with ArrowDown, then
//            type each mark in the spec into its boxes key by key, waiting out
//            the autosave after each mark and reporting the rail row's name, so
//            the debt badge is read after one mark and again after two.
//            The spec is `P:-8000,5000;Q:8000,5000`.
//   verdict  open the step, press 슬롯 고르기, take the slot row the spec
//            indexes, press 확인, and report the verdict the panel lands, in
//            the theme asked for. exposure-group-probe.mjs has the same scene
//            in light only.
//   job      open the step, press 모의 JobMaker, press Job 추가, and report
//            every box of the popup's markers and whether 확인 is offered; then
//            type the spec's marks key by key (with arm and width 1500 and 5)
//            and report 확인 again. Nothing is confirmed, so no Job is made.
//
// Usage, after `control-fab start --build` and `commission-scene.sh`:
//
//   FAB_VERIFY_PORT=8140 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u290-align-step-probe.mjs \
//       align /chips/3 "^2 전자빔리소그래피" "P:-8000,5000;Q:8000,5000" light 1440 <shot.png|->
//
// It exits 1 on a console problem or a failed response. What the row holds is
// read separately with `control-fab sql`, because a probe that checked its own
// write against its own memory would pass on a page that never sent anything.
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

const [
  ,
  ,
  scene = "read",
  route = "/chips/1",
  row = "전자빔리소그래피",
  spec = "",
  theme = "light",
  width = "1440",
  shot = "-",
  jarPath = path.join(DIR, "jar.txt"),
] = process.argv;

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
const writes = [];
page.on("request", (request) => {
  if (request.method() === "POST" && request.url().endsWith("/api/beta/flows")) {
    writes.push(request.postDataJSON());
  }
});

const rowPattern = new RegExp(row);

async function railRowName() {
  const names = await page
    .locator(".step-row button, .step-row a, [data-step-row] button")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? node.textContent ?? ""));
  return names.map((name) => name.trim()).filter((name) => rowPattern.test(name.replace(/\s+/g, " ")));
}

async function card() {
  const select = page.locator('select[name="alignment"]');
  const selectState =
    (await select.count()) === 0
      ? null
      : await select.evaluate((node) => ({
          value: node.value,
          shown: node.options[node.selectedIndex]?.textContent ?? null,
          options: [...node.options].map((option) => option.textContent),
          disabled: node.disabled,
          label: node.getAttribute("aria-label"),
        }));
  const marks = await page.locator('input[name^="alignMark"]').evaluateAll((nodes) =>
    nodes.map((node) => ({
      name: node.getAttribute("name"),
      caption: node.closest("label")?.textContent?.trim() ?? null,
      value: node.value,
    })),
  );
  const heading = await page
    .locator(".flow-card .caption-strong")
    .evaluateAll((nodes) => nodes.map((node) => node.textContent));
  return { select: selectState, marks, cardHeadings: heading };
}

await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
const opener = page.getByRole("button", { name: rowPattern }).first();
await opener.click();
await page.waitForTimeout(600);

async function popup() {
  const dialog = page.locator("dialog[open]");
  const boxes = await dialog.locator("input").evaluateAll((nodes) =>
    nodes.map((node) => ({
      caption: node.closest("label")?.textContent?.trim() ?? node.getAttribute("aria-label"),
      type: node.getAttribute("type"),
      value: node.type === "checkbox" ? String(node.checked) : node.value,
    })),
  );
  const confirm = dialog.getByRole("button", { name: "확인", exact: true });
  return { boxes, confirmDisabled: await confirm.getAttribute("aria-disabled") };
}

const report = { scene, route, theme, width: Number(width), before: await card(), rail: [] };

report.rail.push({ at: "opened", names: await railRowName() });

if (scene === "align") {
  const select = page.locator('select[name="alignment"]');
  await select.focus();
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(AUTOSAVE_WAIT_MS);
  report.afterAligned = await card();
  report.rail.push({ at: "aligned, no marks", names: await railRowName() });

  for (const entry of spec.split(";").filter(Boolean)) {
    const [letter, centre] = entry.split(":");
    const [x, y] = centre.split(",");
    for (const [axis, figure] of [
      ["X", x],
      ["Y", y],
    ]) {
      const box = page.locator(`input[name="alignMark${letter}${axis}"]`);
      await box.click();
      await page.keyboard.type(figure, { delay: 60 });
    }
    await page.waitForTimeout(AUTOSAVE_WAIT_MS);
    report.rail.push({ at: `after mark ${letter}`, names: await railRowName() });
  }
  report.after = await card();
}

if (scene === "job") {
  await page.getByRole("button", { name: "모의 JobMaker" }).click();
  await page.getByRole("button", { name: "생성하지 않고 열기" }).click();
  await page.waitForURL(/loadings/);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
  report.jobMakerUrl = page.url().replace(BASE, "");
  report.jobMakerButtons = await page
    .locator("button:visible")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? node.textContent?.trim()));
  const adder = page.getByRole("button", { name: "Job 추가", exact: true }).first();
  // A step nobody has rehearsed opens on no Batch, so the Batch is made first,
  // with whatever its popup opens holding.
  if ((await adder.count()) === 0) {
    await page.getByRole("button", { name: "Batch 추가", exact: true }).click();
    await page.waitForTimeout(400);
    report.batchPopup = await popup();
    await page.locator("dialog[open]").getByRole("button", { name: "확인", exact: true }).click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1200);
    report.afterBatchUrl = page.url().replace(BASE, "");
  }
  if ((await adder.count()) === 0) {
    console.log(JSON.stringify({ ...report, error: "no Job 추가 on the page" }, null, 2));
    await browser.close();
    process.exit(2);
  }
  await adder.click();
  await page.waitForTimeout(500);
  report.popupOpened = await popup();
  if (shot !== "-") {
    await page.screenshot({ path: shot, fullPage: false });
    report.shot = shot;
  }
  const dialog = page.locator("dialog[open]");
  const typeInto = async (caption, figure) => {
    const box = dialog.locator("label", { hasText: caption }).locator("input").first();
    await box.click();
    await page.keyboard.type(figure, { delay: 40 });
  };
  await typeInto("길이", "1500");
  await typeInto("폭", "5");
  for (const entry of spec.split(";").filter(Boolean)) {
    const [letter, centre] = entry.split(":");
    const [x, y] = centre.split(",");
    await typeInto(`${letter} x(µm)`, x);
    await typeInto(`${letter} y(µm)`, y);
    report[`after ${letter}`] = (await popup()).confirmDisabled;
  }
} else if (scene === "verdict") {
  await page.getByRole("button", { name: "슬롯 고르기", exact: true }).click();
  await page.waitForTimeout(400);
  const rows = page.locator(".slot-pick-dialog .slot-pick-row-name");
  report.slotRows = await rows.allInnerTexts();
  await rows.nth(Number(spec === "" ? 0 : spec)).click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await page.waitForTimeout(1500);
  const panel = page.locator(".flow-detail-inner .book-card");
  report.verdict = await panel.innerText();
  if (shot !== "-") {
    await panel.locator(".verdict, [role='status'], p").last().scrollIntoViewIfNeeded().catch(() => undefined);
    await page.evaluate(() => {
      const warn = [...document.querySelectorAll(".flow-detail-inner .book-card *")].find((node) =>
        node.textContent?.startsWith("레이아웃이 이 슬롯의"),
      );
      warn?.scrollIntoView({ block: "center" });
    });
    await page.screenshot({ path: shot, fullPage: false });
    report.shot = shot;
  }
} else if (shot !== "-" && scene !== "job") {
  // The select and the card under it, so one shot holds the question and the
  // boxes its answer opens.
  await page.evaluate(() => {
    const select = document.querySelector('select[name="alignment"]');
    select?.scrollIntoView({ block: "start" });
    window.scrollBy(0, -120);
    const pane = select?.closest("[data-scroll], .detail-scroll, main");
    pane?.scrollBy?.(0, -120);
  });
  await page.screenshot({ path: shot, fullPage: false });
  report.shot = shot;
}

report.writes = writes.map((body) => ({ type: body?.type, plannedParams: body?.plannedParams ?? null }));
report.overflow = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));
report.problems = problems;
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(problems.length > 0 ? 1 : 0);
