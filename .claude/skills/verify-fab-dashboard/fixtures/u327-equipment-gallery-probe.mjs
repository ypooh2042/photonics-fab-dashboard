// What only a browser can say about /equipment: that every tab is on
// screen, that a press anywhere on a card opens that machine, that the way back
// lands on the machine's tab, that each arrow stands exactly while its
// direction travels, that a wheel and a finger move the row, and that a photo
// already seen is not fetched again.
//
// Usage, after u327-equipment-gallery-scene.sh:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u327-equipment-gallery-probe.mjs [shot dir]
//
// Exits 1 when any check fails.
import fs from "node:fs";
import path from "node:path";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const LIST = `http://127.0.0.1:${PORT}/equipment`;
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const cookies = fs
  .readFileSync(path.join(DIR, "jar.txt"), "utf8")
  .split("\n")
  // curl marks an httpOnly cookie by prefixing its domain field.
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

async function open(width, theme, lang) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, hasTouch: true });
  await context.addCookies([...cookies, { name: "lang", value: lang, domain: "127.0.0.1", path: "/" }]);
  const page = await context.newPage();
  page.problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  return page;
}

const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const stripLeft = (page) => page.evaluate(() => document.querySelector(".equipment-strip").scrollLeft);
const arrows = (page) =>
  page.evaluate(() => [...document.querySelectorAll(".equipment-slider > .shelf-arrow")].map((a) => a.dataset.step));
const settle = (page) => page.waitForTimeout(900);
async function shot(page, name) {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
}

for (const width of [1440, 768, 400]) {
  for (const theme of ["light", "dark"]) {
    for (const lang of ["ko", "en"]) {
      const at = `${width} ${theme} ${lang}`;
      const page = await open(width, theme, lang);
      await page.goto(`${LIST}?tab=etch`, { waitUntil: "networkidle" });
      const tabs = await page.evaluate(() =>
        [...document.querySelectorAll(".equipment-tab")].map((tab) => {
          const box = tab.getBoundingClientRect();
          return { inside: box.left >= 0 && box.right <= innerWidth && tab.scrollWidth <= tab.clientWidth, top: box.top };
        }),
      );
      check(`${at}: nine tabs, all on screen`, tabs.length === 9 && tabs.every((tab) => tab.inside), {
        rows: new Set(tabs.map((tab) => Math.round(tab.top))).size,
      });
      check(`${at}: the list does not overflow`, (await overflow(page)) === 0);
      const photos = await page.evaluate(() =>
        [...document.querySelectorAll(".equipment-card-photo")].map((box) => box.clientHeight / box.clientWidth),
      );
      check(`${at}: every photo box is 8 by 5, whatever the photo`, photos.every((ratio) => Math.abs(ratio - 0.625) < 0.01));
      await shot(page, `list-${width}-${theme}-${lang}`);
      await page.goto(`http://127.0.0.1:${PORT}/equipment/1`, { waitUntil: "networkidle" });
      check(`${at}: the detail does not overflow`, (await overflow(page)) === 0);
      await shot(page, `detail-${width}-${theme}-${lang}`);
      check(`${at}: problems`, page.problems.length === 0, page.problems);
      await page.context().close();
    }
  }
}

