// THE FLOW LIST'S SORT BUTTONS (unit 326), driven with real clicks: each of
// 만든 날짜순, 수정 날짜순 and 이름순 pressed twice with the row order and the
// address read after every press; a parameter of the oldest flow edited in the
// flow editor and left to autosave, then 수정 날짜순 pressed; a direct load of
// ?sort= with ?tag=; the closed flow's line under its chain; the head's and a
// tag pill's boxes; light and dark at 1440 and 400.
//
// Usage, after `u326-sort-scene.sh`, signed in as its designer:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u326-sort-probe.mjs <shot dir> [edit]
//
// `edit` runs the editor half, which writes; read `chips.updated_at` with
// `control-fab sql` before and after. Prints one JSON verdict and exits 1 on any
// console problem, 4xx or page error.
import fs from "node:fs";
import path from "node:path";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;
const [, , shotDir, mode] = process.argv;
fs.mkdirSync(shotDir, { recursive: true });

const cookies = fs
  .readFileSync(path.join(DIR, "jar.txt"), "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const problems = [];

async function open({ width = 1440, theme = "light", url = "/chips" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) problems.push(`${width}/${theme}: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`${width}/${theme}: ${e}`));
  page.on("response", (res) => {
    if (res.status() >= 400) problems.push(`${width}/${theme}: ${res.status()} ${new URL(res.url()).pathname}`);
  });
  await page.goto(BASE + url, { waitUntil: "networkidle" });
  return { ctx, page };
}

const rows = (page) => page.$$eval(".record-list > .record > .record-name", (els) => els.map((el) => el.textContent));
const buttons = (page) =>
  page.$$eval(".chip-list-head > button", (els) =>
    els.map((el) => ({ text: el.textContent, name: el.getAttribute("aria-label"), pressed: el.getAttribute("aria-pressed") })),
  );
const state = async (page) => ({ rows: await rows(page), url: new URL(page.url()).search, buttons: await buttons(page) });
const sortButton = (page, label) => page.locator(".chip-list-head > button", { hasText: label });

const geometry = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r && { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const head = document.querySelector(".chip-list-head");
    return {
      headChildren: [...(head?.children ?? [])].map((el) => ({ tag: el.tagName.toLowerCase(), ...box(el) })),
      searchBox: box(document.querySelector(".tag-search-box")),
      tagPill: box(document.querySelector(".record-tags .layer-chip")),
      tagPillFont: getComputedStyle(document.querySelector(".record-tags .layer-chip")).font,
      overflow: {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      },
    };
  });

const peekOf = (page, name) =>
  page.evaluate((chip) => {
    const record = [...document.querySelectorAll(".record-list > .record")].find(
      (el) => el.querySelector(".record-name")?.textContent === chip,
    );
    return {
      facts: record?.querySelector(".record-facts")?.textContent,
      peek: record?.querySelector(".spine-peek")?.textContent,
      okInk: record ? getComputedStyle(record.querySelector(".spine-peek > .fact-ok") ?? record).color : null,
      group: record?.querySelector('[role="group"]')?.getAttribute("aria-label"),
    };
  }, name);

const verdict = {};

if (mode === "edit") {
  const { ctx, page } = await open({ url: "/chips/1" });
  await page.getByRole("button", { name: /^2 식각 / }).click();
  await page.waitForTimeout(400);
  const box = page.locator('input[name="durationS"]');
  verdict.editedBox = await box.getAttribute("name");
  await box.click();
  await page.keyboard.type("170", { delay: 60 });
  await page.waitForTimeout(2000);
  await ctx.close();

  const list = await open();
  verdict.beforePress = await state(list.page);
  await sortButton(list.page, "수정 날짜순").click();
  verdict.afterModifiedPress = await state(list.page);
  await list.page.screenshot({ path: path.join(shotDir, "after-edit-modified-desc-1440-light.png"), fullPage: true });
  await list.ctx.close();
} else {
  const { ctx, page } = await open();
  verdict.initial = await state(page);
  verdict.presses = [];
  for (const label of ["만든 날짜순", "수정 날짜순", "이름순"]) {
    for (const time of ["first", "second"]) {
      await sortButton(page, label).click();
      verdict.presses.push({ pressed: `${label} (${time})`, ...(await state(page)) });
    }
  }
  await ctx.close();

  const direct = await open({ url: "/chips?sort=name-desc&tag=ring" });
  verdict.directLoad = {
    box: await direct.page.locator('input[name="tag"]').inputValue(),
    ...(await state(direct.page)),
  };
  await direct.ctx.close();

  verdict.shots = [];
  for (const width of [1440, 400]) {
    for (const theme of ["light", "dark"]) {
      const { ctx: c, page: p } = await open({ width, theme });
      await sortButton(p, "이름순").click();
      const file = path.join(shotDir, `list-${width}-${theme}-name-asc.png`);
      await p.mouse.move(0, 0);
      await p.screenshot({ path: file, fullPage: true });
      verdict.shots.push({ file, rows: await rows(p), geometry: await geometry(p), closed: await peekOf(p, "링 공진기") });
      await c.close();
    }
  }
}

await browser.close();
verdict.problems = problems;
console.log(JSON.stringify(verdict, null, 2));
process.exit(problems.length === 0 ? 0 : 1);
