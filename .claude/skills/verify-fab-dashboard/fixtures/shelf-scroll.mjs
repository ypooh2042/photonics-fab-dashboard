// Whether a press of the layout shelf's arrow pushes a scrollbar onto the page,
// whether the strip it moves still says out loud that it continues, and whether
// a gesture can move it.
//
// No screenshot can answer any of the three. The first figure exists only while
// the travel is running, and the owner saw a bar appear and vanish that no check
// caught; the second is a computed value that reads as nothing at all in an
// image; the third is a finger and a wheel, and a still frame holds neither.
//
// WHAT THIS PROBE WAS WRITTEN FOR, which is a shape that comes back. An
// element's own `overflow` clips its contents and not its own box once that box
// is transformed, so a clip declared on the element a keyframe translates does
// nothing for the travel it was written for. Measured before Unit 72, at 1440
// with five layouts: 11 of 31 sampled frames carried overflow, peaking at 356px,
// which is exactly one card.
//
// Unit 94 took the keyframe away. The shelf is now one scroll container and a
// press changes its `scrollLeft`, so the cards never leave the container's own
// box and there is nothing for the document to grow around. That makes the frame
// sample a regression gate rather than a diagnosis, and it is worth keeping as
// one: any future shape that animates the row instead of scrolling it fails here
// again.
//
// THE SECOND HALF IS THE ONE THIS SHAPE ACTUALLY NEEDS, AND THE DEFECT IT GATES
// NOW ARRIVES BY TWO ROUTES. A strip is the build this surface shipped once and
// was caught by: with nothing on screen saying the row continued, the document
// stayed exactly as wide as the window, the page-wide overflow figure passed,
// the artifact showed a row that happened to end, and `drive reach` found four
// of six nav destinations at zero shown width. That is R7.
//
// The strip used to answer it by drawing its own bar. It does not any more: 밑에
// 가로 스크롤바 아예 안뜨게 해주고 스크롤도 안먹게 해주삼, so the bar is gone and
// the arrows are the whole of what says the row continues. So this probe stopped
// asking for a bar and asks three things instead.
//
// R7 BY THE NEW ROUTE is a strip that overflows with no arrow on screen. Nothing
// then says the row continues and the reader has no way along it at all, which
// is the condemned shape exactly, reached by removing the control rather than by
// hiding the bar.
//
// THE REGRESSION BACK TO THE SHAPE HE ASKED TO LEAVE is `overflow-x` resolving
// to `auto` or `scroll`. That is the one thing no other check in this harness
// would notice, because a user-scrollable strip passes every geometry figure
// here.
//
// THE GESTURES ARE ITEM 3 ITSELF. A wheel and a touch drag are the two a reader
// has, and each has to move the strip by 0.
//
// A GESTURE PROBE THAT REPORTS 0 BEFORE THE CHANGE CANNOT PROVE 0 AFTER IT, so
// two instruments were rejected for reporting 0 on a strip a finger moves.
// Measured on the `overflow-x: auto` build at 1440: a `TouchEvent` the page
// dispatches at itself reports 0, because it never reaches the compositor;
// `Input.synthesizeScrollGesture` with `gestureSourceType: "touch"` reports 0 in
// this headless Chromium; raw CDP `Input.dispatchTouchEvent` reports 758. Only
// the third is an instrument.
//
// Usage, after `control-fab start --build` with an account signed into the jar
// and enough layouts that the row is wider than its column:
//
//   FAB_VERIFY_PORT=8093 FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/shelf-scroll.mjs
//
// Further arguments are the jar, the viewport width, and the accessible name of
// the control to press. It exits 1 on any of its named failures, so it can gate
// a run rather than leaving the verdict in its output.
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

const [, , jarPath = path.join(DIR, "jar.txt"), width = "1440", press = "레이아웃 · 다음", reduce] = process.argv;

const cookies = fs
  .readFileSync(jarPath, "utf8")
  .split("\n")
  // curl marks an httpOnly cookie by prefixing its domain field, and both
  // session cookies here are httpOnly.
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: Number(width), height: 900 },
  // So the touch probe below has a touch surface to dispatch onto. Nothing on
  // this page answers a `pointer` or `hover` media query, so it moves no
  // geometry the rest of this file measures.
  hasTouch: true,
  // The only way to reach that media query here, for the same reason
  // `colorScheme` is the only way to reach dark.
  ...(reduce === "reduce" ? { reducedMotion: "reduce" } : {}),
});
await ctx.addCookies(cookies);
const page = await ctx.newPage();
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));
await page.goto(`${BASE}/layouts`, { waitUntil: "networkidle" });

