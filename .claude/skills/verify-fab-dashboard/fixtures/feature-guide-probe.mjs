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
//   menu      every page reached by the site's own links, wide and narrow, by pointer and by key
//   slips     the page still loading, a session lost on the way, two tabs, a held Enter, a storage that drops writes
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
const PARTS = { visits, suggested, menu, slips, barred, sizes };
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
  { route: "/chips", name: "내 공정 안내", first: "칩마다 공정 순서를 계획하세요", cards: 3 },
  { route: "/layouts", name: "내 레이아웃 안내", first: "레이아웃 디자인 규약을 꼭 지켜 주세요", cards: 3 },
  { route: "/slots", name: "공정 슬롯 안내", first: "예약할 수 있는 공정 날짜를 찾으세요", cards: 2 },
  { route: "/loadings", name: "모의 JobMaker 안내", first: "전자빔 노광을 미리 연습하세요", cards: 2 },
];
const RESULT = "노광 연습용 추천 Job을 확인하세요";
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
      claim(`${route} keeps the focus on the same press`, await focused(page), cards === 2 ? "알겠습니다" : "다음");
      await shot(page, `${label}-2`);
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Enter");
      claim(`${route} goes back to the first`, await card(page), first);
      claim(`${route} leaves the focus on 다음`, await focused(page), "다음");
      await page.keyboard.press("Enter");
      if (cards === 3) {
        await page.keyboard.press("Enter");
        const last = route === "/layouts" ? "정렬 노광에는 정렬 마크를 넣으세요" : "완료한 스텝과 실측값을 기록하세요";
        claim(`${route} reaches the third card`, await card(page), last);
        claim("the last press is focused", await focused(page), "알겠습니다");
        await shot(page, `${label}-3`);
      }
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

// The ordinary first visit, where the focus is still on the link that was pressed.
async function menu() {
  for (const [how, width] of [["pointer", 1440], ["key", 1440], ["pointer", 400]]) {
    const page = await reader(DESIGNER, { viewport: { width, height: 900 } });
    await go(page, "/");
    for (const { route, first } of PAGES.filter((one) => one.route !== "/loadings")) {
      if (width === 400) await page.locator(".global-nav-tray-toggle").click();
      const link = page.locator(`.global-nav a[href="${route}"]:visible, [popover] a[href="${route}"]:visible`);
      if (how === "key") {
        await link.focus();
        await page.keyboard.press("Enter");
      } else await link.click();
      await page.waitForURL(base + route);
      claim(`${route} opens its guide from the bar at ${width} by ${how}`, await card(page), first);
      await page.keyboard.press("Escape");
      await card(page);
    }
    // 모의 JobMaker is not in the bar. A step's own press is the way in, on a
    // width that shows the step's pane without another press.
    if (width === 1440) {
      await page.goto(`${base}/chips/2?step=8`);
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "모의 JobMaker", exact: true }).click();
      await page.getByRole("button", { name: "생성하지 않고 열기", exact: true }).click();
      await page.waitForURL(/\/loadings/);
      claim(`/loadings opens its guide from a step by ${how}`, await card(page), MAKE);
    }
    // A link inside <main>, which goes with the page it was on.
    await page.evaluate(() => localStorage.clear());
    for (const [from, route, first] of [["/", "/chips", PAGES[0].first], ["/slots/notices", "/slots", PAGES[2].first]]) {
      await go(page, from);
      await page.locator(`main a[href="${route}"]`).first().press("Enter");
      await page.waitForURL(base + route);
      claim(`${route} opens its guide from a link in the page at ${from}, at ${width}`, await card(page), first);
    }
    await page.context().close();
  }
}

/** Keeps whatever matches from arriving until the answer is called. */
async function hold(page, what) {
  let release;
  const held = new Promise((done) => (release = done));
  await page.route(what, async (route) => {
    await held;
    await route.continue();
  });
  return async () => {
    release();
    await page.waitForLoadState("load");
    await page.unroute(what);
  };
}

const SCRIPTS = /\/_next\/static\/.*\.js/;
const RECOMMENDATION = "**/api/beta/ebeam-jobs/recommendation";

