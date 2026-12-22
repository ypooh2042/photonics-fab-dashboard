import fs from "node:fs";
import path from "node:path";
import { fileIdOf, whyFile404 } from "./file-404.mjs";

// Playwright is not a dependency of this repo. Point FAB_VERIFY_PLAYWRIGHT at a
// playwright-core install, or leave it unset and let normal resolution find one.
const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
let pkg;
try {
  pkg = await import(PW);
} catch {
  console.error(
    "playwright-core not found. It is not a dependency of this repo.\n" +
      "Set FAB_VERIFY_PLAYWRIGHT to the index.js of a playwright-core install, or\n" +
      "run the HTTP half of the harness and report that screenshots were skipped.",
  );
  process.exit(3);
}
const { chromium } = pkg.default ?? pkg; // a named import fails: the package is CommonJS

function cookiesFromJar(jarPath, base) {
  if (!jarPath || !fs.existsSync(jarPath)) return [];
  const { hostname } = new URL(base);
  return fs
    .readFileSync(jarPath, "utf8")
    .split("\n")
    // curl marks an httpOnly cookie by prefixing its domain field, and both
    // session cookies here are httpOnly, so dropping every "#" line drops them all.
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((f) => f.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: hostname, path: cookiePath }));
}

/**
 * Installed on every page before it loads, so a scoped verb and the page agree
 * on what the scope found. `frame` and `fields` both call it.
 *
 * A SCOPE THAT MATCHES NOTHING USED TO FALL THROUGH TO `main` IN SILENCE, which
 * is the half of D343 that is real. Both verbs spelled
 * `(scope ? document.querySelector(scope) : null) ?? document.querySelector("main")`,
 * and `fields` then reported `scope: scope ?? "main"`: the figures were the
 * whole page's and the report named the scope that had missed. A reader cannot
 * tell that from a scope that matched and holds nothing, and the two mean
 * opposite things. One says the ruler was pointed at the wrong element and the
 * other says the element is empty.
 *
 * IT IS AN INIT SCRIPT AND NOT A MODULE FUNCTION because `page.evaluate` runs
 * its callback inside the page, where nothing from this file is in scope. A
 * helper declared out here and called in there is a `ReferenceError` at the
 * first call, which is how the first draft of this fix failed.
 *
 * Measured on a bare page the same round: a modal `<dialog>`'s own controls
 * report `offsetParent === "DIALOG"` and pass `fields`' visibility filter, so
 * neither verb is blind to `showModal()`. A dialog React has not opened yet
 * renders no contents at all, and `count: 0` on a shut one means that and not
 * a hole in the ruler.
 */
const REGION_SCRIPT = `
window.__driveRegion = function (scope) {
  const scoped = scope ? document.querySelector(scope) : null;
  const main = document.querySelector("main");
  const root = scoped || main || document.body;
  return {
    root,
    usedScope: scoped ? scope : (main ? "main" : "body"),
    missedScope: scope && !scoped ? scope : null,
  };
};
`;

async function open(base, jarPath, { theme = "light", width = 1440, reduceMotion = false } = {}) {
  const browser = await chromium.launch();
  // This emulates the reader's SYSTEM preference, which is what the beta surface
  // follows when nobody has chosen a theme. A reader who has chosen one is a
  // `theme=light` or `theme=dark` cookie, so drive that state by adding the
  // cookie to the jar rather than by moving this argument: the two are different
  // states and the whole point of the control is that the cookie wins.
  // prefers-reduced-motion has no such second authority and is only ever here.
  const context = await browser.newContext({
    viewport: { width: Number(width), height: 900 },
    deviceScaleFactor: 2,
    colorScheme: theme === "dark" ? "dark" : "light",
    reducedMotion: reduceMotion ? "reduce" : "no-preference",
  });
  const cookies = cookiesFromJar(jarPath, base);
  if (cookies.length) await context.addCookies(cookies);
  await context.addInitScript({ content: REGION_SCRIPT });
  const page = await context.newPage();
  // Every verb that prints or matches a control's name calls this, so the name
  // a recipe reads off one verb is the name another verb matches on.
  //
  // IT IS textContent PLUS THE SPACES THE ACCESSIBLE NAME ALGORITHM INSERTS,
  // and the difference is not cosmetic. The algorithm appends a space around
  // any node that is not inline, so a rail row built as a block holding the
  // position and a block holding the name computes as `4 전자빔리소그래피 · 300`
  // while its textContent is `4전자빔리소그래피 · 300`. Measured on this repo's
  // flow editor: reading the second form off `drive reach` and feeding it to
  // `drive colors` costs a 30-second timeout whose log says only that it was
  // waiting for the name. getByRole matches the first form.
  await page.addInitScript(() => {
    // The tags whose name comes from a label rather than from what is inside
    // them. `button` is labelable too and is deliberately out: its name is its
    // own contents, which is what the walk below already gives.
    const LABELLED = new Set(["SELECT", "TEXTAREA", "INPUT"]);
    window.__fabName = (el) => {
      const label = el.getAttribute("aria-label");
      if (label !== null) return label.replace(/\s+/g, " ").trim();
      const walk = (node, skip) => {
        if (node === skip) return "";
        if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? "";
        if (node.nodeType !== Node.ELEMENT_NODE) return "";
        if (node.getAttribute("aria-hidden") === "true") return "";
        const style = getComputedStyle(node);
        // The algorithm excludes a subtree the eye cannot reach, and this is
        // the same class of mismatch as the block-boundary space: a
        // visually-hidden child's text is in textContent and is not in the
        // name getByRole matches.
        if (style.display === "none" || style.visibility === "hidden") return "";
        const own = node.getAttribute("aria-label");
        const inner = own !== null ? own : [...node.childNodes].map((child) => walk(child, skip)).join("");
        return style.display === "inline" || style.display === "contents" ? inner : ` ${inner} `;
      };
      const tidy = (text) => text.replace(/\s+/g, " ").trim();
      // A FORM CONTROL IS NAMED BY ITS LABEL AND NEVER BY ITS OWN CONTENTS, and
      // a `<select>`'s contents are its options. Reading them joined every
      // choice into the name of the box that offers them: measured on
      // `/slots/timetables`, where the beam-current box came out as
      // `500 pA 1 nA 2 nA 5 nA 10 nA 20 nA` against the browser's 빔 전류. So
      // no verb here could press, fill or report that box by the name a reader
      // is given, and the surface worked around it rather than the harness --
      // `CustomQuantitiesField.tsx` carries an `aria-label` whose comment says
      // it is there for this name walk.
      //
      // The label's subtree is walked with the control removed, the way the
      // algorithm skips the embedded control, because the box sits inside the
      // `<label>` on this surface rather than beside it. Falling through to
      // `title` and then to a placeholder, and to nothing after that: an
      // unnamed box is a defect to report and the options are not a name.
      if (LABELLED.has(el.tagName)) {
        for (const label of el.labels ?? []) {
          const text = tidy([...label.childNodes].map((child) => walk(child, el)).join(""));
          if (text !== "") return text;
        }
        return tidy(el.getAttribute("title") ?? el.getAttribute("placeholder") ?? "");
      }
      // NO CAP, BECAUSE THE CAP MADE THE LONG NAMES UNDRIVEABLE, WHICH IS THE
      // ONE THING THIS STRING IS FOR. Matching runs through
      // `getByRole(name, exact: true)`, which compares against the browser's
      // whole accessible name, so a name this printer shortened could not be
      // copied into any verb: measured on a photolitho rail row that a recipe
      // had filled, whose name runs past 60 characters and came out ending in a
      // dangling `·`. The old comment claimed the cap let "a recipe copying one
      // get the whole of it", and the cap is exactly what stopped that. A
      // verifier lost a round to it and drove that surface through a
      // hand-written probe instead.
      //
      // Readability was the reason for the cap and it was the smaller reason. A
      // long name is hard to read and a shortened one cannot be pressed.
      return tidy([...el.childNodes].map((child) => walk(child, null)).join(""));
    };
  });
  const problems = [];
  page.on("console", (m) => {
    if (!["error", "warning"].includes(m.type())) return;
    const at = m.location()?.url ?? "";
    // A LAYOUT WHOSE ROW SURVIVED ITS BYTES FAILS EVERY GATE AND IS NOT A
    // DEFECT. The popover asks for `/api/beta/files/<id>`, Chromium logs a
    // console error for any 404 it gets and nothing in the component can stop
    // it, while the figure falls back to a rectangle and the sentences stay
    // right. Measured on the unit 144 run.
    //
    // ONLY THAT CASE, read off this instance's database by `whyFile404`. The
    // route answers a refusal with the same 404, and an exception keyed on the
    // URL alone hid an operator's permission refusal through passing runs until
    // 37d64c9. So a 404 on a live row whose bytes are on disk is a problem, and
    // the line carries why either way. `location()` carries the URL, which the
    // sentence does not.
    const fileId = m.type() === "error" && /status of 404/.test(m.text()) ? fileIdOf(at) : null;
    const verdict = fileId === null ? null : whyFile404(fileId);
    const line = `${m.type()}: ${m.text()}${verdict ? ` [${at}] (${verdict.why})` : ""}`;
    problems.push(verdict?.gone ? `${KNOWN} ${line}` : line);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${String(e)}`));
  return { browser, page, problems, theme };
}

// The marker on a problem that is recorded and does not fail the run, and the
// filter every verb's exit status reads. One prefix rather than a second array,
// so a known problem cannot be printed by a verb and silently missing from the
// verdict of the one beside it.
const KNOWN = "known:";
const failing = (problems) => problems.filter((line) => !line.startsWith(KNOWN));

async function settle(page) {
  await page.waitForTimeout(300);
}

// page.fill throws on a <select>, so a recipe that drove a form holding one
// could only post to the route behind it. The field spec names controls by
// their name attribute and says nothing about their tag, so the tag is read
// here rather than written into every recipe.
async function fillFields(page, spec) {
  for (const [name, value] of Object.entries(spec)) {
    const selector = `[name="${name}"]`;
    const kind = await page
      .locator(selector)
      .first()
      .evaluate((node) => (node.tagName === "INPUT" ? node.type : node.tagName.toLowerCase()));
    if (kind === "select") await page.selectOption(selector, String(value));
    // A checkbox is the metal deposition step's liftoff flag, and page.fill
    // throws on one too. "true" and "1" both read as checked.
    else if (kind === "checkbox") await page.setChecked(selector, value === true || value === "true" || value === "1");
    // A file input is the third control page.fill throws on, and the value is a
    // path on this machine rather than text. Without this the two uploads on
    // this surface could only ever be driven through curl, which proves the
    // route and not the form.
    else if (kind === "file") await page.setInputFiles(selector, String(value));
    // A radio is the fourth, and it is the one that made a whole form
    // undrivable rather than one box: the new-chip form asks 의뢰 여부 as a
    // radio group, so `page.fill` threw and no verb in this harness could
    // complete it. Measured by unit 154, which needed that form and could only
    // reach the route behind it. The value names which member to check, so the
    // selector carries it; a group's members share one name and differ by
    // value, which is why this one arm cannot address the group alone.
    else if (kind === "radio") await page.check(`${selector}[value="${String(value)}"]`);
    else await page.fill(selector, String(value));
  }
}

// What every select on the page is set to, and the option label that value
// renders as, so a picked material can be read back off the page instead of
// only out of the database.
function selectedOptions(page) {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("select[name]")].map((select) => [
        select.name,
        { value: select.value, label: select.selectedOptions[0]?.textContent.trim() ?? null },
      ]),
    ),
  );
}

// Every visible control a reader can press or follow, with the accessible name
// a browser computes beside the text content.
//
// THE TWO DIFFER ON EVERY ICON CONTROL ON THIS SURFACE, and the difference is
// what hides a collision. An icon button's text content is `""`, so two cans
// answering to one `aria-label` print as two blank strings, which reads as two
// nameless controls rather than as one name answering twice. Every collision
// this repository has met is that shape: `SlotControls`, the admin catalog's
// 삭제, the eight cards in `BookingPanel`, and D118's two e-beam windows.
//
// Links are in the set because the pen on a chip row is an anchor rather than a
// button, so a button-only read cannot see it at all and D33's collision is a
// pair of cans beside a pair of pens.
function controlsIn(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], [role="button"]')]
      .filter((el) => el.offsetParent !== null || getComputedStyle(el).position === "fixed")
      .map((el) => ({
        at: el.tagName.toLowerCase() + [...el.classList].map((name) => `.${name}`).join(""),
        name: window.__fabName(el),
        text: (el.textContent ?? "").replace(/\s+/g, " ").trim(),
        href: el.getAttribute("href"),
      })),
  );
}

// One name answering for two controls is a page nothing can drive by name,
// because every role-and-name query takes the first match. Grouped rather than
// counted: which controls share the name is the whole of what a fix has to
// separate, so each group carries the element each match was. A group under the
// empty name is the same defect arriving by the other road, a control with no
// accessible name at all, and it is reported rather than filtered because
// nothing can press one of those either.
/**
 * What the page says, which three verbs ask for and one used to answer.
 *
 * `click` read it inline to prove a confirmation phrase, and `shot` and
 * `buttons` returned geometry and labels with no way to see the words beside
 * them. Both of those are ledger rows (D266, D272) and both were the same
 * missing line, so it is written once here. `main` before `body`, because the
 * beta surface puts its chrome outside `main` and a reader asking what a page
 * says does not mean the nav.
 */
async function pageText(page) {
  return page.evaluate(() => (document.querySelector("main") ?? document.body).innerText.trim());
}

function nameCollisions(controls) {
  const byName = new Map();
  for (const control of controls) {
    if (!byName.has(control.name)) byName.set(control.name, []);
    byName.get(control.name).push(control.at);
  }
  return [...byName].filter(([, at]) => at.length > 1).map(([name, at]) => ({ name, count: at.length, at }));
}

// A control by its accessible name whatever its role, which for an icon control
// is the only handle it has. A button-only query cannot see the pen on a chip
// row, because that one is an anchor: D33 records it as unreachable, and the
// press did not refuse, it waited out its whole timeout and then threw a stack
// trace. Counted per role rather than measured straight away so a name that
// answers for nothing comes back as null and the caller says so.
//
// `menuitem` too, for the rows of a menu a press opened: 내 레이아웃's ⁝ holds
// 노광 시간 계산, 레지스트 타입 변환 and 정렬 마크 추가 as menu items, and a run
// that presses the ⁝ and then a row by name could not reach the row without it.
async function namedControl(page, label) {
  for (const role of ["button", "link", "menuitem"]) {
    const found = page.getByRole(role, { name: label, exact: true });
    if ((await found.count()) > 0) return found.first();
  }
  return null;
}

// How long a press is given before the page is measured. It outlasts the flow
// editor's autosave on purpose. `FlowEditor.tsx`'s AUTOSAVE_AFTER_MS is 800, and
// every verb here used to wait 600, so an edit a press run made inside a dialog
// was measured and screenshotted and then thrown away with the browser: twice
// measured as a row that never moved, and `pagehide`'s sendBeacon does not
// survive Playwright's `browser.close()` either. 600 is under the debounce by
// enough that no run could ever have seen the write.
const PRESS_SETTLE_MS = Number(process.env.FAB_PRESS_SETTLE_MS ?? 1200);

// The comma-separated run of controls every measuring verb here takes last.
//
// It presses by accessible name WHATEVER THE ROLE, because a button-only query
// cannot see an anchor and half this surface's row actions are anchors. Measured
// on `/chips`: `drive audit` given the pen's own name `칩 1 의뢰 · 공정 편집`
// waited out `locator.click: Timeout 30000ms exceeded` and died in a stack
// trace, which is D33's failure arriving again through the seven verbs that were
// never given `namedControl`.
//
// A name that answers for nothing is recorded in `problems` and the run carries
// on, rather than throwing: what the caller then reads is the state a fresh load
// picks, said out loud, instead of a timeout they have to decode.
/**
 * A scope that found nothing is a measurement of the whole page wearing the
 * scope's name, so it goes in `problems` and not in a field nobody reads.
 *
 * Reads the region off either spelling, because `frame` reports it as
 * `usedScope` and `fields` as `scope`, and the first draft of this hardcoded
 * one of the two and printed `these figures are undefined's`.
 */
function raiseMissedScope(problems, report) {
  if (!report.missedScope) return;
  problems.push(
    `no element answers to ${report.missedScope}, so these figures are ${report.usedScope ?? report.scope}'s`,
  );
}

async function pressRun(page, problems, labels) {
  for (const label of labels ? labels.split(",") : []) {
    const control = await namedControl(page, label);
    if (control === null) {
      problems.push(`no button or link answers to ${label}, so what follows is the state a fresh load picks`);
      continue;
    }
    await control.click();
    await page.waitForTimeout(PRESS_SETTLE_MS);
  }
}

const [mode, ...rest] = process.argv.slice(2);

if (mode === "shot") {
  const [url, out, theme, width, jar, clickLabels] = rest.map((a) => (a === "-" ? undefined : a));
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  // A declaration to put on the page before shooting it, which exists so the
  // vertical verdict below can be seen firing rather than trusted. `drive reach`
  // carries the same hook for the same reason. The shape it is for is one
  // declaration: a card made `position: absolute` with no positioned ancestor,
  // which is what scrolled 441px of white past the end of a 44-step flow.
  if (process.env.FAB_SHOT_INJECT_CSS) await page.addStyleTag({ content: process.env.FAB_SHOT_INJECT_CSS });
  // A screen that only exists after a click: a rail row's own step on the flow
  // editor, a form that sits behind its 추가. Without this the only state any
  // theme or width could be shot in was whatever a fresh load picks, which on
  // the flow editor is step 1 and never the step with the most boxes on it.
  await pressRun(page, problems, clickLabels);
  await settle(page);
  // A fullPage screenshot grows to the scrollable area, so a page that overflows
  // its viewport comes out as a wider -- or taller -- image that looks correctly
  // laid out. These figures are the only way to see the overflow in the artifact.
  //
  // THE VERTICAL HALF NEEDED A SECOND HEIGHT TO MEAN ANYTHING, because a page
  // with more content than the viewport scrolls and is not a defect. `body`'s
  // own scroll height is that second figure: it grows with the content, so on a
  // healthy page it equals the document's. Measured across /, /chips,
  // /chips/1, /chips/2, /layouts, /slots and /account,
  // the difference is 0 on all seven, /'s genuinely scrolling 1053 included.
  // On the 44-step flow that D197 was written for it was 441, where a
  // `position: absolute` card with no positioned ancestor had escaped the body's
  // layout and the page scrolled through that much white. So the difference, and
  // not the height, is the verdict, and it is pushed into `problems` because a
  // figure no gate reads is what let that page pass every gate and ship.
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
    bodyScrollHeight: document.body.scrollHeight,
  }));
  if (overflow.scrollHeight > overflow.bodyScrollHeight + 1) {
    problems.push(
      `vertical overflow: the document scrolls ${overflow.scrollHeight}px where its body is ` +
        `${overflow.bodyScrollHeight}px, so ${overflow.scrollHeight - overflow.bodyScrollHeight}px of it is ` +
        `content that left the body's layout`,
    );
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out, fullPage: true });
  // BEFORE THE CLOSE, because the page is gone after it and an await inside the
  // log argument runs there. Measured: `page.evaluate: Target page, context or
  // browser has been closed`, which `node --check` and the test gates cannot
  // see because nothing in them drives the harness.
  const text = await pageText(page);
  await browser.close();
  console.log(JSON.stringify({ out, overflow, text, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "buttons") {
  // Every control on a page under both of its names, and every name two of them
  // share. `labels` is the text form this verb has always printed and is what a
  // recipe counting a row's offered action set reads; `controls` is the pair, so
  // the name another verb matches on can be copied off this one; `collisions` is
  // the reading no text form can give.
  //
  // Its last argument is the comma-separated run of controls to press first
  // that six other verbs here already take, and this verb is the one that most
  // needed it: a name collision inside a modal was unreachable, because the
  // only two dialogs on this surface exist after a press and `collisions` is
  // the verdict a row's naming is driven for. Measured on the slot picker,
  // whose two oxide rows answered to one name.
  const [url, jar, clickLabels] = rest.map((a) => (a === "-" ? undefined : a));
  const { browser, page, problems } = await open(url, jar);
  await page.goto(url, { waitUntil: "networkidle" });
  await pressRun(page, problems, clickLabels);
  const controls = await controlsIn(page);
  const labels = await page.evaluate(() =>
    [...document.querySelectorAll("button")].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim()),
  );
  const text = await pageText(page);
  await browser.close();
  console.log(JSON.stringify({ labels, controls, collisions: nameCollisions(controls), text, problems }, null, 1));
  process.exit(0);
}

if (mode === "click") {
  // click <url> <exact accessible name> <out.png> [jar]
  //
  // A link counts. The pen beside a chip's can carries the same kind of name and
  // is an `<a>`, so a button-only query left it unreachable, which is what D33
  // records, and the failure was a 30 s wait and a stack trace rather than a
  // refusal naming the label.
  const [url, label, out, jar] = rest;
  const { browser, page, problems } = await open(url, jar);
  await page.goto(url, { waitUntil: "networkidle" });
  const before = await page.evaluate(() =>
    [...document.querySelectorAll("button")].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim()),
  );
  const control = await namedControl(page, label);
  if (control === null) {
    const names = (await controlsIn(page)).map((c) => c.name);
    await browser.close();
    console.error(JSON.stringify({ error: "no button or link answers to that accessible name", label, names }, null, 1));
    process.exit(2);
  }
  await control.click();
  await page.waitForTimeout(1200);
  const after = await page.evaluate(() =>
    [...document.querySelectorAll("button")].filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim()),
  );
  const text = await pageText(page);
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  await browser.close();
  console.log(JSON.stringify({ before, after, text, out, problems }, null, 1));
  process.exit(0);
}