const rest = await page.evaluate(() => {
  const root = document.documentElement;
  const shelf = document.querySelector(".layout-shelf");
  if (shelf === null) return { documentOverflow: root.scrollWidth - root.clientWidth, visibleArrows: [], shelf: null };
  const style = getComputedStyle(shelf);
  return {
    documentOverflow: root.scrollWidth - root.clientWidth,
    // Whether anything on screen says the row continues, now that it is not a
    // bar. An arrow is in the document exactly while its own direction still
    // travels, so at the leading edge of an overflowing strip there is one.
    visibleArrows: [...document.querySelectorAll(".shelf-arrow")]
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.getAttribute("data-step")),
    shelf: {
      // THE ONE DECLARATION THE OWNER'S LAST TWO ASKS BOTH LAND ON. `hidden` is
      // still a scroll container, so the arrows and the browser's focus reveal
      // keep working and no bar is painted and no gesture reaches it. `auto` or
      // `scroll` here is the strip he asked to leave; `visible` is a shape that
      // went back to animating the row, and it would overflow below as well.
      overflowX: style.overflowX,
      // Reported rather than gated. Over a `hidden` box no bar draws whatever
      // this says, and this harness cannot see a drawn bar on any build: the
      // gutter measures 0px at `thin` and at `none` alike, because headless
      // Chromium paints none. The guarantee is structural and it is `overflowX`
      // that carries it.
      scrollbarWidth: style.scrollbarWidth,
      scrollBehavior: style.scrollBehavior,
      scrollSnapType: style.scrollSnapType,
      // Whether the row is in fact wider than its column, which is what makes
      // the arrows exist at all and so what makes the press below meaningful.
      scrollWidth: shelf.scrollWidth,
      clientWidth: shelf.clientWidth,
    },
  };
});

// Sampled from inside the page rather than over the driver, because a round
// trip takes longer than a frame and can only ever report the end state.
//
// THIS IS ALSO THE ONLY PLACE THE SHELF'S TRAVEL IS MEASURED. `drive motion`
// samples the computed `transform` of everything under `.beta-root`, and a
// strip's travel is a scroll offset rather than a transform, so that verb
// reports this shelf as a thing that does not move: measured at 1440, nine
// moving groups, none of them the shelf, and an empty `presses` because the
// arrow itself never scales. Its `reduce` run then reports zero moving groups,
// which is its pass, and that pass is vacuous here. `framesInFlight` below is
// the figure that is not.
const sampled = await page.evaluate(async (name) => {
  const arrow = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === name);
  if (!arrow) return null;
  const root = document.documentElement;
  const shelf = document.querySelector(".layout-shelf");
  const out = [];
  let running = true;
  const tick = () => {
    out.push({
      over: root.scrollWidth - root.clientWidth,
      // Beside it, so a run that reports no overflow can still show that the
      // press moved something. Zero travel and zero overflow is a dead arrow.
      scrollLeft: Math.round(shelf.scrollLeft),
      at: Math.round(performance.now()),
    });
    if (running) requestAnimationFrame(tick);
  };
  // READ BEFORE THE CLICK AND NOT OFF THE FIRST FRAME. `requestAnimationFrame`
  // schedules for the next frame while the click runs in this task, so an
  // instant scroll has already finished by the time the first sample is taken.
  // Measured under `prefers-reduced-motion: reduce`: travel off the first frame
  // is 0, which reads as a dead arrow, and the shelf had in fact moved a whole
  // card in one frame.
  const before = Math.round(shelf.scrollLeft);
  requestAnimationFrame(tick);
  arrow.click();
  await new Promise((done) => setTimeout(done, 600));
  running = false;
  return { before, out, scrollBehavior: getComputedStyle(shelf).scrollBehavior };
}, press);