async function slips() {
  const [chips, , slots] = PAGES;
  const helpOf = (page, name) => page.getByRole("button", { name, exact: true });
  const readHelp = async (page) => {
    await helpOf(page, PAGES[3].name).click();
    const heading = await card(page);
    await page.keyboard.press("Escape");
    await card(page);
    return heading;
  };

  // Somebody who began before the page's script arrived.
  for (const [how, leave] of [
    ["Tab", (page) => page.keyboard.press("Tab")],
    ["a click on nothing", (page) => page.locator("main h1").first().click()],
  ]) {
    const early = await reader(DESIGNER);
    const release = await hold(early, SCRIPTS);
    await early.goto(`${base}/chips`, { waitUntil: "commit" });
    const box = early.locator("main input[name=tag]");
    await box.click();
    await early.keyboard.type("xyz");
    await leave(early);
    const before = await focused(early);
    await release();
    claim(`a reader who typed and left the box by ${how} is left alone`, [await card(early), await focused(early), await box.inputValue()], [null, before, "xyz"]);
    claim("and the next visit has the guide", await go(early, "/chips"), chips.first);
    await early.context().close();
  }

  // 생성, up to the moment the browser leaves for the Batch.
  const step = async (page) => {
    await page.goto(`${base}/chips/2?step=8`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "모의 JobMaker", exact: true }).click();
    await page.getByRole("button", { name: "생성", exact: true }).click();
  };
  const note = (page) => page.evaluate(() => sessionStorage.getItem("fab-suggested-batch"));

  // The session runs out as the Batch is made, and the Batch is opened later.
  const lost = await reader(DESIGNER);
  let made = null;
  await lost.route(RECOMMENDATION, async (route) => {
    const answer = await route.fetch();
    const body = await answer.json();
    if (body.batchId) {
      made = `/loadings?batch=${body.batchId}`;
      await lost.context().clearCookies({ name: "fab_user" });
    }
    await route.fulfill({ response: answer });
  });
  await step(lost);
  await lost.waitForURL(/\/signin/);
  await lost.waitForLoadState("networkidle");
  claim("a lost session leaves the note behind", (await note(lost)) !== null, true);
  await signIn(lost.context(), ADMIN);
  await go(lost, made);
  claim("somebody else cannot open that Batch", problems.splice(0).filter((one) => !one.includes("404")), []);
  await signIn(lost.context(), DESIGNER);
  await go(lost, "/chips/2");
  claim("the Batch opened later is not one just made", await go(lost, made), MAKE);
  await lost.keyboard.press("Escape");
  await card(lost);
  claim("and neither is it from its ?", await readHelp(lost), MAKE);
  await lost.context().close();

  // The Batch's page left and come back to before its script came.
  const shown = (page) => page.locator("main h1").first().waitFor();
  for (const [how, again] of [
    ["a reload", (page) => page.reload({ waitUntil: "commit" })],
    ["a Back and Forward", async (page) => {
      await page.goBack({ waitUntil: "commit" });
      await page.goForward({ waitUntil: "commit" });
    }],
  ]) {
    const early = await reader(DESIGNER);
    let release = null;
    await early.route(RECOMMENDATION, async (route) => {
      const answer = await route.fetch();
      if ((await answer.json()).batchId) release = await hold(early, SCRIPTS);
      await route.fulfill({ response: answer });
    });
    await step(early);
    await early.waitForURL(/\/loadings\?batch=/, { waitUntil: "commit" });
    await shown(early);
    claim("the note is still there before the script is", (await note(early)) !== null, true);
    await again(early);
    await shown(early);
    await release();
    claim(`${how} that beat the script is not a Job just made`, await card(early), MAKE);
    await early.context().close();
  }

  // The same page on a line that takes this long for the document and again for the script.
  const slow = await reader(DESIGNER);
  await slow.route(RECOMMENDATION, async (route) => {
    const answer = await route.fetch();
    if ((await answer.json()).batchId) {
      const late = async (one) => {
        await new Promise((done) => setTimeout(done, 6000));
        await one.continue();
      };
      await slow.route(/\/loadings\?batch=/, late);
      await slow.route(SCRIPTS, late);
    }
    await route.fulfill({ response: answer });
  });
  await step(slow);
  await slow.waitForURL(/\/loadings\?batch=/);
  claim("a slow line still says what was just made", await card(slow), RESULT);
  await slow.context().close();

  // Two tabs of one browser.
  const left = await reader(DESIGNER, {}, () => {
    window.__writes = 0;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(...asked) {
      window.__writes += 1;
      return set.apply(this, asked);
    };
  });
  const right = await left.context().newPage();
  claim("both tabs open the guide", [await go(left, "/chips"), await go(right, "/chips")], [chips.first, chips.first]);
  const writes = await right.evaluate(() => window.__writes);
  await left.keyboard.press("Escape");
  claim("reading it in one closes the other's", [await card(left), await card(right)], [null, null]);
  claim("which moves no focus and writes nothing", [await focused(right), (await right.evaluate(() => window.__writes)) - writes], ["body", 0]);
  if (await card(right)) await right.keyboard.press("Escape");
  await helpOf(right, chips.name).click();
  await left.evaluate(() => localStorage.clear());
  await go(left, "/chips");
  await left.keyboard.press("Escape");
  claim("a guide opened from the ? stays when the other tab reads", [await card(left), await card(right)], [null, chips.first]);
  await left.context().close();

  // One press of Enter, held down.
  const held = await reader(DESIGNER);
  const lean = async () => {
    await held.keyboard.down("Enter");
    await held.waitForTimeout(400);
    for (let at = 0; at < 8; at += 1) {
      await held.keyboard.down("Enter");
      await held.waitForTimeout(60);
    }
    await held.keyboard.up("Enter");
    return card(held);
  };
  await go(held, "/slots");
  const second = await lean();
  claim("a held Enter turns one card", [second === null, second === slots.first], [false, false]);
  claim("held on the last it closes and stays closed", [await lean(), await focused(held)], [null, slots.name]);
  claim("held on the ? it opens the first card and stays there", await lean(), slots.first);
  await held.context().close();

  // A storage that stops keeping what it is given, after a first visit left the guide open.
  const dropping = await reader(DESIGNER);
  await go(dropping, "/chips");
  await dropping.context().addInitScript(() => {
    Storage.prototype.setItem = () => {};
    Storage.prototype.removeItem = () => {};
  });
  claim("a storage that drops writes in silence opens nothing", await go(dropping, "/chips"), null);
  await helpOf(dropping, chips.name).click();
  claim("and its ? still does", await card(dropping), chips.first);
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

