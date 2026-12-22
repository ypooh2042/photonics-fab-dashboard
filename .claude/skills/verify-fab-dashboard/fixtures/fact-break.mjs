// Which line each fact of a run sits on, and which line its separator's mark
// sits on. A rewrite of u180-fact-break.mjs, which split on a hardcoded plain
// " · " and measured the facts only: the question unit 186 owes an answer to is
// where the MARK is, and that probe could not see it.
//
// A LINE IS A BAND OF OVERLAPPING RECTS, AND IT USED TO BE ONE RECT AND ONE
// `top`. Both readings this probe exists for were wrong under that, in opposite
// directions, and unit 188 measured each on the running app.
//
// `Range.getClientRects()` returns one rect per text node the range crosses,
// not one per line, so a fact assembled from several nodes reported as many
// lines as it had nodes: measured on /admin/catalog at 400, a `352 x 20`
// box one line tall reported `lines: 3` for `쓰이는 단계 칩 준비`, and the page's
// `brokenFacts` came to 14 facts none of which breaks.
//
// And a run of mixed type sizes puts its rects on different `top`s on ONE line,
// because they share a baseline rather than a top edge: measured on chip 1's
// rail at 400, a `329 x 18` row whose every fact reports `lines: 1` reported a
// mark beginning a line, on 2px between `--type-caption-strong` and
// `--type-fine-print`. The rail is `white-space: nowrap`; nothing there can wrap
// at any width.
//
// So rects are grouped into bands first: two rects share a line when their
// vertical ranges overlap by more than half the shorter one's height. A fact's
// `lines` is its band count, and the mark begins a line when its rect shares no
// band with the last rect of the fact before it and sits below that rect.
//
// A COMMA-SEPARATED RUN OF WIDTHS, BECAUSE ONE WIDTH ANSWERS A COIN FLIP. A
// plain separator only strands its mark at the widths where the fact in front
// of it happens to end within the mark's own width of the line's end, so a
// single reading comes back 0 on a surface that is wrong at a width nobody
// measured: unit 188 read 0 at 400 on seven of the nine surfaces it then found
// marks on across the phone band. The widths are swept in one page, so this
// costs one browser rather than one per width. One width keeps the old output
// shape exactly, so every reading recorded against this file still compares.
//
// Usage:
//   node fact-break.mjs <url> <selector> <jar> <theme> <widths> [press labels]
import fs from "node:fs";

const PW = process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core";
const pkg = await import(PW);
const { chromium } = pkg.default ?? pkg;

const [url, selector, jarPath, theme = "light", widthArg = "400", pressLabels] =
  process.argv.slice(2);
const widths = widthArg.split(",").map(Number);

// `-` OR A MISSING JAR IS NO COOKIES, which is how this probe reaches a bare
// `file://` page. Two of its own defects were found that way, so the one shape
// that proves it has to be reachable without an instance.
function cookiesFromJar(jar, base) {
  if (!jar || jar === "-" || !fs.existsSync(jar)) return [];
  const { hostname } = new URL(base);
  return fs
    .readFileSync(jar, "utf8")
    .split("\n")
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((f) => f.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: hostname, path: cookiePath }));
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: widths[0], height: 900 },
  deviceScaleFactor: 2,
  colorScheme: theme === "dark" ? "dark" : "light",
});
await context.addCookies(cookiesFromJar(jarPath, url));
const page = await context.newPage();
await page.goto(url, { waitUntil: "networkidle" });

for (const label of pressLabels ? pressLabels.split(",") : []) {
  let control = null;
  for (const role of ["button", "link"]) {
    const found = page.getByRole(role, { name: label, exact: true });
    if ((await found.count()) > 0) {
      control = found.first();
      break;
    }
  }
  if (control === null) throw new Error(`no control answers to ${label}`);
  await control.click();
  await page.waitForTimeout(1200);
}

