// Drives the first-use guides the way somebody new meets them, and prints one
// line per claim. Exits 1 when any fails or a page reports an error.
//
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright.mjs beside control-fab> \
//     node .claude/skills/verify-fab-dashboard/fixtures/feature-guide-probe.mjs <part> [shots dir]
//
// On feature-guide-scene.sh. The parts need nothing from each other and can run
// side by side:
//   visits    each page, first visit to second, by keyboard; then a second account
//   suggested 추천 Job made and opened, reloaded, gone back to, and left for another Batch
//   barred    browsers that keep nothing, and a reader already in a box
//   sizes     every card at 1440, 834 and 400, light and dark, Korean and English
import fs from "node:fs";
import path from "node:path";

// Before the import, because playwright.mjs reads it as it loads.
process.env.FAB_VERIFY_GUIDES = "show";
const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const port = process.env.FAB_VERIFY_PORT ?? "8099";
const dir = process.env.FAB_VERIFY_DIR ?? (process.env.FAB_VERIFY_PORT ? `/tmp/fab-verify-${port}` : "/tmp/fab-verify");
const base = `http://127.0.0.1:${port}`;
const part = process.argv[2];
const PARTS = { visits, suggested, barred, sizes };
if (!Object.hasOwn(PARTS, part ?? "")) {
  console.error(`name a part: ${Object.keys(PARTS).join(", ")}`);
  process.exit(2);
}
const shots = process.argv[3] ?? null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const sitePassword = fs.readFileSync(path.join(dir, "credentials"), "utf8").split("\n")[0];

const DESIGNER = { username: "designer_u10", password: "DesignPass_123" };
const ADMIN = { username: "admin_u10", password: "AdminPass_123" };
const PAGES = [
  { route: "/chips", name: "내 공정 안내", first: "레이아웃은 나중에 연결해도 됩니다", cards: 2 },
  { route: "/layouts", name: "내 레이아웃 안내", first: "파일을 고르면 바로 업로드됩니다", cards: 1 },
  { route: "/slots", name: "공정 슬롯 안내", first: "달력에서 날짜를 먼저 확인하세요", cards: 2 },
  { route: "/loadings", name: "모의 JobMaker 안내", first: "Job을 직접 만드시나요?", cards: 2 },
];
const RESULT = "추천 Job이 준비됐습니다";
const MAKE = PAGES[3].first;