if (mode === "form") {
  // Fills inputs by name and clicks a labeled button, so a recipe drives the
  // real form rather than posting to the route behind it.
  const [url, fieldsJson, submitLabel, out, jar, reveal] = rest;
  const { browser, page, problems } = await open(url, jar);
  await page.goto(url, { waitUntil: "networkidle" });
  await fillFields(page, JSON.parse(fieldsJson));
  // Reveals every password before submitting, which is how "a sent password
  // stops being readable" is checked against inputTypes below.
  if (reveal === "reveal") {
    const eyes = page.locator("button.field-reveal");
    for (let i = 0; i < (await eyes.count()); i += 1) await eyes.nth(i).click();
  }
  if (submitLabel) {
    await page.getByRole("button", { name: submitLabel, exact: true }).first().click();
    await page.waitForTimeout(1500);
  }
  const text = await page.evaluate(() => (document.querySelector("main") ?? document.body).innerText.trim());
  const inputTypes = await page.evaluate(() =>
    Object.fromEntries([...document.querySelectorAll("input[name]")].map((i) => [i.name, i.type])),
  );
  const selects = await selectedOptions(page);
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  const url_after = page.url();
  await browser.close();
  console.log(JSON.stringify({ url: url_after, inputTypes, selects, text, out, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "pick") {
  // Attaches a real file to a real file input and presses nothing, which is the
  // whole gesture on a surface where picking is what uploads. `upload` below
  // cannot drive one: its submit label matches no button, and a page with no
  // submit has no busy label for it to wait to come back out of.
  //
  // So this waits on the page instead of on a control. The analyzer takes about
  // 6.6 s on the largest GDS in this lab's history and the refresh that follows
  // is a round trip of its own, so it polls the live region beside the picker
  // until it stops saying the file is in flight, and reports what that region
  // said at the end beside the page's own text.
  const [url, field, filePath, out, jar, say] = rest;
  const region = say && say !== "-" ? say : ".file-chosen";
  const { browser, page, problems } = await open(url, jar);
  await page.goto(url, { waitUntil: "networkidle" });
  await page.setInputFiles(`[name="${field}"]`, filePath);
  const attached = await page.evaluate(
    ([name]) => [...document.querySelector(`input[name="${name}"]`).files].map((f) => [f.name, f.size]),
    [field],
  );
  const inFlight = await page.locator(region).first().innerText();
  await page
    .locator(region)
    .first()
    .evaluate(
      (node, started) =>
        new Promise((done) => {
          const tick = setInterval(() => {
            if (node.innerText !== started || Date.now() > performance.timeOrigin + 90000) {
              clearInterval(tick);
              done();
            }
          }, 200);
        }),
      inFlight,
    )
    .catch(() => {});
  await page.waitForTimeout(2000);
  const said = await page.locator(region).first().innerText();
  const text = await page.evaluate(() => (document.querySelector("main") ?? document.body).innerText.trim());
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  await browser.close();
  console.log(JSON.stringify({ attached, inFlight, said, text, out, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "upload") {
  // Attaches a real file to a real file input and clicks the submit button, so
  // an upload recipe drives the form a designer uses rather than posting to the
  // route behind it. `form` cannot do this: page.fill throws on a file input.
  const [url, field, filePath, submitLabel, out, jar] = rest;
  const { browser, page, problems } = await open(url, jar);
  await page.goto(url, { waitUntil: "networkidle" });
  await page.setInputFiles(`[name="${field}"]`, filePath);
  const attached = await page.evaluate(
    ([name]) => [...document.querySelector(`input[name="${name}"]`).files].map((f) => [f.name, f.size]),
    [field],
  );
  // MEASURED: a form whose file input uploads on its own change event has no
  // submit button to press, and /layouts became one. setInputFiles above
  // has already sent the file there, so an unconditional click waited 30s for a
  // control that does not exist and failed the scene after the upload it was
  // trying to trigger had already happened. Pressing it when it is there keeps
  // every form that does have one working.
  // MEASURED a second time, on the same page: Playwright maps `input type=file`
  // to role `button`, and /layouts names that input `레이아웃 · 올리기`
  // because its own label is an aria-hidden glyph. So the submit lookup finds
  // the file input this verb has just filled, and clicking it fails with
  // `<label class="file-pick icon-btn"> intercepts pointer events`, which is
  // the clipped input's own label doing exactly what it is there for. The
  // scene then died after the upload it was driving had already happened.
  // A file input is never the thing that submits a form, so it is never the
  // control this click is for.
  const submit = page.getByRole("button", { name: submitLabel, exact: true }).first();
  const submitIsTheFileInput =
    (await submit.count()) > 0 &&
    (await submit.evaluate((el) => el instanceof HTMLInputElement && el.type === "file").catch(() => false));
  const submitted = (await submit.count()) > 0 && !submitIsTheFileInput;
  if (submitted) await submit.click();
  // An upload parses a GDS in a sidecar, which is seconds rather than
  // milliseconds, so this waits for the control to come back out of its busy
  // state instead of guessing a delay. With a submit button that is the button
  // returning to its own label; without one it is the file input losing the
  // `disabled` it wears while the parse runs, which is the same fact read off
  // the only control such a form has. Waiting on the absent button instead
  // would spend the whole 90s timeout on every upload.
  await (submitted
    ? page
        .getByRole("button", { name: submitLabel, exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 90000 })
    : page.waitForFunction(
        (name) => {
          const input = document.querySelector(`input[name="${name}"]`);
          return input !== null && !input.disabled;
        },
        field,
        { timeout: 90000 },
      )
  ).catch(() => {});
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => (document.querySelector("main") ?? document.body).innerText.trim());
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  await browser.close();
  console.log(JSON.stringify({ attached, text, out, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "reveal") {
  // Drives the eye on a password field and reports what a person would see.
  // The toggle is found as the button beside the named input rather than by its
  // label, so this also proves the two sit in one control, and the accessible
  // name it reports is the one an assistive technology would read. `buttons`
  // cannot name it at all, because an icon button has no text content.
  const [url, field, typed, out, jar, openLabel] = rest;
  const { browser, page, problems } = await open(url, jar);
  await page.goto(url, { waitUntil: "networkidle" });
  if (openLabel) {
    await page.getByRole("button", { name: openLabel, exact: true }).first().click();
    await page.waitForTimeout(600);
  }

  const input = page.locator(`input[name="${field}"]`);
  const eye = page.locator(`input[name="${field}"] ~ button`);
  await input.click();
  await input.fill(typed);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");

  const read = async () => ({
    type: await input.getAttribute("type"),
    value: await input.inputValue(),
    eyeName: await eye.getAttribute("aria-label"),
    eyePressed: await eye.getAttribute("aria-pressed"),
    ...(await page.evaluate(
      ([name]) => {
        const box = document.querySelector(`input[name="${name}"]`);
        return {
          focused: document.activeElement === box ? name : (document.activeElement?.tagName ?? null),
          selectionStart: box.selectionStart,
          selectionEnd: box.selectionEnd,
          // What the page actually renders, as opposed to the attribute.
          masked: getComputedStyle(box).webkitTextSecurity ?? null,
        };
      },
      [field],
    )),
    url: page.url(),
  });

  const before = await read();
  await eye.click();
  await page.waitForTimeout(200);
  const revealed = await read();
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  await eye.click();
  await page.waitForTimeout(200);
  const hidden = await read();
  await browser.close();
  console.log(JSON.stringify({ before, revealed, hidden, out, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "colors") {
  // An error notice does not exist until something was refused, and a
  // confirmation notice does not exist until the dialog is open, so the buttons
  // are a comma-separated run and the fields are filled between the openers and
  // the submit.
  //
  // `width` is last and optional, so every existing recipe's argument list
  // still means what it did. It is here because without it this verb opened
  // every page at the default width while still writing whatever `out` was
  // called: a refusal shot named 400 came out byte-identical to the one named
  // 1440, and only comparing the two file sizes said so. A notice that only
  // exists after a refusal is exactly the thing most likely to overflow a
  // narrow column, and this was the one verb that could reach it.
  const [url, selectorsJson, clickLabels, out, jar, theme, fieldsJson, width] = rest.map((a) =>
    a === "-" ? undefined : a,
  );
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  const labels = clickLabels ? clickLabels.split(",") : [];
  // WHERE THE FIELDS GET FILLED IS THE CALLER'S TO SAY, WHICH IS D348. The fill
  // used to be fixed at second-to-last: press everything, fill, press the
  // submit. That is the right order for a form behind a 추가 and the wrong one
  // for an edit inside a dialog, because the dialog's own 닫기 comes between the
  // typing and the save. Measured on the admin recipe tab: a run of
  // `pen,도포 단계 1 · 단계 수정,닫기,저장` filled after 닫기 had shut the
  // dialog, so the verb sat out its 30 s on `[name="durationS1"]` and the unit
  // that needed it wrote its own probe instead.
  //
  // `@fill` IS A RESERVED LABEL and the only new spelling. With it, the run
  // presses what is before it, fills, and presses what is after it. Without it
  // the split is second-to-last exactly as before, so every recipe written
  // against this verb still means what it did. A control whose accessible name
  // is literally `@fill` cannot be pressed through this argument; nothing on
  // this surface is, and `drive click` reaches it.
  const FILL_HERE = "@fill";
  const at = labels.indexOf(FILL_HERE);
  const openers = at === -1 ? labels.slice(0, -1) : labels.slice(0, at);
  const afterFill = at === -1 ? labels.slice(-1) : labels.slice(at + 1);
  // THIS WAS THE ONE VERB THAT COULD EDIT INSIDE A DIALOG AND THE ONE WHOSE
  // EDITS NEVER LANDED. It waited 600 ms after the submit, the flow editor
  // autosaves 800 ms after the last keystroke, and `browser.close()` does not
  // deliver `pagehide`'s sendBeacon either, so an edit made here was screenshot
  // and then discarded -- measured twice as a row that never moved. `pressRun`
  // waits PRESS_SETTLE_MS, which outlasts the debounce, and presses by name
  // whatever the role so an anchor opener works.
  for (const label of openers) await pressRun(page, problems, label);
  if (fieldsJson) await fillFields(page, JSON.parse(fieldsJson));
  for (const label of afterFill) await pressRun(page, problems, label);
  const selects = await selectedOptions(page);
  const text = await page.evaluate(() => (document.querySelector("main") ?? document.body).innerText.trim());
  const colors = await page.evaluate((spec) => {
    // CSS `outline`, WHICH NOTHING IN THIS FILE COULD READ AND WHICH THE OWNER
    // MET AS A 27 px BLACK BAND. `drive audit` reported a field called
    // `outline` that held `border-top-color`, so a unit reading this harness
    // could conclude a page had no ring when the ring was the loudest thing on
    // it. The name there is now `border`, and this is the reading.
    //
    // THE NUMBER IS NOT ALWAYS CSS PIXELS AND THAT IS THE WHOLE POINT OF THE
    // EXTRA FIELDS. Chromium resolves `outline-width` and `outline-offset` for
    // an SVG element in that element's own user units. Measured on a bare page
    // on 2026-12-14: a `<g>` inside `viewBox="0 0 44 44"` laid out 600 CSS px
    // wide reports `outlineWidth: "2px"` and paints a 27.3 px ring, 13.64 px
    // per user unit, with the `2px` offset holding it 27 px off the shape. A
    // plain `<div>` on the same page reports and paints the same 2. So the
    // computed string alone is a trap, and `userUnitPx` beside `paintedPx` is
    // what tells a reader which of the two kinds of number they have.
    //
    // `getBoundingClientRect` does not grow by the ring, which is why no other
    // verb here stumbled over it either.
    const outlineOf = (node, style) => {
      const toPx = (value) => {
        const n = Number.parseFloat(value);
        return Number.isFinite(n) ? n : 0;
      };
      // `ownerSVGElement` AND NOT "DOES IT HAVE A CTM", because the outermost
      // `<svg>` has one and is NOT scaled by it: CSS lays that element out, so
      // its own outline is in CSS pixels like any block's. Measured on a bare
      // page on 2026-12-14: an `<svg viewBox="0 0 44 44">` at 440 CSS px
      // reports `getScreenCTM().a` of 10 and paints its `2px` ring 2 px wide.
      // `.loading-split[data-dragging="true"] .loading-canvas` is a live rule
      // of exactly that shape, so getting this wrong would have put a 20 px
      // figure on a 2 px ring.
      const inner = node.ownerSVGElement != null && typeof node.getScreenCTM === "function";
      const ctm = inner ? node.getScreenCTM() : null;
      const userUnitPx = ctm === null ? null : Math.round(ctm.a * 100) / 100;
      // `outline-width` computes to the `medium` keyword's 3px whatever the
      // style is, so a `none` reported as painted pixels is a ring nobody
      // drew. On a mark that read 41.
      const draws = style.outlineStyle !== "none" && style.outlineStyle !== "hidden";
      const scale = draws ? (userUnitPx ?? 1) : 0;
      return {
        width: style.outlineWidth,
        style: style.outlineStyle,
        color: style.outlineColor,
        offset: style.outlineOffset,
        // Null on an HTML element and on an outermost `<svg>`, where the
        // computed string IS CSS pixels. A number here says the two figures
        // above are user units of this element's own viewBox and have to be
        // multiplied to be believed.
        userUnitPx,
        paintedPx: {
          width: Math.round(toPx(style.outlineWidth) * scale * 10) / 10,
          offset: Math.round(toPx(style.outlineOffset) * scale * 10) / 10,
        },
        focusVisible: node.matches(":focus-visible"),
      };
    };
    const read = (selector) => {
      // `@focus ` IS A RESERVED PREFIX, spelled like this verb's own `@fill`.
      // A focus ring is the state most worth reading and the one state a
      // resting cascade never holds: the rule the owner met was
      // `.loading-mark:focus-visible`, so every reading of that selector at
      // rest answered `outline-style: none` truthfully and uselessly.
      //
      // The focus is programmatic, and `focusVisible` beside the figures is
      // what says whether Chromium agreed to treat it as a keyboard arrival.
      // It does once the document has seen a key, and `drive press` is the verb
      // that drives a real one when the flag comes back false.
      const wantsFocus = selector.startsWith("@focus ");
      const query = wantsFocus ? selector.slice("@focus ".length) : selector;
      const node = document.querySelector(query);
      if (!node) return { found: false };
      if (wantsFocus && typeof node.focus === "function") node.focus();
      const style = getComputedStyle(node);
      return {
        found: true,
        focused: wantsFocus ? document.activeElement === node : undefined,
        color: style.color,
        backgroundColor: style.backgroundColor,
        outline: outlineOf(node, style),
        boxShadow: style.boxShadow,
        // The resolved type, because a class naming a token pair that has no
        // rule passes tsc and eslint and renders at the inherited size. Three
        // classes on this surface shipped that way, and a stylesheet diff
        // cannot see it: only the browser says which declaration won.
        // THE FAMILY IS PART OF THIS, and leaving it out filed a debt row
        // against the stylesheet. D288 read a `font` figure with no family as a
        // class that had lost its family, when `--font-sans` was resolving all
        // along and this line simply never asked for it.
        font: `${style.fontWeight} ${style.fontSize}/${style.lineHeight} ${style.fontFamily}`,
        letterSpacing: style.letterSpacing,
        text: node.textContent.trim().slice(0, 60),
      };
    };
    return Object.fromEntries(Object.entries(spec).map(([name, selector]) => [name, read(selector)]));
  }, JSON.parse(selectorsJson));
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  await browser.close();
  console.log(
    JSON.stringify(
      // `clicked` names what was pressed and so leaves `@fill` out: the sentinel
      // is where the typing goes, not a control, and a report listing it as
      // pressed is a report of something that did not happen.
      {
        colors,
        selects,
        text,
        clicked: [...openers, ...afterFill],
        filledBefore: at === -1 ? (labels.at(-1) ?? null) : (labels[at + 1] ?? null),
        url: page.url(),
        out: out ?? null,
        problems,
      },
      null,
      1,
    ),
  );
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "audit") {
  // features/design-review.md lists counts that stand in for ugliness, and
  // every one of them was taken by hand off a screenshot the first time. A
  // number somebody reads off an image is a number the next unit will not take
  // again, which is how a surface accumulates eighty-seven screenshots and no
  // measurements.
  const [url, recordSelector, jar, theme, width, clickLabels] = rest.map((a) => (a === "-" ? undefined : a));
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  await pressRun(page, problems, clickLabels);
  await settle(page);
  const report = await page.evaluate((selector) => {
    const root = document.querySelector(".beta-root") ?? document.body;
    // The token resolved by the browser rather than a hex written in here,
    // because --color-status-danger remaps in dark mode and a literal would
    // find nothing there.
    const probe = document.createElement("span");
    probe.style.color = "var(--color-status-danger)";
    root.appendChild(probe);
    const dangerHue = getComputedStyle(probe).color;
    probe.remove();

    const controls = [...document.querySelectorAll('button, a[class*="button-"], .icon-btn, .rail-btn')].filter(
      (node) => node.offsetParent !== null,
    );
    const label = (node) => window.__fabName(node);

    // WHERE THE DANGER HUE IS, NAMED FOR WHAT WAS ACTUALLY READ. The middle
    // entry was called `outline` and holds `border-top-color`, which is the
    // right property to read -- every ring on this surface is drawn with
    // `border` -- under a name that says a different one. Nothing in this file
    // read CSS `outline` at all, so a unit that took this census for an outline
    // reading could, and did, conclude from `problems: []` that a page carried
    // no ring while the owner was looking at a 27 px black band on it.
    // `drive colors` is where CSS `outline` is read now.
    const carries = (style) =>
      [
        ["fill", style.backgroundColor],
        ["border", style.borderTopColor === style.backgroundColor ? "none" : style.borderTopColor],
        ["text", style.color],
      ].filter(([, value]) => value === dangerHue);

    const danger = controls.flatMap((node) => {
      const style = getComputedStyle(node);
      const hits = carries(style);
      if (hits.length === 0) return [];
      return [{ label: label(node), className: node.className, via: hits.map(([where]) => where) }];
    });

    // Geometry only. Two tones of one prominence are one shape, and the review
    // asks how many shapes share a viewport, not how many colours do.
    const shapeOf = (style) =>
      [style.borderRadius, style.padding, `${style.borderTopWidth} ${style.borderTopStyle}`, style.fontSize].join(
        " | ",
      );
    const shapes = {};
    for (const node of controls) {
      if (node.getBoundingClientRect().top >= window.innerHeight) continue;
      const key = shapeOf(getComputedStyle(node));
      shapes[key] ??= { count: 0, examples: [] };
      shapes[key].count += 1;
      if (shapes[key].examples.length < 3) shapes[key].examples.push(label(node));
    }

    const records = selector ? [...document.querySelectorAll(selector)] : [];
    // A SENTENCE THE PAGE SAYS MORE THAN ONCE, WHATEVER CLASS CARRIES IT. This
    // counted `.notice` alone and so read the admin catalog's repeated empty
    // state as nothing: the sentence is a `<p class="meta">` there, and measured
    // on the seeded instance it stands on that page six times while this field
    // returned `[]`. A blindness in the ruler is the worse half of the defect,
    // because the page at least shows a reader the repetition.
    //
    // Restricted to leaves, so a wrapper is not counted beside the sentence it
    // holds, and the class list of each match is carried out rather than a bare
    // count: a per-record fact line legitimately repeats once per record, and
    // `p.record-facts.meta` beside `p.meta` is what lets the reader tell the two
    // apart. Judging that here would need a rule about which classes are
    // allowed to repeat, and there is no such rule to be had.
    const sentences = [...document.querySelectorAll('.notice, .meta, .empty, .step-sum, [role="status"]')].filter(
      (node) => node.offsetParent !== null && node.children.length === 0,
    );
    const tally = new Map();
    for (const node of sentences) {
      const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text === "") continue;
      if (!tally.has(text)) tally.set(text, []);
      tally.get(text).push(node.tagName.toLowerCase() + [...node.classList].map((name) => `.${name}`).join(""));
    }
    const repeats = [...tally]
      .filter(([, at]) => at.length > 1)
      .map(([text, at]) => ({ text, count: at.length, at: [...new Set(at)] }));

    return {
      page: {
        scrollHeight: document.documentElement.scrollHeight,
        clientHeight: document.documentElement.clientHeight,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      },
      dangerHue,
      dangerCount: danger.length,
      danger,
      shapeCount: Object.keys(shapes).length,
      shapes,
      records: selector
        ? {
            selector,
            count: records.length,
            perRecordPx: records.length
              ? Math.round(document.documentElement.scrollHeight / records.length)
              : null,
          }
        : null,
      repeatedNotices: repeats,
    };
  }, recordSelector ?? null);
  await browser.close();
  console.log(JSON.stringify({ url, theme: theme ?? "light", width: Number(width ?? 1440), ...report, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "rows") {
  // The press-first run the other verbs take, here for the reason `buttons`
  // took it: a record inside a modal is a record this verb could not see, and
  // what one row of the slot picker costs is exactly the question it answers.
  const [url, recordSelector, jar, theme, width, clickLabels] = rest.map((a) =>
    a === "-" ? undefined : a,
  );
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  await pressRun(page, problems, clickLabels);
  await settle(page);
  const report = await page.evaluate((selector) => {
    const median = (values) =>
      values.length === 0 ? null : [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

    const records = [...document.querySelectorAll(selector)].filter((node) => node.offsetParent !== null);
    const measured = records.map((node) => {
      const box = node.getBoundingClientRect();
      const actions = node.querySelector(":scope > .record-controls, :scope > .record-actions");
      // The record's own first piece of text, which is the name a reader scans
      // for. Measured over a Range across its contents rather than over the
      // element, because the element is a block that fills its grid column: its
      // own box ends where the column does, which reports a 12px gap on a row
      // whose last glyph is 300px from the button.
      const named = [...node.children].find(
        (child) =>
          !child.classList.contains("record-actions") &&
          !child.classList.contains("record-controls") &&
          child.textContent.trim() !== "",
      );
      let rects = [];
      if (named) {
        const range = document.createRange();
        range.selectNodeContents(named);
        rects = [...range.getClientRects()];
      }
      const nameEnd = rects.length ? Math.max(...rects.map((r) => r.right)) : null;
      // The same gap measured from the last thing the record says rather than
      // from its name. The two differ by exactly the record's facts, so
      // reporting both says whether the white between a name and its button is
      // empty or is the record's own information.
      const facts = node.querySelector(":scope > .record-facts");
      let factsEnd = null;
      if (facts) {
        const factsRange = document.createRange();
        factsRange.selectNodeContents(facts);
        const factsRects = [...factsRange.getClientRects()];
        if (factsRects.length) factsEnd = Math.max(...factsRects.map((r) => r.right));
      }
      const onOneLine =
        actions && rects.length ? Math.abs(actions.getBoundingClientRect().top - rects[0].top) < rects[0].height : false;
      return {
        label: (named?.textContent ?? "").trim().slice(0, 24),
        heightPx: Math.round(box.height),
        // null rather than a number when the control is not on the name's
        // line, because a gap measured across two lines is not a gap.
        nameToControlPx:
          actions && onOneLine && nameEnd !== null
            ? Math.round(actions.getBoundingClientRect().left - nameEnd)
            : null,
        factsToControlPx:
          actions && onOneLine && factsEnd !== null
            ? Math.round(actions.getBoundingClientRect().left - factsEnd)
            : null,
      };
    });

    const heights = measured.map((m) => m.heightPx);
    const gaps = measured.map((m) => m.nameToControlPx).filter((g) => g !== null);
    const factGaps = measured.map((m) => m.factsToControlPx).filter((g) => g !== null);
    return {
      selector,
      count: measured.length,
      heightPx: { min: Math.min(...heights), median: median(heights), max: Math.max(...heights) },
      nameToControlPx: gaps.length
        ? { min: Math.min(...gaps), median: median(gaps), max: Math.max(...gaps), measured: gaps.length }
        : null,
      factsToControlPx: factGaps.length
        ? {
            min: Math.min(...factGaps),
            median: median(factGaps),
            max: Math.max(...factGaps),
            measured: factGaps.length,
          }
        : null,
      records: measured,
    };
  }, recordSelector);
  await browser.close();
  console.log(JSON.stringify({ url, theme: theme ?? "light", width: Number(width ?? 1440), ...report, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "frame") {
  const [url, controlSelector, jar, theme, width, scopeSelector, clickLabels] = rest.map((a) =>
    a === "-" ? undefined : a,
  );
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  // A region that only exists after a press, which on this surface is the whole
  // right-hand pane of the flow editor: the step a fresh load picks is the one
  // every run of this verb could measure, and no run could reach the pane of the
  // step that holds the most boxes. `shot`, `fields`, `motion`, `colors`,
  // `audit`, `rows`, `buttons`, `reach` and `surfaces` all take this argument
  // last, and this verb is where the role-blind press was fixed first.
  await pressRun(page, problems, clickLabels);
  await settle(page);
  const report = await page.evaluate(({ selector, scope }) => {
    // The extent of everything a reader can actually see, not the box that
    // holds it. A 980px column with 212px of ink in it reports 980 by any
    // measurement of the container, which is the number that let a ribbon pass.
    // Text goes through a Range because a block element's box fills its column
    // whatever the glyphs inside it do.
    function inkExtent(root) {
      let left = Infinity;
      let right = -Infinity;
      const push = (rect) => {
        if (rect.width <= 0 || rect.height <= 0) return;
        left = Math.min(left, rect.left);
        right = Math.max(right, rect.right);
      };
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.textContent.trim() === "") continue;
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) push(rect);
      }
      for (const node of root.querySelectorAll("input, select, textarea, button, svg, img, canvas, hr, table")) {
        if (node.offsetParent === null && node.tagName !== "SVG") continue;
        push(node.getBoundingClientRect());
      }
      return Number.isFinite(left) ? { left: Math.round(left), right: Math.round(right), px: Math.round(right - left) } : null;
    }

    const { root: main, usedScope, missedScope } = window.__driveRegion(scope);
    const viewportPx = document.documentElement.clientWidth;
    const ink = inkExtent(main);

    // Each section of the page with the box it was given and the ink inside it,
    // because one wide section can hide a narrow one in a page-level number.
    const blocks = [...main.children].map((node) => {
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const inner = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return {
        tag: node.tagName.toLowerCase(),
        className: node.className || null,
        boxPx: Math.round(box.width),
        contentBoxPx: Math.round(inner),
        ink: inkExtent(node),
      };
    });

    // The strips a reader crosses before the first thing they came for. Width is
    // measured against the band's own container, not the viewport: the flow
    // editor's rail header is 340px wide and is still a strip the reader crosses
    // before the first step, which a full-bleed test counts as nothing.
    const firstContent = document.querySelector(
      ".record, .record-row, .record-card, .field, .step-row, .flow-card, .utility-card, table",
    );
    const contentTop = firstContent ? firstContent.getBoundingClientRect().top : Infinity;
    // A heading or a paragraph that happens to fill its column is text, not a
    // strip of chrome, and counting it made a page's own title a band.
    const PROSE = new Set(["H1", "H2", "H3", "H4", "H5", "H6", "P", "LI", "SPAN", "LABEL", "A"]);
    const bands = [...document.querySelectorAll("body *")]
      .filter((node) => {
        if (PROSE.has(node.tagName)) return false;
        const box = node.getBoundingClientRect();
        const hostPx = node.parentElement?.getBoundingClientRect().width ?? viewportPx;
        // 240px because a strip narrower than that is a control inside a band,
        // not a band: a 67px link alone in its own flex cell fills 100% of that
        // cell and counted as one before this floor.
        if (box.width < 240 || box.width < hostPx * 0.9 || box.height === 0 || box.height > 140) return false;
        if (box.top >= contentTop) return false;
        return ![...node.children].some(
          (child) => child.getBoundingClientRect().width >= box.width * 0.9 && child.getBoundingClientRect().height > 0,
        );
      })
      .map((node) => ({
        tag: node.tagName.toLowerCase(),
        className: node.className || null,
        widthPx: Math.round(node.getBoundingClientRect().width),
        heightPx: Math.round(node.getBoundingClientRect().height),
        topPx: Math.round(node.getBoundingClientRect().top),
      }));

    // The x every control in a list starts at. One value means the list has a
    // vertical rhythm; a spread means a sawtooth, which no per-row measurement
    // can see.
    //
    // Grouped by the list each control is in, because a page of several lists
    // has no one right x: eight catalogs each align their own controls and the
    // page-wide spread of those eight says nothing about any of them. The
    // number that matters is how many x values one list has.
    const controls = selector ? [...document.querySelectorAll(selector)].filter((n) => n.offsetParent !== null) : [];
    const xs = controls.map((node) => Math.round(node.getBoundingClientRect().left));
    const spread = (values) => {
      if (values.length === 0) return null;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      return {
        count: values.length,
        distinctX: [...new Set(values)].length,
        stdDevPx:
          values.length > 1
            ? Math.round(Math.sqrt(values.reduce((a, x) => a + (x - mean) ** 2, 0) / values.length) * 10) / 10
            : 0,
      };
    };
    const byList = new Map();
    for (const [index, node] of controls.entries()) {
      const list = node.closest(".record-list") ?? node.closest("main") ?? document.body;
      if (!byList.has(list)) byList.set(list, []);
      byList.get(list).push(xs[index]);
    }
    const perList = [...byList.values()].map(spread);

    return {
      usedScope,
      missedScope,
      viewportPx,
      ink,
      inkShareOfViewport: ink ? Math.round((ink.px / viewportPx) * 100) : null,
      blocks,
      bandCount: bands.length,
      bands,
      controls: selector
        ? {
            selector,
            page: spread(xs),
            x: xs,
            lists: perList.length,
            // The one number the sawtooth lives in: a list whose controls share
            // an x reports 1, and a list that zigzags reports one per record.
            worstDistinctXInOneList: perList.reduce((worst, list) => Math.max(worst, list.distinctX), 0),
            perList,
          }
        : null,
    };
  }, { selector: controlSelector ?? null, scope: scopeSelector ?? null });
  await browser.close();
  raiseMissedScope(problems, report);
  console.log(
    JSON.stringify(
      {
        url,
        theme: theme ?? "light",
        width: Number(width ?? 1440),
        scope: scopeSelector ?? null,
        pressed: clickLabels ? clickLabels.split(",") : [],
        ...report,
        problems,
      },
      null,
      1,
    ),
  );
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "fields") {
  const [url, scopeSelector, jar, theme, width, samplesJson, clickLabels] = rest.map((a) =>
    a === "-" ? undefined : a,
  );
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  // The flow editor's boxes are the selected step's, so reaching a second step
  // type means pressing its rail row. Nothing here submits anything.
  await pressRun(page, problems, clickLabels);
  await settle(page);
  const report = await page.evaluate(({ scope, samples }) => {
    // The value's width in the control's own font, which is the only version of
    // this number that can be compared to the box. A character count cannot:
    // `120` and `피라냐` are both three characters and 25px apart.
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    function textPx(text, style) {
      ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const spacing = parseFloat(style.letterSpacing);
      ctx.letterSpacing = Number.isFinite(spacing) ? style.letterSpacing : "0px";
      let px = ctx.measureText(text).width;
      // Chrome honours ctx.letterSpacing; a build that does not leaves the
      // tracking out, so it is added back by hand rather than silently lost.
      if (ctx.letterSpacing !== style.letterSpacing && Number.isFinite(spacing)) px += spacing * text.length;
      return Math.round(px);
    }

    const { root, usedScope, missedScope } = window.__driveRegion(scope);
    // A radio is skipped for the same reason a checkbox is, and it was not
    // until a unit put a radio group on the chip form: the control draws a
    // 13px dot and the value a reader compares it to is the label beside it,
    // so this reported a 13px box holding a 111px value and flagged it
    // `clipped`. lib/beta/field-width.ts already states the rule, that a
    // control with no box of its own is one this cannot size.
    const controls = [...root.querySelectorAll("input, select, textarea")].filter(
      (node) =>
        node.offsetParent !== null &&
        node.type !== "hidden" &&
        node.type !== "checkbox" &&
        node.type !== "radio",
    );

    const measured = controls.map((node) => {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      const chromePx = Math.round(
        parseFloat(style.paddingLeft) +
          parseFloat(style.paddingRight) +
          parseFloat(style.borderLeftWidth) +
          parseFloat(style.borderRightWidth),
      );
      // Three sources, in the order of how much they are worth. A caller who
      // knows the field's domain says so; a select's widest value is its widest
      // option, which needs nobody's opinion; anything else falls back to what
      // the box currently holds, and reports which it used so a null is visible
      // rather than read as a zero.
      const given = samples[node.name];
      const options = node.tagName === "SELECT" ? [...node.options].map((o) => o.textContent.trim()) : [];
      const widest = options.reduce((best, text) => (textPx(text, style) > textPx(best, style) ? text : best), "");
      const source = given !== undefined ? "given" : options.length ? "options" : node.value ? "value" : null;
      const value = given !== undefined ? given : options.length ? widest : node.value || null;
      const valuePx = value === null ? null : textPx(value, style);
      // A number spinner, a date picker and a select's own arrow all sit inside
      // the padding box, so the room a value actually gets is smaller than box
      // minus chrome by the widget's width. Measured in Chromium: 24px for the
      // input widgets, 21px for the select arrow, the latter by subtracting a
      // content-sized select's widest option and its chrome from its own box,
      // over the eight catalog boxes on the flow editor.
      //
      // Counting the arrow as nothing is what let a 152px requirement-set box
      // report 20px of slack while `KANC e-beam` was visibly cut off in the
      // screenshot taken the same minute.
      const widgetPx = node.tagName === "SELECT"
        ? 21
        : ["number", "date", "time", "datetime-local", "month", "week"].includes(node.type)
          ? 24
          : 0;
      const roomPx = Math.round(box.width) - chromePx - widgetPx;
      const label = node.closest("label")?.querySelector(":scope > span")?.textContent.trim() ?? null;
      // A textarea wraps, so its value is never cut off and a width under the
      // value's is not a defect: what the number means there is how many lines
      // the widest realistic value takes. An input and a select truncate, so for
      // those the same arithmetic is the defect this measurement exists for.
      const wraps = node.tagName === "TEXTAREA";
      // A SELECT SIZED FROM ITS OWN OPTIONS CANNOT HAVE A SLACK, and reporting
      // one was reporting an artifact as a measurement. The box grows to its
      // widest option, so `roomPx - valuePx` is structurally nothing: measured
      // over the catalog boxes on the flow editor it came out 0 everywhere and
      // -1 once. A unit then read 10px of that noise as a width budget and left
      // D243 standing on it.
      //
      // The arithmetic is not thrown away, it is renamed. `optionFitPx` keeps it
      // where the reader can see a real clipping -- an author-set width under
      // the widest option gives a figure tens of pixels negative, not one --
      // while `slackPx` stays null so it never reaches the page-level min,
      // median, max, `worst` or `clipped`. Pass the field a `samples` entry and
      // the slack comes back, because then the value is the domain's rather
      // than the box's own contents.
      const optionSized = source === "options";
      return {
        name: node.name || null,
        tag: node.tagName.toLowerCase(),
        type: node.tagName === "INPUT" ? node.type : null,
        label,
        className: node.className || null,
        boxPx: Math.round(box.width),
        chromePx,
        widgetPx,
        roomPx,
        widestValue: value,
        widestValueFrom: source,
        valuePx,
        // What the field spends on nothing. The headline number: a box holding
        // three digits of seconds across half a content column reports ~400.
        slackPx: valuePx === null || wraps || optionSized ? null : roomPx - valuePx,
        optionFitPx: optionSized && valuePx !== null ? roomPx - valuePx : null,
        // How many times the value's own width the field takes. 1 is snug, 2 is
        // comfortable, 6 is the defect.
        timesValue: valuePx && !wraps && !optionSized ? Math.round((roomPx / valuePx) * 10) / 10 : null,
        linesAtWidest: wraps && valuePx ? Math.ceil(valuePx / roomPx) : null,
      };
    });

    const rated = measured.filter((m) => m.slackPx !== null);
    const slacks = rated.map((m) => m.slackPx).sort((a, b) => a - b);
    const labelFor = (m) => m.label ?? m.name ?? m.tag;
    return {
      scope: usedScope,
      missedScope,
      count: measured.length,
      rated: rated.length,
      slackPx: slacks.length
        ? { min: slacks[0], median: slacks[Math.floor(slacks.length / 2)], max: slacks[slacks.length - 1] }
        : null,
      totalSlackPx: slacks.reduce((a, b) => a + b, 0),
      worst: rated
        .slice()
        .sort((a, b) => b.slackPx - a.slackPx)
        .slice(0, 3)
        .map((m) => `${labelFor(m)}: ${m.boxPx}px box for ${m.valuePx}px of "${m.widestValue}" (slack ${m.slackPx})`),
      // A field narrower than the widest value it has to hold, which is the
      // failure the other direction and the one this measurement can create.
      clipped: rated.filter((m) => m.slackPx < 0).map((m) => `${labelFor(m)}: ${m.slackPx}`),
      // The selects whose box is their own widest option. Read as a list rather
      // than folded into the figures above, for the reason beside `optionFitPx`:
      // a figure near zero here is the box doing its job and a figure tens of
      // pixels negative is an author-set width cutting a choice off.
      optionSizedSelects: measured
        .filter((m) => m.optionFitPx !== null)
        .map((m) => `${labelFor(m)}: ${m.boxPx}px box, widest option ${m.valuePx}px, fit ${m.optionFitPx}`),
      fields: measured,
    };
  }, { scope: scopeSelector ?? null, samples: samplesJson ? JSON.parse(samplesJson) : {} });
  await browser.close();
  raiseMissedScope(problems, report);
  console.log(JSON.stringify({ url, theme: theme ?? "light", width: Number(width ?? 1440), ...report, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "motion") {
  const [url, pressLabels, jar, theme, width, reduce, clickLabels] = rest.map((a) => (a === "-" ? undefined : a));
  const reduceMotion = reduce === "reduce";
  const { browser, page, problems } = await open(url, jar, { theme, width, reduceMotion });
  await page.goto(url, { waitUntil: "networkidle" });
  await pressRun(page, problems, clickLabels);
  await settle(page);

  // Everything whose resting cascade says it will move. This is the half a
  // stylesheet diff cannot answer, because an inherited `transition: all`
  // declares itself nowhere near the element it ends up animating, and because
  // a rule that lost the cascade reads exactly like one that won.
  const moving = await page.evaluate(() => {
    const groups = new Map();
    for (const node of document.querySelectorAll(".beta-root, .beta-root *")) {
      const style = getComputedStyle(node);
      const properties = style.transitionProperty.split(",").map((p) => p.trim());
      const durations = style.transitionDuration.split(",").map((d) => parseFloat(d) || 0);
      const moves = properties
        .map((property, index) => ({ property, ms: Math.round((durations[index % durations.length] ?? 0) * 1000) }))
        .filter((entry) => entry.ms > 0)
        .map((entry) => `${entry.property} ${entry.ms}ms`);
      const animates =
        style.animationName !== "none" && parseFloat(style.animationDuration) > 0 ? style.animationName : null;
      if (moves.length === 0 && animates === null) continue;
      const classes = (node.getAttribute("class") ?? "").trim().split(/\s+/).filter(Boolean);
      const key = [node.tagName.toLowerCase(), ...classes].join(".");
      const seen = groups.get(key);
      if (seen) {
        seen.count += 1;
        continue;
      }
      groups.set(key, { selector: key, count: 1, transitions: moves, easing: style.transitionTimingFunction, animates });
    }
    return [...groups.values()].sort((a, b) => b.count - a.count);
  });

  // A press is a real mousedown and mouseup, so without this the probe would
  // also save the step, duplicate it and archive the chip, and every press after
  // the first would be measured on a page the probe itself had changed. A capture
  // listener on the document outranks React's own on the root container.
  await page.evaluate(() => {
    document.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      },
      true,
    );
  });

  const presses = [];
  for (const label of pressLabels ? pressLabels.split(",") : []) {
    // Resolved rather than `or`ed, because a page with sixteen 제공 중단 buttons
    // makes `.or(...).first()` ambiguous and it times out looking at a label that
    // is plainly there.
    const asButton = page.getByRole("button", { name: label, exact: true });
    const target = ((await asButton.count()) > 0 ? asButton : page.getByRole("link", { name: label, exact: true })).first();
    await target.scrollIntoViewIfNeeded();
    // Sampled frame by frame inside the page. A round trip through the driver
    // takes longer than the transition it would be trying to catch, so reading
    // the computed style from out here can only ever report the end state, which
    // is the one thing a still screenshot already shows.
    await target.evaluate((node, traceMs) => {
      const scaleNow = () => {
        const value = getComputedStyle(node).transform;
        return value === "none" ? 1 : Math.round(new DOMMatrixReadOnly(value).a * 100000) / 100000;
      };
      const trace = { rest: scaleNow(), down: [], up: [] };
      let phase = null;
      let t0 = 0;
      const tick = () => {
        if (phase === null) return;
        trace[phase].push({ atMs: Math.round(performance.now() - t0), scale: scaleNow() });
        if (performance.now() - t0 < traceMs) requestAnimationFrame(tick);
      };
      const begin = (name) => () => {
        phase = name;
        t0 = performance.now();
        requestAnimationFrame(tick);
      };
      node.addEventListener("pointerdown", begin("down"));
      node.addEventListener("pointerup", begin("up"));
      node.__motionTrace = trace;
    }, 500);
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(520);
    await page.mouse.up();
    await page.waitForTimeout(620);
    presses.push(
      await target.evaluate(
        (node, { label: name, boxPx }) => {
          const trace = node.__motionTrace;
          const compact = (samples) => samples.map((s) => `${s.atMs}:${s.scale}`).join(" ");
          const low = trace.down.reduce((min, s) => Math.min(min, s.scale), trace.rest);
          // The first frame that has arrived, which is what a duration buys: a
          // transition is visible only in the frames between the two end states.
          const reachedLowAt = trace.down.find((s) => s.scale <= low + 0.00001)?.atMs ?? null;
          const backAt = trace.up.find((s) => s.scale >= trace.rest - 0.00001)?.atMs ?? null;
          return {
            label: name,
            className: node.getAttribute("class"),
            restScale: trace.rest,
            pressedScale: low,
            // What a finger actually sees, since the same scale on a 70px pill
            // and a 300px row are two different movements.
            movedPx: Math.round(boxPx * (1 - low) * 100) / 100,
            pressInMs: reachedLowAt,
            settleMs: backAt,
            // How many frames were neither at rest nor pressed. Zero is a jump
            // cut, which is what this surface shipped before any of this.
            framesInFlight: trace.down.filter((s) => s.scale < trace.rest - 0.00001 && s.scale > low + 0.00001).length,
            transition: getComputedStyle(node).transition,
            down: compact(trace.down),
            up: compact(trace.up),
          };
        },
        { label, boxPx: box.width },
      ),
    );
  }

  await browser.close();
  console.log(
    JSON.stringify(
      {
        url,
        theme: theme ?? "light",
        width: Number(width ?? 1440),
        reducedMotion: reduceMotion,
        movingGroups: moving.length,
        moving,
        // `all` is the classic way a surface starts animating things nobody
        // chose, so it is called out rather than left to be read off the list.
        usesAll: moving.filter((group) => group.transitions.some((t) => t.startsWith("all "))).map((g) => g.selector),
        presses,
        problems,
      },
      null,
      1,
    ),
  );
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "reach") {
  // Whether every destination in a region can be seen and can be got to with
  // the keyboard. Both halves exist because a screenshot answers neither: a
  // link scrolled out of an `overflow-x: auto` strip leaves the document's own
  // width correct, so `shot`'s overflow check passes and the artifact shows a
  // bar that happens to end, and a tray that opens only under a pointer looks
  // identical in a still image to one that opens under a key.
  const [url, scope, jar, theme, width, openByKey, clickLabels] = rest.map((a) => (a === "-" ? undefined : a));
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  // A REGION THAT ONLY EXISTS AFTER A PRESS, which is the same argument the
  // eight measuring verbs here take last and the one this verb went without
  // longest. `openByKey` is NOT it, and reading the signature is how a reader
  // concludes otherwise: that argument presses Enter once, on the way past, when
  // the tab walk below reaches a stop of that name, and then reads the
  // popover, details and dialog state and the path back out. It cannot build the
  // region the walk is supposed to cross. So the slot picker's own open control,
  // which exists only after a rail row is pressed, could not be walked at all.
  await pressRun(page, problems, clickLabels);
  // A declaration to put on the page before measuring it, which exists so this
  // verb's own verdict can be tested rather than trusted. The verdict below
  // treats a sideways scroller as a way through only when it draws a bar or a
  // control was proven to move it, and a gate nobody has seen fire is not a
  // gate: injecting `scrollbar-width: none` onto a strip, and again with its
  // arrows hidden, is how a run proves this one still condemns the shape it was
  // written for.
  if (process.env.FAB_REACH_INJECT_CSS) await page.addStyleTag({ content: process.env.FAB_REACH_INJECT_CSS });
  await settle(page);

  const region = scope ?? ".global-nav";

  // WHICH SIDEWAYS SCROLLERS ARE DRIVEN BY A CONTROL, proven by pressing one
  // rather than by reading an attribute. The way-through clause below treats a
  // driven scroller as it treats one that draws a bar, and a verdict that
  // trusted the markup would pass a page whose arrow is wired to nothing.
  //
  // A candidate is any element whose `aria-controls` names a sideways-
  // overflowing scroll container, and which a keyboard reader could actually
  // reach and press: visible, not `disabled`, not inside `[inert]` or
  // `aria-hidden="true"`, and in the tab order. The press is a real `Enter`
  // through the keyboard rather than a click, because what is being proven is a
  // keyboard way through.
  //
  // Nothing else in this repository carries `aria-controls`, so on every page
  // but /layouts this pass finds no candidates and costs the verdict
  // nothing.
  const DRIVEN = "data-fab-driven";
  const INVOKER = "data-fab-invoker";
  const countTargets = () =>
    page.evaluate(
      (selector) =>
        [...(document.querySelector(selector)?.querySelectorAll("a[href], button") ?? [])].filter(
          (node) => node.offsetParent !== null || getComputedStyle(node).position === "fixed",
        ).length,
      region,
    );
  // The arrows on this surface appear and disappear with the reach state, so a
  // press that travels can change the very set the geometry below is taken over.
  // Counted on both sides of the pass and reported, rather than assumed away.
  const targetsBeforePass = await countTargets();
  const candidates = await page.evaluate(() => {
    const out = [];
    let probe = 0;
    for (const control of document.querySelectorAll("[aria-controls]")) {
      const scroller = document.getElementById(control.getAttribute("aria-controls"));
      if (scroller === null) continue;
      const style = getComputedStyle(scroller);
      if (!/auto|scroll|hidden/.test(style.overflowX)) continue;
      if (scroller.scrollWidth - scroller.clientWidth <= 1) continue;
      if (control.offsetParent === null && getComputedStyle(control).position !== "fixed") continue;
      if (control.disabled) continue;
      if (control.closest("[inert]") !== null || control.closest('[aria-hidden="true"]') !== null) continue;
      if (control.tabIndex < 0) continue;
      control.setAttribute("data-fab-probe", String(probe));
      out.push({
        probe,
        id: scroller.id,
        at: scroller.tagName.toLowerCase() + [...scroller.classList].map((name) => `.${name}`).join(""),
        control: window.__fabName(control),
      });
      probe += 1;
    }
    return out;
  });
  // A scroll under `scroll-behavior: smooth` is not finished when the press
  // returns, and a flat wait is the defect the focus settle below already
  // records. What this waits for is the offset holding still.
  const settleScroll = (id) =>
    page.evaluate(
      async ([target, cap]) => {
        const el = document.getElementById(target);
        if (el === null) return;
        let last = el.scrollLeft;
        let still = 0;
        const started = performance.now();
        while (performance.now() - started < cap) {
          await new Promise((frame) => requestAnimationFrame(frame));
          if (el.scrollLeft !== last) {
            last = el.scrollLeft;
            still = 0;
            continue;
          }
          still += 1;
          if (still >= 3) return;
        }
      },
      [id, Number(process.env.FAB_REACH_SETTLE_MS ?? 600)],
    );
  const scrollLeftOf = (id) => page.evaluate((target) => document.getElementById(target).scrollLeft, id);
  const drivenScrollers = [];
  for (const candidate of candidates) {
    // Only a scroller already proven driven is skipped. Keyed on the id alone,
    // one control wired to nothing would condemn a box that a second control
    // beside it does move. This page never has two, because an arrow exists
    // only while its own direction travels and a fresh load is at the front.
    if (drivenScrollers.some((seen) => seen.id === candidate.id && seen.driven)) continue;
    const before = await scrollLeftOf(candidate.id);
    await page.locator(`[data-fab-probe="${candidate.probe}"]`).focus();
    await page.keyboard.press("Enter");
    await settleScroll(candidate.id);
    const after = await scrollLeftOf(candidate.id);
    // Put it back, so the geometry measured below is the geometry of a page
    // nobody pressed.
    await page.evaluate(
      ([target, left]) => document.getElementById(target).scrollTo({ left, behavior: "instant" }),
      [candidate.id, before],
    );
    await settleScroll(candidate.id);
    drivenScrollers.push({
      id: candidate.id,
      at: candidate.at,
      control: candidate.control,
      travelPx: Math.round(after - before),
      restoredTo: await scrollLeftOf(candidate.id),
      driven: after !== before,
    });
  }
  await page.evaluate(
    ([mark, ids]) => {
      for (const el of document.querySelectorAll("[data-fab-probe]")) el.removeAttribute("data-fab-probe");
      for (const id of ids) document.getElementById(id)?.setAttribute(mark, "true");
    },
    [DRIVEN, drivenScrollers.filter((seen) => seen.driven).map((seen) => seen.id)],
  );
  const targetsAfterPass = await countTargets();
  if (targetsAfterPass !== targetsBeforePass) {
    problems.push(
      `driven-scroller pass left ${targetsAfterPass} targets in ${region} where it started with ${targetsBeforePass}, so the geometry below is not the geometry of a page nobody pressed`,
    );
  }

  const visible = await page.evaluate(([selector, driven]) => {
    const root = document.querySelector(selector);
    if (!root) return { found: false, targets: [] };
    // What actually cuts an element is every scrolling ancestor between it and
    // the document, intersected. Reading only the element's own box reports a
    // link that sits 300px past the end of its strip as 120px wide and fine.
    const where = (el) => {
      if (!el) return "viewport";
      const classes = [...el.classList].map((name) => `.${name}`).join("");
      return el.tagName.toLowerCase() + classes;
    };
    const clipsOf = (node) => {
      const found = [];
      for (let el = node.parentElement; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (!/auto|scroll|hidden|clip/.test(style.overflowX + style.overflowY)) continue;
        // A BOX A READER CAN MOVE IS NOT THE SAME AS A BOX THAT CUTS, and the
        // two were one reading here. The horizontal and vertical axes are kept
        // apart because a row that scrolls sideways inside a column that does
        // not is this surface's own shape.
        //
        // `hidden` IS IN THE SET AND `clip` IS NOT, which is the distinction the
        // spec draws and which was measured here rather than read off it. A
        // `hidden` box is a scroll container with no scrolling UI, so a
        // programmatic scroll lands and the browser still reveals a focused
        // descendant; a `clip` box is not a scroll container at all. Measured on
        // /layouts at 1440 and 400, `scrollBy({left: 380})` and a focus on
        // a descendant past the edge: `auto` 380 and 0 to 2367, `hidden` 380 and
        // 0 to 2361, `clip` 0 and 0 to 0. Leaving `hidden` out failed the carrier
        // walk at this first clause rather than at the way-through clause below,
        // so a strip driven only by its own arrows read as a box with no way
        // through at all. An `auto` box with nothing to scroll to is still not
        // one.
        const scrollsX = /auto|scroll|hidden/.test(style.overflowX) && el.scrollWidth - el.clientWidth > 1;
        found.push({
          el,
          rect: el.getBoundingClientRect(),
          scrollsX,
          report: {
            at: where(el),
            overflowX: style.overflowX,
            // Whether anything on screen says the row continues. The strip this
            // surface was caught by set this to `none`, which is the half of
            // that defect no geometry can see.
            scrollbarWidth: style.scrollbarWidth,
            // Whether a control was driven against this box in the pass above.
            // The marker is set from outside after that pass and removed after
            // this read, because the verdict is a measurement and there is
            // nowhere in the cascade for a measurement to live.
            driven: el.hasAttribute(driven),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          },
        });
      }
      found.push({ el: null, rect: { left: 0, top: 0, right: innerWidth, bottom: innerHeight }, scrollsX: false });
      return found;
    };
    const narrowRect = (rect, list) => {
      let left = rect.left;
      let right = rect.right;
      for (const clip of list) {
        left = Math.max(left, clip.rect.left);
        right = Math.min(right, clip.rect.right);
      }
      return Math.max(0, right - left);
    };
    const describe = (node) => {
      const rect = node.getBoundingClientRect();
      const clips = clipsOf(node);
      const shown = narrowRect(rect, clips);
      const cut = rect.width - shown > 0.5;
      // WHICH SCROLLER, IF ANY, A READER COULD MOVE TO BRING THE WHOLE OF THIS
      // INTO VIEW. Three things have to hold at once and the figure this verb
      // shipped with tested none of them, so a card past the edge of a strip the
      // reader can drag read exactly like a link behind an `overflow: hidden`
      // box. `clipsOf` walks outward, so everything before `i` is inside the
      // scroller and everything after it is outside.
      const carrier = clips.findIndex((clip, i) => {
        if (!clip.scrollsX) return false;
        // A SCROLLER NOTHING ON SCREEN OFFERS IS NOT A WAY THROUGH, and a bar is
        // one of the two things that can offer it. This clause is the whole
        // reason the verdict below can be relaxed at all. The nav strip this
        // surface shipped and was caught by set `scrollbar-width: none` and
        // offered nothing else: the document stayed exactly as wide as the
        // window, the artifact showed a row that happened to end, and four of
        // six destinations sat at zero shown width with nothing on screen saying
        // they existed.
        //
        // THE OTHER THING THAT OFFERS IT IS A CONTROL THAT MOVES THE BOX, which
        // is the shape /layouts now ships: no bar, and two overlaid arrows
        // each in the document exactly while its own direction still travels.
        // That is `aria-controls` to a screen reader and a measured press in the
        // pass above to this verb, which is why the marker and not the attribute
        // is what is read here. A reader cannot reach content they are not told
        // is there; an arrow tells them, and a bar tells them, and nothing else
        // on this surface does.
        //
        // WHAT THIS STILL CONDEMNS is a sideways scroller with neither: no bar
        // drawn and no reachable control proven to move it. That is the R7 shape
        // exactly, and injecting `scrollbar-width: none` with the arrows hidden
        // is how a run watches it fire.
        //
        // The computed value is the only thing that separates a bar from no bar
        // here. Measured in headless Chromium: the strip reports a 0px gutter
        // whether `scrollbar-width` is `thin` or `none`, because this platform
        // paints no bar at all, so the gutter cannot be the test.
        if (clip.report.scrollbarWidth === "none" && !clip.report.driven) return false;
        // Nothing inside the scroller may cut it. A scroll moves the content; it
        // does not reopen a clipping box on the way down to the target.
        if (rect.width - narrowRect(rect, clips.slice(0, i).filter((inner) => !inner.scrollsX)) > 0.5) return false;
        // The scrollport itself has to be on screen, or scrolling only carries
        // the target to another place nobody can see. This is the clause the
        // viewport entry used to fail for every target in a sideways strip.
        if (clip.rect.width - narrowRect(clip.rect, clips.slice(i + 1)) > 0.5) return false;
        // Arithmetic rather than a trial scroll, because the offset that would
        // do it is computable and scrolling would change every other target's
        // figures. It fits if it is no wider than the scrollport and lies inside
        // the scrollable content.
        const origin = rect.left - clip.rect.left + clip.el.scrollLeft;
        return (
          rect.width <= clip.el.clientWidth + 0.5 && origin >= -0.5 && origin + rect.width <= clip.el.scrollWidth + 0.5
        );
      });
      const reachableByScroll = cut && carrier !== -1;
      return {
        text: node.textContent.trim().slice(0, 30),
        href: node.getAttribute("href"),
        name: window.__fabName(node),
        current: node.getAttribute("aria-current"),
        boxWidth: Math.round(rect.width),
        shownWidth: Math.round(shown),
        reachableByScroll,
        // Named rather than counted, because a strip that offers nothing is the
        // other half of the defect this verb was written for and only this field
        // says so. `scrollbarWidth: none` with `driven: false` under a cut target
        // is the reading that condemned the nav bar, and it survives the verdict
        // below.
        carriedBy: carrier === -1 ? null : clips[carrier].report,
        scrollers: clips.filter((clip) => clip.scrollsX).map((clip) => clip.report),
        // A glyph is cut whenever the box is wider than what survives the clips.
        // Half a pixel of slack, because a fractional layout rounds either way.
        // This is the reading this verb shipped with, kept so the verdict beside
        // it can be compared against it rather than trusted.
        cutRightNow: cut,
        clipped: cut && !reachableByScroll,
      };
    };
    const targets = [...root.querySelectorAll("a[href], button")]
      .filter((node) => node.offsetParent !== null || getComputedStyle(node).position === "fixed")
      .map(describe);
    return { found: true, targets };
  }, [region, DRIVEN]);
  await page.evaluate(
    (mark) => {
      for (const el of document.querySelectorAll(`[${mark}]`)) el.removeAttribute(mark);
    },
    DRIVEN,
  );

  // THE WALK BELOW STARTS WHERE FOCUS IS, AND THE DRIVEN PASS LEFT A CONTROL
  // HOLDING IT. Measured on /layouts at 1440 with ten layouts: 9 stops
  // against the 22 the same page reports from a pristine load, because the walk
  // began at the forward arrow and read only what came after it. A `blur()` does
  // not fix it; Chromium keeps the sequential focus navigation starting point at
  // the element that was blurred. A reload does, and it is free of judgement:
  // the walk then reads the page a reader opens.
  //
  // The scroll restore above is still what the geometry wants, because the
  // geometry is read before this and on the page the pass put back.
  if (candidates.length > 0) {
    await page.goto(url, { waitUntil: "networkidle" });
    if (process.env.FAB_REACH_INJECT_CSS) await page.addStyleTag({ content: process.env.FAB_REACH_INJECT_CSS });
    await settle(page);
  }

  // Driven with keys rather than asserted. Chromium starts sequential focus at
  // the document, so the first Tab lands on the first focusable thing on the
  // page and the walk below is the one a reader with no pointer actually takes.
  const path = [];
  // How long a focus scroll is given to finish, and why there is a cap rather
  // than a wait. Chromium brings a focused element into view, and on a container
  // with `scroll-behavior: smooth` that is not instant: one card's travel on
  // /layouts measures 300ms, and a focus scroll crossing several is longer.
  // This used to wait a flat 40ms, which samples the scroll mid-flight and
  // reports the element where it was rather than where the reader is shown it.
  // Measured on that page with ten layouts, on the build whose cards all still
  // drew their controls so that the walk had every card to cross: 40ms put 27 of
  // 39 focused controls in `offScreenWhileFocused` at 400 and 11 of 42 at 1440,
  // and a settled read puts 0 at both. A bigger constant is the same defect with
  // a longer fuse, so what this waits for is the rect holding still.
  const settleCap = Number(process.env.FAB_REACH_SETTLE_MS ?? 600);
  const settleFocus = () =>
    page.evaluate(async (cap) => {
      const el = document.activeElement;
      if (!el || el === document.body) return;
      const at = () => {
        const r = el.getBoundingClientRect();
        return `${Math.round(r.left)},${Math.round(r.top)}`;
      };
      let last = at();
      let still = 0;
      const started = performance.now();
      while (performance.now() - started < cap) {
        await new Promise((frame) => requestAnimationFrame(frame));
        const now = at();
        if (now !== last) {
          still = 0;
          last = now;
          continue;
        }
        still += 1;
        if (still >= 3) return;
      }
    }, settleCap);
  const press = async () => {
    await page.keyboard.press("Tab");
    await settleFocus();
    return page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      return {
        tag: el.tagName.toLowerCase(),
        name: window.__fabName(el),
        href: el.getAttribute("href"),
        // Whether the focus ring the reader is being shown is on screen at all.
        inView: (() => {
          const r = el.getBoundingClientRect();
          return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5;
        })(),
      };
    });
  };

  let opened = null;
  let invoker = null;
  // 40 was the cap, and it is shorter than this surface's longest region: ten
  // layout cards carry three controls and a disclosure each, so the walk ran out
  // before the last card and reported a page it had not finished reading.
  const walkCap = Number(process.env.FAB_REACH_STOPS ?? 120);
  for (let step = 0; step < walkCap; step += 1) {
    const at = await press();
    if (at === null) break;
    path.push(at);
    // Open the thing under test with a key, not a click, so what the walk
    // afterwards proves is a keyboard path and not a pointer one.
    if (openByKey && opened === null && at.name === openByKey) {
      // Held by a mark put on the element that just took focus, because this is
      // the one control on the page that cannot be found again afterwards. The
      // walk matched it by its accessible name; the snapshot below wants it
      // while the panel is open, and a disclosure worth having says which of
      // the two things a press will do, so by then it answers to the other name.
      // Measured on the flow editor: `스텝 추가` becomes `스텝 추가 닫기` on the
      // press, and `[aria-label="스텝 추가"]`, which is what this used to look
      // up, never matched at all. WCAG 2.5.3 wants the visible text inside the
      // name, so a control labelled by its own text carries no `aria-label`.
      await page.evaluate((mark) => document.activeElement?.setAttribute(mark, "true"), INVOKER);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      opened = await page.evaluate(() => ({
        openPopovers: [...document.querySelectorAll("[popover]")].filter((n) => n.matches(":popover-open")).length,
        openDetails: [...document.querySelectorAll("details[open]")].length,
        // A `<dialog>` is neither of the two above, and this probe counted
        // neither of its forms until unit B measured that it reported a
        // showModal() dialog as `0, 0`, which is indistinguishable from a tray
        // that never opened. Both dialogs on this surface are modal.
        openDialogs: [...document.querySelectorAll("dialog[open]")].length,
      }));
      // While it is open, because `expanded` is only interesting in the state
      // where a screen reader would be told it. A popover invoker gets that
      // mapped implicitly rather than from an attribute, so neither the markup
      // nor the computed style can answer it; the rendered accessibility tree
      // is the only place the answer exists.
      // Bounded, because `showModal()` makes everything outside the dialog
      // inert and this snapshot then has nothing to read. Unbounded it waited
      // out the full default and reported nothing either way.
      const marked = page.locator(`[${INVOKER}]`).first();
      // The mark, or the name for a control a re-render replaced the node of.
      const control = (await marked.count()) > 0 ? marked : await namedControl(page, openByKey);
      invoker =
        control === null
          ? `no button or link answers to ${openByKey}`
          : await control.ariaSnapshot({ timeout: 2000 }).catch((error) => String(error).slice(0, 120));
      await page.evaluate((mark) => {
        for (const el of document.querySelectorAll(`[${mark}]`)) el.removeAttribute(mark);
      }, INVOKER);
    }
  }

  // What a panel opened by a key owes the reader who has no pointer: a way out
  // that is not a link, and a close when they take one. Neither is visible in a
  // screenshot and neither is inferable from the markup, because both are
  // behaviour the browser supplies and either can be lost to one stray rule.
  let dismiss = null;
  if (openByKey && opened !== null) {
    const state = () =>
      page.evaluate(() => ({
        open: [...document.querySelectorAll("[popover]")].filter((n) => n.matches(":popover-open")).length +
          [...document.querySelectorAll("dialog[open]")].length,
        url: location.pathname,
      }));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const afterEscape = await state();

    // Back to the invoker by name, not by text: an icon button has no text and
    // a walk that matched on it would run off the end of the page and press
    // whatever it landed on, which is what this probe did on its first run.
    for (let step = 0; step < walkCap; step += 1) {
      const at = await page.evaluate(() =>
        document.activeElement && document.activeElement !== document.body
          ? window.__fabName(document.activeElement)
          : null,
      );
      if (at === openByKey) break;
      if ((await press()) === null) break;
    }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    const reopened = await state();
    // Tab once past the invoker lands on the panel's first destination, which
    // is the move a reader makes and the one that has to close it.
    await page.keyboard.press("Tab");
    const target = await page.evaluate(() => document.activeElement?.getAttribute("href") ?? null);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(900);
    dismiss = { afterEscape, reopened, followed: target, afterFollowing: await state() };
  }

  // Whether the invoker tells a screen reader that it opens something. A
  // popover invoker gets `expanded` mapped implicitly rather than from an
  // attribute, so neither the markup nor the computed style can answer it; the
  // rendered accessibility tree is the only place the answer exists.

  await browser.close();
  console.log(
    JSON.stringify(
      {
        theme: theme ?? "light",
        width: Number(width ?? 1440),
        region,
        visible,
        dismiss,
        invoker,
        clipped: visible.targets.filter((t) => t.clipped).map((t) => t.text),
        // What the verdict above used to be, so the two readings can be compared
        // on one page rather than across two runs of two versions of this file.
        cutRightNow: visible.targets.filter((t) => t.cutRightNow).map((t) => t.text),
        reachableByScroll: visible.targets.filter((t) => t.reachableByScroll).map((t) => t.text),
        // Named once per page rather than per target, because this is the cause
        // behind a `clipped` entry that no per-target figure explains: the box
        // scrolls, so the geometry looks recoverable, and nothing on screen says
        // so.
        //
        // A driven box is left out, which keeps this field meaning what it has
        // always meant. The question is not whether a bar is drawn, it is
        // whether anything on screen says the row continues, and an arrow that
        // was pressed and moved it says so.
        silentScrollers: [
          ...new Set(
            visible.targets.flatMap((t) =>
              t.scrollers.filter((s) => s.scrollbarWidth === "none" && !s.driven).map((s) => s.at),
            ),
          ),
        ],
        // The basis of the relaxed half of the verdict, the way `silentScrollers`
        // is the basis of the strict half. Each entry is a scroller whose
        // `aria-controls` control was focused and sent a real `Enter`, with the
        // travel that press produced; `driven: false` is a control wired to
        // nothing and leaves its scroller condemned.
        drivenScrollers,
        targetsBeforePass,
        targetsAfterPass,
        openedWithEnter: opened,
        keyboardPath: path,
        keyboardHrefs: [...new Set(path.map((at) => at.href).filter(Boolean))],
        offScreenWhileFocused: path.filter((at) => !at.inView).map((at) => at.name),
        settleCapMs: settleCap,
        walkCap,
        injectedCss: process.env.FAB_REACH_INJECT_CSS ?? null,
        problems,
      },
      null,
      1,
    ),
  );
  process.exit(failing(problems).length ? 1 : 0);
}

if (mode === "surfaces") {
  // Whether one surface still separates from the one behind it, in the theme
  // being asked about. `colors` reports the declarations that won; this reports
  // what they come to on screen, which is a different question once a fill is
  // part-transparent or a token is remapped per theme.
  const [url, selectorsJson, jar, theme, width, clickLabels] = rest.map((a) => (a === "-" ? undefined : a));
  const { browser, page, problems } = await open(url, jar, { theme, width: width ?? 1440 });
  await page.goto(url, { waitUntil: "networkidle" });
  await pressRun(page, problems, clickLabels);
  const surfaces = await page.evaluate((spec) => {
    // Two spellings, because a `color-mix()` resolves to `color(srgb ...)` with
    // channels in 0..1 rather than to an `rgba()`. Reading only the second form
    // skipped the frosted strip's own fill and reported the page under it, which
    // was the one surface on this site whose whole question was what it
    // composited to. The tiles' tints are read the same way.
    const parse = (css) => {
      const srgb = css.match(/^color\(srgb\s+([^)]+)\)$/);
      if (srgb) {
        const n = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number);
        return { r: n[0] * 255, g: n[1] * 255, b: n[2] * 255, a: n.length > 3 ? n[3] : 1 };
      }
      const parts = css.match(/^rgba?\(([^)]+)\)$/);
      if (!parts) return null;
      const n = parts[1].split(/[,\s/]+/).filter(Boolean).map(Number);
      return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 };
    };
    // Source-over, carrying the composite alpha rather than assuming the result
    // is opaque. Two part-transparent layers stacked is the case that needs it,
    // and `.record-group-past` over a tile is one.
    const over = (top, under) => {
      const a = top.a + under.a * (1 - top.a);
      if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
      const mix = (t, u) => (t * top.a + u * under.a * (1 - top.a)) / a;
      return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a };
    };
    const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const luminance = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
    // CIE L* rather than an sRGB distance, because sRGB is not perceptually
    // uniform and the whole question here is what an eye reports.
    // references/color-and-surface.md carries the worked pair.
    // Unrounded. Every figure below is a difference of two of these, and
    // rounding first then subtracting put the quiet capsule's ring at 4.4 where
    // it is 4.5. Round once, at the end.
    const star = (c) => {
      const y = luminance(c);
      return y <= 0.008856 ? 903.3 * y : 116 * Math.cbrt(y) - 16;
    };
    const to1 = (n) => Math.round(n * 10) / 10;
    const ratio = (a, b) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
    };
    const hex = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
    const WHITE = { r: 255, g: 255, b: 255, a: 1 };
    // What the eye compares an element against is the stack showing through it,
    // not the one declaration on it.
    //
    // `opacity` is in here because this stylesheet spends it on the shapes this
    // verb exists to compare: a disabled capsule renders at 0.45, and the layout
    // shelf's arrows and a spent slot row at 0.55. Reading `background-color`
    // alone reported the undimmed colour, which is wrong in the direction that
    // makes a unit look finished.
    //
    // A STARTING LAYER, because an element's plate and its ink are two
    // different questions about the same stack. `null` starts at the element's
    // own background and answers what the plate comes to. An ink or a border
    // colour starts at that colour and answers what the glyph or the line comes
    // to, which used to be answered by fading the ink and then compositing it a
    // second time over an already-faded plate.
    //
    // THE ORDER OF THE TWO STEPS IN THE LOOP IS THE WHOLE OF THAT FIX.
    // `opacity` makes an element and its subtree one group: the group is drawn
    // into a buffer where the element's own background sits under its ink, and
    // only then is the whole buffer faded onto what lies outside it. So each
    // step folds the element's background under what is already collected and
    // fades the result, rather than fading the background and the ink
    // separately and compositing those. Measured on the layout shelf's arrow at
    // `opacity: 0.55`: the old order put its chevron at 2.25:1 against its own
    // plate in light where the rendered pixel at this verb's own device pixel
    // ratio is 3.84:1, and it reported the 1px border at the undimmed colour
    // the stylesheet declares, where the pixel over the dark canvas is 1.83:1
    // against that canvas.
    const paintedFrom = (start, node) => {
      let acc = start === null ? null : { ...start };
      for (let el = node; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        const own = parse(style.backgroundColor);
        if (own && own.a > 0) acc = acc === null ? { ...own } : over(acc, own);
        const o = Number(style.opacity);
        const alpha = Number.isFinite(o) ? o : 1;
        if (acc !== null && alpha < 1) acc = { ...acc, a: acc.a * alpha };
        if (acc !== null && acc.a >= 0.999) return acc;
      }
      return acc === null ? WHITE : over(acc, WHITE);
    };
    const painted = (node) => paintedFrom(null, node);
    // Opacity multiplies down the tree, reported beside every figure because it
    // is the one input a reader cannot recover from them.
    const fade = (node) => {
      let f = 1;
      for (let el = node; el; el = el.parentElement) {
        const o = Number(getComputedStyle(el).opacity);
        if (Number.isFinite(o)) f *= o;
      }
      return f;
    };
    const SIDES = ["Top", "Right", "Bottom", "Left"];
    // The first match, and `matches` says how many it was one of. A selector
    // like `.button-pearl-capsule` hits fifteen controls on the admin catalog
    // and the figure below describes one of them.
    const read = (selector) => {
      const all = document.querySelectorAll(selector);
      const node = all[0];
      if (!node) return { found: false, matches: 0 };
      const style = getComputedStyle(node);
      const fill = painted(node);
      const backdrop = node.parentElement ? painted(node.parentElement) : WHITE;
      // Composited from the ink down rather than over the plate, because the
      // plate carries the element's own fade and the ink sits inside the same
      // group: a dimmed label reported neither the contrast it has nor the one
      // it would have at full strength, but a third figure made of the fade
      // twice.
      const inkColor = parse(style.color) ?? { r: 0, g: 0, b: 0, a: 1 };
      const dim = fade(node);
      const ink = paintedFrom(inkColor, node);
      const borders = SIDES.map((side) => {
        const w = parseFloat(style[`border${side}Width`]);
        if (!w) return null;
        const c = parse(style[`border${side}Color`]);
        if (!c || c.a === 0) return null;
        const paintedBorder = paintedFrom(c, node);
        return { side: side.toLowerCase(), width: w, hex: hex(paintedBorder), deltaL: to1(star(paintedBorder) - star(fill)) };
      }).filter(Boolean);
      return {
        found: true,
        matches: all.length,
        text: node.textContent.trim().slice(0, 40),
        opacity: to1(dim * 100) / 100,
        fill: hex(fill),
        fillL: to1(star(fill)),
        backdrop: hex(backdrop),
        backdropL: to1(star(backdrop)),
        // The backdrop above is this element's ancestors, so for one that floats
        // over a neighbour it is not what paints underneath.
        // references/color-and-surface.md says which figures that costs and
        // what answers instead.
        position: style.position,
        // Signed separation from the surface behind it.
        // references/color-and-surface.md says why the sign is half the answer.
        deltaL: to1(star(fill) - star(backdrop)),
        ratio: ratio(fill, backdrop),
        borders,
        ink: hex(ink),
        inkL: to1(star(ink)),
        inkRatio: ratio(ink, fill),
        boxShadow: style.boxShadow,
      };
    };
    return Object.fromEntries(Object.entries(spec).map(([name, selector]) => [name, read(selector)]));
  }, JSON.parse(selectorsJson ?? "{}"));
  // Read before the close. It survives one today because Playwright caches the
  // main frame's URL, and no other verb in this file leans on that.
  const landed = page.url();
  await browser.close();
  console.log(JSON.stringify({ theme: theme ?? "light", url: landed, surfaces, problems }, null, 1));
  process.exit(failing(problems).length ? 1 : 0);
}


// The list a reorder is read back from, in the order the page draws it. A step
// id comes out of a data attribute rather than out of the text, because the
// text is what a reorder moves and the id is what says which row moved.
async function recordsIn(page, selector) {
  return page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)].map((node) => ({
        grip: node.querySelector("[data-grip]")?.getAttribute("data-grip") ?? null,
        text: (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60),
      })),
    selector,
  );
}

// A control by its accessible name, whatever its role. `getByRole("button")`
// cannot see the divider between the panes, which is a separator, and the
// divider is the second thing on this surface that is dragged.
/**
 * Where a drag handle is, in coordinates the mouse can actually reach.
 *
 * It scrolls first, and that is the whole point. `boundingBox()` answers in
 * main-frame viewport coordinates, so a grip below the fold comes back with a
 * y past the viewport's height, `mouse.move()` goes somewhere there is nothing,
 * and `drag` reports `moved: false` as though the page refused the gesture.
 * Measured by unit 208 on `/loadings`: a grip about 1900px down a 900px
 * viewport dragged to nowhere, and the same drag in a 2600px-tall viewport
 * worked, which is what told a coordinate problem apart from a real defect.
 * Line 1380 already scrolls for the same reason; this is the second place that
 * needed it.
 *
 * THE SCROLL THAT BRINGS ONE HANDLE INTO VIEW CAN MOVE ANOTHER, so a box read
 * before a later call scrolled is stale. `drag` reads both boxes again with
 * `scroll: false` once every scroll is done, and its own comment says what the
 * stale box cost.
 */
async function handleBox(page, name, { scroll = true } = {}) {
  const labelled = page.locator(`[aria-label="${name}"]`).first();
  if ((await labelled.count()) > 0) {
    if (scroll) await labelled.scrollIntoViewIfNeeded();
    return labelled.boundingBox();
  }
  const byRole = page.getByRole("button", { name, exact: true }).first();
  // Counted rather than measured straight away, so a name that matches nothing
  // comes back as null and this file says so. boundingBox() on a locator that
  // matches nothing waits 30 s and then throws a stack trace instead.
  if ((await byRole.count()) === 0) return null;
  if (scroll) await byRole.scrollIntoViewIfNeeded();
  return byRole.boundingBox();
}

// The two panes' resolved widths, which is what a divider drag changes and what
// nothing else in this file reports. Null away from the flow editor.
function shellColumns(page) {
  return page.evaluate(() => {
    const shell = document.querySelector(".flow-shell");
    return shell === null ? null : getComputedStyle(shell).gridTemplateColumns;
  });
}

/**
 * What has focus, by the name a screen reader would read.
 *
 * An aria-hidden child is removed before the text is read, and that is not a
 * nicety: the add control in the flow editor carries an aria-hidden caret, so
 * reading raw textContent names it `스텝 추가\u25B4`, which matches no role
 * query, and one run of the press verb reported that it never reached the
 * button. `drive buttons` and `drive reach` still print the raw text form, so
 * the two readings of one control differ by the caret.
 *
 * No eval and no new Function: everything here is a function Playwright
 * serializes whole, so nothing depends on what this site's
 * Content-Security-Policy allows.
 */
function focusedIn(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    // aria-expanded beside the name, because a disclosure's two states are a
    // name and a state and a reader is owed both.
    return {
      tag: el.tagName.toLowerCase(),
      name: window.__fabName(el),
      expanded: el.getAttribute("aria-expanded"),
    };
  });
}

if (mode === "drag") {
  // A drag is the one gesture in this file that no other verb can stand in for.
  // `click` presses a control, `motion` samples a transform under a press, and
  // neither moves a pointer between two elements with the button down, which is
  // the whole of what a drag handle is for.
  const [url, grip, target, selector, out, jar, theme, width] = rest.map((a) => (a === "-" ? undefined : a));
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  await settle(page);

  const records = selector ?? ".step-row";
  if (!grip || !target) {
    console.error(JSON.stringify({ error: "drag needs a handle and a target", grip, target }));
    process.exit(2);
  }
  const before = await recordsIn(page, records);
  const gridBefore = await shellColumns(page);
  if ((await handleBox(page, grip)) === null) {
    await browser.close();
    console.error(JSON.stringify({ error: "no such handle", grip }));
    process.exit(2);
  }
  // Two shapes of target, because this surface has two kinds of drag. A handle
  // name drags one row onto another; `+120` or `-80` drags sideways by that
  // many pixels, which is the only way to say what a divider should do.
  const sideways = /^[+-]\d+$/.test(target ?? "");
  if (!sideways && (await handleBox(page, target)) === null) {
    await browser.close();
    console.error(JSON.stringify({ error: "no such target", target }));
    process.exit(2);
  }
  // BOTH BOXES ARE READ AFTER THE LAST SCROLL, because the target's scroll moves
  // the grip. Measured on a ten-row pattern list, whose `.loading-scroll` caps at
  // 224px: the grip was read first, bringing row j into view scrolled row a out
  // from under that box, the press landed on row e, row e moved, and this verb
  // reported `moved: true` and exited 0 on a drag nobody asked for.
  const from = await handleBox(page, grip, { scroll: false });
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  let end;
  if (sideways) {
    end = { x: start.x + Number(target), y: start.y };
  } else {
    const to = await handleBox(page, target, { scroll: false });
    // One pixel past the target handle's midpoint, on the side the drag came
    // from, so the drop reads as "after this row" going down and "before it"
    // going up. Aiming at the midpoint exactly is the one y where the answer is
    // a toss-up.
    //
    // A ROW'S MIDPOINT IS NOT ITS BLOCK'S. The page measures a drop against the
    // block, so a commission of three rows has its midpoint in the middle row,
    // and aiming at the first or last member of one lands a row short of what
    // this comment promises. Target a standalone step, or read `indicator` for
    // what the page actually decided.
    end = { x: to.x + to.width / 2, y: to.y + to.height / 2 + (to.y > from.y ? 1 : -1) };
  }

  // What a pointer at each end would actually press. A box can be in the
  // viewport and still be clipped by a scroller or covered, and a press there
  // lands on whatever is on top, which is a drag of some other row.
  const underPointer = await page.evaluate(
    (points) =>
      points.map(({ x, y }) => {
        const hit = document.elementFromPoint(x, y)?.closest("button, a, [role]");
        return hit ? window.__fabName(hit) : null;
      }),
    sideways ? [start] : [start, end],
  );
  const misses = [
    underPointer[0] === grip ? null : { at: "press", wanted: grip, hit: underPointer[0] },
    sideways || underPointer[1] === target ? null : { at: "release", wanted: target, hit: underPointer[1] },
  ].filter(Boolean);
  if (misses.length > 0) {
    await browser.close();
    console.error(
      JSON.stringify({
        error: "the two handles are not both in view, so no person could make this drag without scrolling mid-gesture",
        misses,
        start,
        end,
      }),
    );
    process.exit(2);
  }

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  // In steps, because a single jump produces one pointermove and a handler that
  // tracks the pointer would never see the rows in between.
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(start.x + ((end.x - start.x) * step) / 10, start.y + ((end.y - start.y) * step) / 10);
    await page.waitForTimeout(30);
  }
  // What the page says the drop would do, before the drop does it. The only
  // moment this is readable at all.
  const indicator = await page.evaluate(() =>
    [...document.querySelectorAll("[data-drop], [data-dragging]")].map((node) => ({
      drop: node.getAttribute("data-drop"),
      dragging: node.getAttribute("data-dragging"),
      text: (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40),
    })),
  );
  await page.mouse.up();
  await page.waitForTimeout(1200);
  await settle(page);

  const after = await recordsIn(page, records);
  const gridAfter = await shellColumns(page);
  // After the drop and not under it, which is what this can see: a transient
  // overflow while the button was down is gone by now. It is here for the
  // divider, which is the one drag on this surface that can leave a page wider
  // than its window.
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  await browser.close();
  // A drag that changed nothing is this verb's own false pass: the handle was
  // found, no console error was logged, and the page did exactly nothing
  // because a handler bailed. So the verb decides rather than leaving the two
  // lists for a reader to compare, and a deliberate no-op drop exits 1 too.
  const moved = sideways
    ? gridAfter !== gridBefore
    : JSON.stringify(before) !== JSON.stringify(after);
  console.log(
    JSON.stringify(
      { grip, target, moved, start, end, indicator, panes: { before: gridBefore, after: gridAfter }, overflow, before, after, out, problems },
      null,
      1,
    ),
  );
  process.exit(failing(problems).length || !moved ? 1 : 0);
}

if (mode === "press") {
  // The keyboard half of a drag handle, driven rather than asserted. Tab from
  // the top of the document until the named control takes focus, which is the
  // walk a reader with no pointer actually takes, then send the keys. A verb
  // that called .focus() would prove the handler and not the path to it.
  const [url, name, keys, selector, out, jar, theme, width] = rest.map((a) => (a === "-" ? undefined : a));
  const { browser, page, problems } = await open(url, jar, { theme, width });
  await page.goto(url, { waitUntil: "networkidle" });
  await settle(page);

  const records = selector ?? ".step-row";
  const before = await recordsIn(page, records);
  const gridBefore = await shellColumns(page);
  const path_ = [];
  let reached = false;
  for (let step = 0; step < 60 && !reached; step += 1) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(40);
    const at = await focusedIn(page);
    if (at === null) break;
    path_.push(at);
    reached = at.name === name;
  }

  // Space-separated, never comma-separated: a comma is the separator this
  // harness already loses arguments to.
  const sent = [];
  if (reached) {
    for (const key of (keys ?? "").split(/\s+/).filter(Boolean)) {
      await page.keyboard.press(key);
      await page.waitForTimeout(900);
      sent.push({ key, focus: await focusedIn(page) });
    }
  }
  await settle(page);

  const after = await recordsIn(page, records);
  const gridAfter = await shellColumns(page);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, fullPage: true });
  }
  await browser.close();
  // The same gate as `drag`, for the same reason: every key can be swallowed by
  // a handler that bailed, with nothing in `problems` to say so.
  //
  // Three places a key can show: the record list, the panes, and the focused
  // control itself, which is where a disclosure's name and `aria-expanded`
  // live. The last of those is why this is not simply a list comparison: the
  // whole of what pressing the add button does is rename it.
  const was = path_[path_.length - 1] ?? null;
  const changed =
    JSON.stringify(before) !== JSON.stringify(after) ||
    gridAfter !== gridBefore ||
    sent.some((press) => JSON.stringify(press.focus) !== JSON.stringify(was));
  console.log(
    JSON.stringify(
      {
        name,
        reached,
        changed,
        tabsToReach: path_.length,
        keyboardPath: path_,
        sent,
        panes: { before: gridBefore, after: gridAfter },
        overflow,
        before,
        after,
        out,
        problems,
      },
      null,
      1,
    ),
  );
  process.exit(failing(problems).length || !reached || (sent.length > 0 && !changed) ? 1 : 0);
}