const measure = (sel) => page.evaluate((sel) => {
  const NBSP = String.fromCharCode(0xa0);
  const MARK = "·";
  const spell = (s) => s.replaceAll(NBSP, "[NB]").replaceAll(" ", "[SP]");
  const round = (n) => Math.round(n * 10) / 10;

  // A `<br>` IS A FACT BOUNDARY AND LEAVES NO TRACE IN THE FLAT TEXT, which is
  // D336. The walk used to ask for text nodes only, so two lines a component
  // drew with a `<br>` between them were concatenated with nothing between, and
  // a mark-free stretch split by one read as a fact that breaks. Measured on
  // `.recipe-stage-said` at 1440 in a 656 x 50 box: `초음파구성비율 H2SO4:H2O2
  // = 4:1` reported `lines: 2` at every width because `linesOf` renders its
  // lines that way. The break offsets are collected here and cut on below, so
  // such a stretch reads as the two facts it is.
  function textIndex(element) {
    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    );
    const nodes = [];
    const breaks = [];
    let text = "";
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === "BR") breaks.push(text.length);
        continue;
      }
      nodes.push({ node, start: text.length });
      text += node.data;
    }
    return { text, nodes, breaks };
  }

  function at(index, offset) {
    let hit = index.nodes[0];
    for (const entry of index.nodes) if (entry.start <= offset) hit = entry;
    return [hit.node, offset - hit.start];
  }

  function rectsOf(index, start, end) {
    const range = document.createRange();
    range.setStart(...at(index, start));
    range.setEnd(...at(index, end));
    return [...range.getClientRects()].filter((r) => r.width > 0);
  }

  const sameLine = (one, other) =>
    Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) >
    Math.min(one.height, other.height) / 2;

  function bandsOf(rects) {
    const bands = [];
    for (const rect of [...rects].sort((a, b) => a.top - b.top)) {
      const band = bands.find((held) => sameLine(held, rect));
      if (band === undefined) {
        bands.push({ top: rect.top, bottom: rect.bottom, height: rect.height });
        continue;
      }
      band.top = Math.min(band.top, rect.top);
      band.bottom = Math.max(band.bottom, rect.bottom);
      band.height = band.bottom - band.top;
    }
    return bands;
  }

  return [...document.querySelectorAll(sel)]
    .filter((node) => node.offsetParent !== null || node.getClientRects().length > 0)
    .map((element) => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const contentWidth =
        box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const index = textIndex(element);
      // Every run of [space-ish]?MARK[space-ish]? in the flat text, whichever
      // spelling the surface used, so one probe reads both sides of the change.
      const marks = [];
      for (let i = 0; i < index.text.length; i += 1) {
        if (index.text[i] !== MARK) continue;
        let start = i;
        while (start > 0 && (index.text[start - 1] === " " || index.text[start - 1] === NBSP))
          start -= 1;
        let end = i + 1;
        while (end < index.text.length && (index.text[end] === " " || index.text[end] === NBSP))
          end += 1;
        marks.push({ markAt: i, start, end });
      }
      const separators = marks.map(({ markAt, start, end }) => {
        const markRects = rectsOf(index, markAt, markAt + 1);
        const beforeRects = start > 0 ? rectsOf(index, 0, start) : [];
        const lastBefore = beforeRects.length ? beforeRects[beforeRects.length - 1] : null;
        const mark = markRects.length ? markRects[0] : null;
        return {
          separator: spell(index.text.slice(start, end)),
          markTopPx: mark ? round(mark.top) : null,
          markBottomPx: mark ? round(mark.bottom) : null,
          markLeftPx: mark ? round(mark.left) : null,
          factBeforeTopPx: lastBefore ? round(lastBefore.top) : null,
          factBeforeBottomPx: lastBefore ? round(lastBefore.bottom) : null,
          factBeforeRightPx: lastBefore ? round(lastBefore.right) : null,
          // The defect: the mark shares no line with the fact it follows and
          // sits below it, so the line it is on begins with it.
          markBeginsLine:
            mark !== null &&
            lastBefore !== null &&
            !sameLine(mark, lastBefore) &&
            mark.top > lastBefore.top,
        };
      });
      // The facts are what is left between the separators and the `<br>`s. A
      // break is a zero-width boundary, so it contributes the same offset twice
      // and the pair reading below steps over it without producing an empty
      // fact.
      const cuts = [
        0,
        ...marks.flatMap(({ start, end }) => [start, end]),
        ...index.breaks.flatMap((at) => [at, at]),
        index.text.length,
      ].sort((a, b) => a - b);
      const facts = [];
      for (let i = 0; i < cuts.length; i += 2) {
        const [start, end] = [cuts[i], cuts[i + 1]];
        if (end <= start) continue;
        const rects = rectsOf(index, start, end);
        facts.push({
          fact: spell(index.text.slice(start, end)),
          lines: bandsOf(rects).length,
          rects: rects.length,
          topPx: rects.length ? round(rects[0].top) : null,
          leftPx: rects.length ? round(rects[0].left) : null,
          widthPx: round(rects.reduce((sum, r) => sum + r.width, 0)),
        });
      }
      return {
        boxPx: `${round(box.width)} x ${round(box.height)}`,
        contentWidthPx: round(contentWidth),
        text: spell(index.text),
        facts,
        separators,
        brokenFacts: facts.filter((f) => f.lines > 1).map((f) => f.fact),
        marksBeginningALine: separators.filter((s) => s.markBeginsLine).length,
      };
    });
}, sel);

const tally = (elements) => elements.reduce((sum, e) => sum + e.marksBeginningALine, 0);
const readings = [];
for (const width of widths) {
  await page.setViewportSize({ width, height: 900 });
  const elements = await measure(selector);
  readings.push({ width, marksBeginningALine: tally(elements), elements });
}

await browser.close();
const one = readings[0];
console.log(
  JSON.stringify(
    readings.length === 1
      ? {
          url,
          selector,
          theme,
          width: one.width,
          marksBeginningALine: one.marksBeginningALine,
          elements: one.elements,
        }
      : {
          url,
          selector,
          theme,
          widths,
          marksBeginningALine: readings.reduce((sum, r) => sum + r.marksBeginningALine, 0),
          widthsWithAMarkBeginningALine: readings
            .filter((r) => r.marksBeginningALine > 0)
            .map((r) => r.width),
          byWidth: readings,
        },
    null,
    1,
  ),
);