for (const width of [1440, 400]) {
  const page = await open(width, "light", "ko");
  await page.goto(`${LIST}?tab=etch`, { waitUntil: "networkidle" });

  // Five places on a card, the arrows' own column left out.
  const spots = { photo: [0.4, 0.12], name: [0.2, 0.5], badges: [0.5, 0.58], facts: [0.5, 0.8], corner: [0.06, 0.97] };
  for (const [spot, [fx, fy]] of Object.entries(spots)) {
    const box = await page.locator(".equipment-card").first().boundingBox();
    const y = box.y + box.height * fy;
    await page.evaluate((top) => scrollTo(0, top), Math.max(0, y - 600));
    const scrolled = await page.evaluate(() => scrollY);
    await page.mouse.move(box.x + box.width * fx, y - scrolled);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForURL(/\/equipment\/1$/, { timeout: 5000 }).catch(() => {});
    check(`${width}: a press on the card's ${spot} opens the machine`, page.url().endsWith("/equipment/1"), page.url());
    if (spot === "photo") {
      await page.goBack();
      await page.waitForURL(/tab=etch/);
      check(`${width}: the browser's back returns to the tab`, page.url().endsWith("?tab=etch"));
    } else {
      await page.getByRole("link", { name: "공정 장비로 돌아가기" }).click();
      await page.waitForURL(/tab=/);
      check(`${width}: the page's own back link returns to the tab`, page.url().endsWith("?tab=etch"));
    }
    await page.waitForSelector(".equipment-card");
    await settle(page);
  }

  check(`${width}: at the start only forward stands`, String(await arrows(page)) === "forward", await arrows(page));
  await page.getByRole("button", { name: "공정 장비 · 다음" }).click();
  await settle(page);
  check(`${width}: in the middle both stand`, String(await arrows(page)) === "back,forward", await arrows(page));
  await shot(page, `arrows-middle-${width}`);
  const aligned = await page.evaluate(() => {
    const card = document.querySelectorAll(".equipment-card")[1].getBoundingClientRect();
    return Math.round(card.left);
  });
  check(`${width}: a press moves one card to the leading edge`, aligned === 24, aligned);
  for (let press = 0; press < 8; press += 1) {
    const forward = page.getByRole("button", { name: "공정 장비 · 다음" });
    if ((await forward.count()) === 0) break;
    await forward.click();
    await settle(page);
  }
  check(`${width}: at the end only back stands`, String(await arrows(page)) === "back", await arrows(page));
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  check(`${width}: focus moved to the arrow that is left`, focused === "공정 장비 · 이전", focused);
  await shot(page, `arrows-end-${width}`);

  await page.locator('.equipment-tab[data-group="cvd"]').click();
  await page.waitForURL(/tab=cvd/);
  await settle(page);
  check(`${width}: another tab opens at its first card`, (await stripLeft(page)) === 0);
  const expected = width === 1440 ? "" : "forward";
  check(`${width}: two machines, arrows only where they overflow`, String(await arrows(page)) === expected, await arrows(page));

  await page.locator('.equipment-tab[data-group="etch"]').click();
  await page.waitForURL(/tab=etch/);
  await settle(page);
  const strip = await page.locator(".equipment-strip").boundingBox();
  const y = Math.min(strip.y + 120, 800);
  await page.mouse.move(strip.x + strip.width / 2, y);
  await page.mouse.wheel(500, 0);
  await settle(page);
  check(`${width}: a sideways wheel moves the row`, (await stripLeft(page)) > 0, await stripLeft(page));

  // Raw CDP touches, because a TouchEvent the page dispatches at itself never
  // reaches the scroller (shelf-scroll.mjs measured the instruments).
  const before = await stripLeft(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", strip.x + strip.width * 0.8);
  for (let step = 1; step <= 12; step += 1) {
    await touch("touchMove", strip.x + strip.width * (0.8 - 0.05 * step));
    await page.waitForTimeout(16);
  }
  await touch("touchEnd", 0);
  await settle(page);
  check(`${width}: a finger moves the row`, (await stripLeft(page)) > before, [before, await stripLeft(page)]);
  check(`${width}: problems`, page.problems.length === 0, page.problems);
  await page.context().close();
}

{
  const page = await open(1440, "light", "ko");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const fetched = [];
  const cached = new Set();
  cdp.on("Network.requestServedFromCache", (e) => cached.add(e.requestId));
  cdp.on("Network.responseReceived", (e) => {
    if (e.response.url.includes("/photo?v="))
      fetched.push({ kept: cached.has(e.requestId) || e.response.fromDiskCache === true });
  });
  await page.goto(`${LIST}?tab=etch`, { waitUntil: "networkidle" });
  const first = fetched.length;
  await page.goto(`${LIST}?tab=cvd`, { waitUntil: "networkidle" });
  await page.goto(`${LIST}?tab=etch`, { waitUntil: "networkidle" });
  const again = fetched.slice(first);
  check("a photo already seen is not fetched again", first > 0 && again.every((photo) => photo.kept), { first, again });

  await page.keyboard.press("Tab");
  await page.locator(".equipment-card a").nth(5).focus();
  await settle(page);
  const card = await page.evaluate(() => {
    const active = document.activeElement.closest(".equipment-card");
    const box = active.getBoundingClientRect();
    return { whole: box.left >= 0 && box.right <= innerWidth, ring: getComputedStyle(active).outlineStyle };
  });
  check("a focused card is brought whole into view and wears the ring", card.whole && card.ring === "solid", card);
  await shot(page, "card-focus-1440");
  await page.locator(".equipment-card").nth(4).hover();
  await page.waitForTimeout(300);
  await shot(page, "card-hover-1440");
  await page.context().close();
}

await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed`);
  process.exit(1);
}