const problems = [];
let failed = 0;
function claim(what, got, wanted) {
  const ok = JSON.stringify(got) === JSON.stringify(wanted);
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `: got ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`}`);
}

const browser = await chromium.launch();

async function reader(who, options = {}, prepare = null) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  if (prepare) await context.addInitScript(prepare);
  // A guide that opened and shut before anybody looked is a flash, and `card` would miss it.
  await context.addInitScript(() => {
    window.__guideOpened = false;
    new MutationObserver(() => {
      if (document.querySelector("dialog[open]")) window.__guideOpened = true;
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  });
  await context.request.post(`${base}/api/auth/login`, { data: { password: sitePassword } });
  await signIn(context, who);
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`pageerror ${page.url()} ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console ${page.url()} ${message.text()}`);
  });
  return page;
}

async function signIn(context, who) {
  const answer = await context.request.post(`${base}/api/beta/account/login`, { data: who });
  if (!answer.ok()) throw new Error(`sign in ${who.username}: ${answer.status()}`);
}

/** The open popup's card, after the page has had long enough to have opened one. */
async function card(page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(250);
  const heading = page.locator("dialog[open] h2");
  return (await heading.count()) === 0 ? null : heading.innerText();
}
const go = async (page, route) => {
  await page.goto(base + route);
  return card(page);
};
const focused = (page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    return at === document.body ? "body" : (at?.getAttribute("aria-label") ?? at?.textContent?.trim() ?? null);
  });
const shot = async (page, name) => {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) });
};

// One person, one browser: each page in turn, by keyboard alone.
async function visits() {
  const page = await reader(DESIGNER);
  for (const { route, name, first, cards } of PAGES) {
    const label = route.slice(1);
    claim(`${route} opens its guide on the first visit`, await go(page, route), first);
    await shot(page, `${label}-1`);
    claim(`${route} starts on the press that goes on`, await focused(page), cards === 1 ? "알겠습니다" : "다음");
    if (cards > 1) {
      await page.keyboard.press("Enter");
      claim(`${route} turns to the second card`, (await card(page)) !== first, true);
      claim(`${route} keeps the focus on the same press`, await focused(page), "알겠습니다");
      await shot(page, `${label}-2`);
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      claim(`${route} goes back to the first`, await card(page), first);
      claim(`${route} leaves the focus on 다음`, await focused(page), "다음");
      await page.keyboard.press("Enter");
    }
    await page.keyboard.press("Enter");
    claim(`${route} closes on the last press`, await card(page), null);
    claim(`${route} hands the focus to its ?`, await focused(page), name);
    await shot(page, `${label}-closed`);
    await page.keyboard.press("Enter");
    claim(`${route} opens again from the ?, at the first card`, await card(page), first);
    await page.keyboard.press("Escape");
    claim(`${route} closes on Escape`, await card(page), null);
    claim(`${route} hands the focus back after Escape`, await focused(page), name);
    claim(`${route} stays away on a second visit`, [await go(page, route), await page.evaluate(() => window.__guideOpened)], [null, false]);
  }

  // The site's own links, which mount a page without loading one.
  await go(page, "/");
  await page.getByRole("link", { name: "내 공정", exact: true }).first().click();
  await page.waitForURL(`${base}/chips`);
  claim("a link to a page already read opens nothing", await card(page), null);
  claim("a detail page has no guide", [await go(page, "/chips/2"), await page.locator("[aria-label$=' 안내']").count()], [null, 0]);

  // The next person on the same PC, then the first one again.
  await signIn(page.context(), ADMIN);
  claim("the next account on this browser gets its own first visit", await go(page, "/chips"), PAGES[0].first);
  await page.getByRole("button", { name: "내 공정 안내 · 닫기" }).click();
  claim("the cross closes it", await card(page), null);
  claim("the cross counts as reading", await go(page, "/chips"), null);
  await signIn(page.context(), DESIGNER);
  claim("the first account has still read it", await go(page, "/chips"), null);
}

// 추천 Job, made and opened from the step.
async function suggested() {
  const page = await reader(DESIGNER);
  await go(page, "/loadings");
  await page.keyboard.press("Escape");
  const step = page.getByRole("button", { name: "모의 JobMaker", exact: true });
  async function suggest() {
    await page.goto(`${base}/chips/2`);
    await page.waitForLoadState("networkidle");
    if (!(await step.isVisible())) await page.getByRole("button", { name: /전자빔/ }).first().click();
    await step.click();
    await page.getByRole("button", { name: "생성", exact: true }).click();
    await page.waitForURL(/\/loadings\?batch=/);
  }
  const ask = async (on) => {
    await on.getByRole("button", { name: "모의 JobMaker 안내", exact: true }).click();
    const heading = await card(on);
    await on.keyboard.press("Escape");
    await card(on);
    return heading;
  };
  await suggest();
  claim("a reader who has read the guide is not shown the result card", await card(page), null);
  claim("but the ? on that screen reads the result", await ask(page), RESULT);
  const made = page.url();
  await page.reload();
  claim("a reload does not open it", await card(page), null);
  claim("and its ? is about making one", await ask(page), MAKE);

  await page.evaluate(() => localStorage.clear());
  await suggest();
  claim("an unread reader is shown the result of the Job just made", await card(page), RESULT);
  await shot(page, "suggested-1");
  await page.keyboard.press("Enter");
  claim("one press closes it", await card(page), null);
  await page.goBack();
  await page.waitForLoadState("networkidle");
  await page.goForward();
  claim("a way back opens nothing", await card(page), null);
  claim("and its ? is about making one again", await ask(page), MAKE);
  await page.evaluate(() => localStorage.clear());
  claim("a Batch that is merely there is not one just made", await go(page, made.slice(base.length)), MAKE);
  await page.keyboard.press("Escape");

  await suggest();
  await card(page);
  const batch = page.locator("select").first();
  const other = await batch.evaluate((box) => [...box.options].find((one) => !one.selected)?.value ?? null);
  await batch.selectOption(other);
  await page.waitForURL((url) => url.href !== made && !url.href.endsWith("batch=undefined"));
  await page.waitForTimeout(500);
  claim("another Batch opens nothing", await card(page), null);
  claim("and its ? is about making one", await ask(page), MAKE);
}

// Browsers that keep nothing, and a reader who was quicker than the page.
async function barred() {
  for (const [how, prepare] of [
    ["refuses to write", () => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; }],
    ["has no storage at all", () => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("no", "SecurityError"); } }); }],
  ]) {
    const kept = await reader(DESIGNER, {}, prepare);
    for (const { route, name, first } of PAGES) {
      claim(`${route} opens nothing where the browser ${how}`, await go(kept, route), null);
      await kept.getByRole("button", { name, exact: true }).click();
      claim(`${route} still opens from its ? there`, await card(kept), first);
    }
    await kept.context().close();
  }
  const quick = await reader(DESIGNER, {}, () => {
    document.addEventListener("DOMContentLoaded", () => document.querySelector("main input, main select")?.focus());
  });
  await quick.goto(`${base}/chips`);
  claim("somebody already in a box is left alone", [await card(quick), await quick.evaluate(() => document.activeElement?.tagName)], [null, "INPUT"]);
}

// Every card at the three widths, in both languages and themes.
async function sizes() {
  for (const width of [1440, 834, 400]) {
    for (const colorScheme of ["light", "dark"]) {
      for (const lang of ["ko", "en"]) {
        const sized = await reader(ADMIN, { viewport: { width, height: 900 }, colorScheme });
        await sized.context().addCookies([{ name: "lang", value: lang, url: base }]);
        for (const { route } of PAGES) {
          await go(sized, route);
          for (let at = 1; (await sized.locator("dialog[open]").count()) > 0; at += 1) {
            const over = await sized.evaluate(() => {
              const popup = document.querySelector("dialog[open]");
              return [document.documentElement.scrollWidth - innerWidth, popup.scrollWidth - popup.clientWidth, popup.scrollHeight - popup.clientHeight].map((by) => Math.max(0, by));
            });
            if (over.some((by) => by > 0)) claim(`${route} card ${at} fits at ${width} ${colorScheme} ${lang}`, over, [0, 0, 0]);
            await shot(sized, `${route.slice(1)}-${width}-${colorScheme}-${lang}-${at}`);
            await sized.locator("dialog[open] .record-actions button").last().click();
            await sized.waitForTimeout(120);
          }
        }
        await sized.context().close();
      }
    }
  }
}

await PARTS[part]();
claim("no page reported an error", problems, []);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