// 스크롤도 안먹게 해주삼, measured as two gestures rather than read off a
// declaration. Each resets the strip to its leading edge first, so the travel is
// a signed delta from a known place and a strip already at its end cannot report
// 0 for the wrong reason.
const toStart = async () => {
  await page.evaluate(() => document.querySelector(".layout-shelf")?.scrollTo({ left: 0, behavior: "instant" }));
  await page.waitForTimeout(200);
};
const left = () => page.evaluate(() => Math.round(document.querySelector(".layout-shelf")?.scrollLeft ?? 0));
const box = await page.locator(".layout-shelf").boundingBox();

await toStart();
const wheelBefore = await left();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.wheel(400, 0);
await page.waitForTimeout(500);
const wheelTravel = (await left()) - wheelBefore;

// RAW CDP AND NOT A SYNTHESIZED GESTURE. The header says what each of the two
// rejected instruments measured on a strip a finger moves. Twelve moves of 40px
// with a frame between them is a drag the compositor sees as one, and `touchEnd`
// carries no points because the finger is gone.
await toStart();
const touchBefore = await left();
const cdp = await page.context().newCDPSession(page);
// CLEAR OF THE ARROWS, which cost a round. Both of them float at the slider's
// vertical centre and are absolutely positioned inside `.layout-slider`, so they
// are siblings of the scroller rather than descendants of it. A finger put down
// at `box.width - 40` lands on the forward arrow, and the touch sequence then
// belongs to a scroll chain the strip is not in: measured 0px of travel on the
// `overflow-x: auto` build, which reads exactly like the gesture being dead.
let fingerX = box.x + box.width - 200;
const fingerY = box.y + box.height / 2;
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: fingerX, y: fingerY }] });
for (let step = 0; step < 12; step += 1) {
  fingerX -= 40;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: fingerX, y: fingerY }] });
  await page.waitForTimeout(16);
}
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await page.waitForTimeout(600);
const touchTravel = (await left()) - touchBefore;

await browser.close();

if (sampled === null) {
  console.error(
    `no control named ${press}. The arrows exist only while the row is wider than its column, so upload more layouts or narrow the viewport.`,
  );
  process.exit(3);
}

const frames = sampled.out;
const over = frames.filter((f) => f.over > 0);
const travelled = frames[frames.length - 1].scrollLeft - sampled.before;
// In flight means the offset changed from the frame before, which is the only
// definition that does not count the still frames either side. Zero of them with
// a travel is a jump cut, which is a defect under no media query and the right
// answer under `prefers-reduced-motion: reduce`: the reader asked for less
// animation, not for a pager that does nothing.
const moved = frames.filter((f, i) => i > 0 && f.scrollLeft !== frames[i - 1].scrollLeft);
// Named rather than left to the reader, because an exit code with three causes
// is an exit code nobody can act on.
const failures = [];
if (over.length > 0) failures.push(`${over.length} of ${frames.length} frames carried document overflow`);
if (rest.documentOverflow > 0) failures.push(`the document overflows by ${rest.documentOverflow}px at rest`);
if (rest.shelf === null) failures.push("no .layout-shelf on the page");
else {
  const overflows = rest.shelf.scrollWidth - rest.shelf.clientWidth > 1;
  if (/auto|scroll/.test(rest.shelf.overflowX)) {
    failures.push(`the strip is user-scrollable: overflow-x resolves to ${rest.shelf.overflowX}`);
  }
  if (overflows && rest.visibleArrows.length === 0) {
    failures.push("the strip overflows and no arrow is on screen, so nothing says the row continues");
  }
  if (wheelTravel !== 0) failures.push(`a wheel moved the strip by ${wheelTravel}px`);
  if (touchTravel !== 0) failures.push(`a touch drag moved the strip by ${touchTravel}px`);
  if (travelled === 0) failures.push("the press moved the strip by 0px");
}

console.log(
  JSON.stringify(
    {
      width: Number(width),
      press,
      reduce: reduce === "reduce",
      scrollBehavior: sampled.scrollBehavior,
      rest,
      framesSampled: frames.length,
      framesOverflowing: over.length,
      peakOverflowPx: Math.max(0, ...frames.map((f) => f.over)),
      travelledPx: travelled,
      wheelTravelPx: wheelTravel,
      touchTravelPx: touchTravel,
      framesInFlight: moved.length,
      durationMs: moved.length ? moved[moved.length - 1].at - moved[0].at : 0,
      firstOverflowing: over.slice(0, 5),
      failures,
      problems,
    },
    null,
    1,
  ),
);
process.exit(failures.length > 0 ? 1 : 0);