console.error(
  "usage: drive.mjs shot <url> <out> <theme> <width> [jar] [click labels]\n" +
    "     | buttons <url> [jar]\n" +
    "     | click <url> <label> [out] [jar]\n" +
    "     | form <url> <fields-json> [submit label] [out] [jar] [reveal]\n" +
    "     | pick <url> <input name> <file> [out] [jar] [live region selector]\n" +
    "     | upload <url> <input name> <file> <submit label> [out] [jar]\n" +
    "     | reveal <url> <input name> <typed> [out] [jar] [open label]\n" +
    "     | colors <url> <selectors-json> <click labels|-> <out|-> <jar|-> [theme] [fields-json]\n" +
    "     | audit <url> <record selector|-> <jar|-> [theme] [width] [click labels]\n" +
    "     | rows <url> <record selector> <jar|-> [theme] [width]\n" +
    "     | frame <url> <control selector|-> <jar|-> [theme] [width] [scope selector]\n" +
    "     | fields <url> <scope|-> <jar|-> [theme] [width] [samples-json] [click labels]\n" +
    "     | motion <url> <press labels|-> <jar|-> [theme] [width] [reduce] [click labels]\n" +
    "     | surfaces <url> <selectors-json> <jar|-> [theme] [width] [click labels]\n" +
    "     | reach <url> <scope|-> <jar|-> [theme] [width] [open-by-keyboard name]\n" +
    "     | drag <url> <handle name> <target handle name|+px|-px> <record selector|-> [out] [jar] [theme] [width]\n" +
    "     | press <url> <focus name> <space-separated keys> <record selector|-> [out] [jar] [theme] [width]",
);
process.exit(2);