// Wait for the local fonts before comparing the press across cards. A missing
// card must fail too, even if there was no dialog to overflow.
async function measure(page, name) {
  const dialog = page.locator("dialog[open]");
  await dialog.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const { over, frame } = await dialog.evaluate((popup) => {
    const box = popup.getBoundingClientRect();
    const next = popup.querySelector(".button-primary").getBoundingClientRect();
    return {
      over: [
        document.documentElement.scrollWidth - innerWidth,
        popup.scrollWidth - popup.clientWidth,
        popup.scrollHeight - popup.clientHeight,
      ].map((by) => Math.max(0, by)),
      frame: [box.height, next.x, next.y, next.width].map(Math.round),
    };
  });
  if (over.some((by) => by > 0)) claim(`${name} fits`, over, [0, 0, 0]);
  await shot(page, name);
  return frame;
}

async function sizes() {
  for (const width of [400, 834, 1440]) {
    for (const colorScheme of ["light", "dark"]) {
      for (const lang of ["ko", "en"]) {
        const label = `${width}-${colorScheme}-${lang}`;
        const sized = await reader(DESIGNER, { viewport: { width, height: 900 }, colorScheme });
        await sized.context().addCookies([{ name: "lang", value: lang, url: base }]);
        for (const { route, cards } of PAGES) {
          await sized.goto(base + route);
          let first;
          for (let at = 1; at <= cards; at += 1) {
            const name = `${route.slice(1)}-${label}-${at}`;
            const frame = await measure(sized, name);
            first ??= frame;
            claim(`${name} keeps the dialog and forward button still`, frame, first);
            await sized.locator("dialog[open] .record-actions button").last().click();
            await sized.waitForTimeout(200);
          }
          claim(`${route} closes after ${cards} cards`, await sized.locator("dialog[open]").count(), 0);
          await shot(sized, `${route.slice(1)}-${label}-closed`);
        }
        // A new reading, made from the actual recommendation in this tab.
        await sized.evaluate(() => localStorage.clear());
        await sized.goto(`${base}/chips/2?step=8`);
        await sized.waitForLoadState("networkidle");
        const detail = sized.getByRole("button", {
          name: lang === "ko" ? "선택한 스텝 열기" : "Open the selected step",
          exact: true,
        });
        if (await detail.isVisible()) await detail.click();
        await sized.getByRole("button", { name: lang === "ko" ? "모의 JobMaker" : "Mock JobMaker", exact: true }).click();
        await sized.getByRole("button", { name: lang === "ko" ? "생성" : "Create", exact: true }).click();
        await sized.waitForURL(/\/loadings\?batch=/);
        claim(`suggested ${label}`, await card(sized), lang === "ko" ? RESULT : "Review your suggested practice Job");
        await measure(sized, `suggested-${label}-1`);
        await sized.context().close();
      }
    }
  }
}

await PARTS[part]();
claim("no page reported an error", problems, []);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
