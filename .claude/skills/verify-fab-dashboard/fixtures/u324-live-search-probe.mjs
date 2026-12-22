// THE FLOW LIST NARROWS AS THE TAG SEARCH IS TYPED INTO (unit 324), driven with
// real keys: one character at a time, an IME composition through CDP, Enter,
// a clear, a direct ?tag= load with scripts off, and a pill press.
//
// Usage, after `u324-tag-scene.sh`, signed in as its designer:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u324-live-search-probe.mjs <shot dir>
//
// Prints one JSON verdict and exits 1 on any console problem, 4xx or page error.
import fs from "node:fs";
import path from "node:path";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;
const [, , shotDir] = process.argv;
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

async function open({ width = 1440, theme = "light", js = true, url = "/chips" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, javaScriptEnabled: js });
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

const names = (page) =>
  page.$$eval(".record-list > .record > .record-name", (els) => els.map((el) => el.textContent));
const state = async (page) => ({
  box: await page.locator('input[name="tag"]').inputValue(),
  rows: await names(page),
  url: new URL(page.url()).search,
  noMatch: await page.getByText("검색 결과 없음", { exact: true }).count(),
});
const overflow = (page) =>
  page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    bodyScrollHeight: document.body.scrollHeight,
  }));
const head = (page) =>
  page.evaluate(() => {
    const box = (sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return r && { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      order: box(".chip-list-head > .chip-list-order"),
      search: box(".tag-search-box"),
      head: box(".chip-list-head"),
      buttonsInHead: document.querySelectorAll(".chip-list-head button").length,
      placeholder: document.querySelector(".tag-search-box")?.getAttribute("placeholder"),
    };
  });

const verdict = {};
const { ctx, page } = await open();
const box = page.getByRole("combobox", { name: "태그 검색", exact: true });
await page.evaluate(() => {
  window.__sameDocument = true;
});

verdict.initial = await state(page);
verdict.head1440 = await head(page);

verdict.perChar = [];
await box.click();
for (const ch of "ring") {
  await page.keyboard.type(ch);
  verdict.perChar.push({ typed: ch, ...(await state(page)) });
}

await page.keyboard.press("Enter");
await page.waitForTimeout(500);
verdict.afterEnter = { ...(await state(page)), sameDocument: await page.evaluate(() => window.__sameDocument === true) };

await page.keyboard.press("Control+a");
await page.keyboard.press("Backspace");
verdict.cleared = await state(page);

const cdp = await ctx.newCDPSession(page);
verdict.ime = [];
for (const text of ["ㄹ", "리", "링"]) {
  await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  verdict.ime.push({ composing: text, ...(await state(page)) });
}
await cdp.send("Input.insertText", { text: "링" });
verdict.ime.push({ committed: "링", ...(await state(page)) });
await page.keyboard.press("Control+a");
await page.keyboard.press("Backspace");

await page.keyboard.type("공진");
verdict.keyboardKorean = await state(page);
await page.keyboard.press("Control+a");
await page.keyboard.press("Backspace");
await page.keyboard.insertText("링 공");
verdict.insertTextKorean = await state(page);
await page.keyboard.press("Control+a");
await page.keyboard.press("Backspace");

await page.getByRole("link", { name: /grating$/ }).click();
await page.waitForTimeout(500);
verdict.pill = { ...(await state(page)), sameDocument: await page.evaluate(() => window.__sameDocument === true) };

await page.reload({ waitUntil: "networkidle" });
verdict.reloadAfterPill = await state(page);
await ctx.close();

const noScript = await open({ js: false, url: "/chips?tag=RING" });
verdict.directLoadNoScript = {
  box: await noScript.page.locator('input[name="tag"]').inputValue(),
  rows: await names(noScript.page),
};
await noScript.ctx.close();

verdict.shots = [];
for (const width of [1440, 400]) {
  for (const theme of ["light", "dark"]) {
    const { ctx: c, page: p } = await open({ width, theme });
    await p.getByRole("combobox", { name: "태그 검색", exact: true }).click();
    await p.keyboard.type("ri");
    const file = path.join(shotDir, `live-${width}-${theme}-typing-ri.png`);
    await p.screenshot({ path: file, fullPage: true });
    verdict.shots.push({ file, rows: await names(p), head: await head(p), overflow: await overflow(p) });
    await c.close();
  }
}

await browser.close();
verdict.problems = problems;
console.log(JSON.stringify(verdict, null, 2));
process.exit(problems.length === 0 ? 0 : 1);
