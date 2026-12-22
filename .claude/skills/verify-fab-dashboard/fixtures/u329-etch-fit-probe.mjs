// The etch fit's graph on an etcher's page, through the running app: one group
// with a dead time, a full etch and a cleared mask, one group of a single time,
// and one with nothing to fit, which since u332 is points on axes and no line. Each graph is measured where the browser drew it
// and shot at two widths, in both themes and both languages.
//
// Usage, after equipment-scene.sh, whose accounts it assumes:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u329-etch-fit-probe.mjs [shot dir]
//
// It seeds its own machines, recipes and flows once and finds them on a second
// run. Every figure is invented. Exits 1 when any check fails.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const CF = path.join(path.dirname(fileURLToPath(import.meta.url)), "../control-fab");
const BASE = `http://127.0.0.1:${PORT}`;
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

const sql = (query) => execFileSync(CF, ["sql", query], { encoding: "utf8" }).trim();
function cookiesOf(username, password) {
  execFileSync(CF, ["account-login", username, password], { stdio: "ignore" });
  return fs
    .readFileSync(path.join(DIR, "jar.txt"), "utf8")
    .split("\n")
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((f) => f.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));
}
const accounts = {
  designer: cookiesOf("designer_u305", "DesignPass_123"),
  operator: cookiesOf("operator_u305", "OperatorPass_123"),
  admin: cookiesOf("admin_u305", "AdminPass_123"),
};

async function must(who, method, at, body) {
  const response = await fetch(`${BASE}${at}`, {
    method,
    headers: {
      "content-type": "application/json",
      origin: BASE,
      cookie: accounts[who].map((c) => `${c.name}=${c.value}`).join("; "),
    },
    body: JSON.stringify(body),
  });
  const answer = await response.json();
  if (response.status >= 400) throw new Error(`${method} ${at} ${response.status} ${JSON.stringify(answer)}`);
  return answer;
}

const draft = (group, name) => ({
  group, name, institution: "Fab A", info: "", spec: [], capabilities: [], method: null, directUse: true,
  sampleSizes: [], substrates: [], etchMaterials: [],
});

async function seed() {
  const machine = async (group, name) =>
    (await must("operator", "POST", "/api/beta/equipment", draft(group, name))).equipment.id;
  const etcher = await machine("etch", "Etcher Fit A");
  const profiler = await machine("measurement", "Profiler Fit");
  const option = async (catalogKey, label, details = null) => {
    await must("admin", "POST", "/api/beta/admin/catalog", { catalogKey, label, labelEn: label, details });
    return Number(sql(`SELECT id FROM step_catalog_options WHERE catalog_key='${catalogKey}' AND label='${label}'`));
  };
  const resist = { kind: "listed", optionId: await option("resist", "ZEP Fit") };
  const recipeA = { kind: "listed", optionId: await option("etch_chemistry", "Fluorine etch A", { etchRateNmPerMin: 90 }) };
  const recipeB = { kind: "listed", optionId: await option("etch_chemistry", "Fluorine etch B") };
  const stack = {
    kind: "listed",
    optionId: await option("substrate", "Nitride 300", { topMaterial: "Si3N4", topThicknessNm: 300 }),
  };
  const glass = { kind: "typed", text: "nitride on glass" };

  const flow = (command) => must("designer", "POST", "/api/beta/flows", command);
  // `at` is the stored UTC time of the step's mark, null for a step nobody has marked.
  const etch = async (name, at, { t, a, b = null, recipe = recipeA, substrate = stack }) => {
    const chip = (await flow({ type: "create_chip", name, layoutId: null, ebeamMode: "self_run", substrate })).chip.id;
    const step = (await flow({ type: "add_step", chipId: chip, stepType: "etch", atPosition: 1 })).step.id;
    await flow({ type: "set_flow_progress", chipId: chip, doneThrough: 1 });
    await flow({
      type: "set_step", stepId: step, note: null, equipmentId: etcher, measuredEquipmentId: profiler,
      plannedParams: { durationS: t, resistThicknessNm: 400 },
      plannedMaterials: { etch_chemistry: recipe, resist },
      actualParams: { stepHeightAfterStripNm: a, ...(b === null ? {} : { stepHeightBeforeStripNm: b }) },
    });
    if (at !== null) await flow({ type: "set_chip_completion", chipId: chip, completed: true });
    sql(`UPDATE flow_steps SET completed_at = ${at === null ? "NULL" : `'${at}'`} WHERE id = ${step}`);
  };

  await etch("run 90 a", "2026-03-10 03:00:00", { t: 90, a: 86, b: 370 });
  await etch("run 90 b", "2026-03-12 03:00:00", { t: 90, a: 93, b: 380 });
  await etch("run 150", "2026-03-15 03:00:00", { t: 150, a: 171, b: 360 });
  await etch("run 210", "2026-03-20 03:00:00", { t: 210, a: 262, b: 355 });
  await etch("run undated", null, { t: 150, a: 181, b: 372 });
  await etch("run through", "2026-03-21 03:00:00", { t: 270, a: 335 });
  await etch("run cleared", "2026-03-22 03:00:00", { t: 240, a: 268, b: 268 });
  for (const [index, a] of [150, 158, 163].entries())
    await etch(`run glass ${index + 1}`, "2026-04-02 03:00:00", { t: 120, a, substrate: glass });
  await etch("run B through", "2026-04-03 03:00:00", { t: 300, a: 340, recipe: recipeB });
}

if (sql("SELECT COUNT(*) FROM equipment WHERE name='Etcher Fit A'") === "0") await seed();
const etcher = Number(sql("SELECT id FROM equipment WHERE name='Etcher Fit A'"));

const browser = await chromium.launch();
async function open(width, theme, lang) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, deviceScaleFactor: 2 });
  await context.addCookies([...accounts.designer, { name: "lang", value: lang, domain: "127.0.0.1", path: "/" }]);
  const page = await context.newPage();
  page.problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  await page.goto(`${BASE}/equipment/${etcher}`, { waitUntil: "networkidle" });
  return page;
}
/** One element out of the whole page, so the sticky bar stays at the top of the page and out of the shot. */
async function shoot(page, target, name) {
  if (!shots) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  const clip = await target.boundingBox();
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true, clip });
}

/** Every graph's boxes, measured where they are drawn. */
const measure = () => {
  const box = (node) => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    return { left, right, top, bottom };
  };
  const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  return [...document.querySelectorAll(".etch-fit-graph")].map((graph) => {
    const svg = graph.querySelector(".etch-fit-plot > svg");
    const texts = [...svg.querySelectorAll("text")].map((node) => ({ said: node.textContent, box: box(node) }));
    const marks = [...svg.querySelectorAll(".etch-fit-point")];
    const label = texts.find((text) => /nm\/min/.test(text.said));
    const collisions = texts.flatMap((text, at) =>
      texts.slice(at + 1).filter((other) => meets(text.box, other.box)).map((other) => `${text.said} / ${other.said}`),
    );
    graph.scrollIntoView({ block: "center" });
    const centre = (mark) => {
      const at = box(mark);
      return [(at.left + at.right) / 2, (at.top + at.bottom) / 2];
    };
    const apart = (a, b) => Math.hypot(centre(a)[0] - centre(b)[0], centre(a)[1] - centre(b)[1]);
    // A mark whose centre another mark is painted over cannot answer there, so only the ones in the clear are asked.
    const clear = marks.filter((mark) => marks.every((other) => other === mark || apart(mark, other) > 6));
    const answers = clear.map((mark) => {
      const hit = document.elementFromPoint(...centre(mark));
      return hit?.querySelector("title")?.textContent === mark.querySelector("title").textContent;
    });
    return {
      name: svg.getAttribute("aria-label").replaceAll("\u00a0", " "),
      width: Math.round(graph.getBoundingClientRect().width),
      column: Math.round(graph.parentElement.getBoundingClientRect().width),
      filled: svg.querySelectorAll(".etch-fit-point:not(.etch-fit-left-out)").length,
      hollow: svg.querySelectorAll(".etch-fit-left-out").length,
      legend: graph.querySelector(".etch-fit-legend")?.textContent ?? null,
      hit: Math.min(...[...svg.querySelectorAll(".etch-fit-hit")].map((node) => node.getBoundingClientRect().width)),
      titles: [...svg.querySelectorAll(".etch-fit-hit title")].map((node) => node.textContent.replaceAll("\u00a0", " ")),
      collisions,
      fitted: label !== undefined && svg.querySelector(".etch-fit-line") !== null,
      labelOnMarks: label === undefined ? 0 : marks.filter((mark) => meets(label.box, box(mark))).length,
      inside: texts.every((text) => text.box.left >= 0 && text.box.right <= document.documentElement.clientWidth),
      ownTitles: answers.length > 0 && answers.every(Boolean),
      tickPx: getComputedStyle(svg.querySelector("text")).fontSize,
    };
  });
};

for (const lang of ["ko", "en"])
  for (const theme of ["light", "dark"])
    for (const width of [1440, 400]) {
      const at = `${width} ${theme} ${lang}`;
      const page = await open(width, theme, lang);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const graphs = await page.evaluate(measure);
      const groups = await page.locator(".equipment-etch-group").count();
      const [mixed, single, bare] = [graphs.find((g) => g.fitted && g.hollow > 0), graphs.find((g) => g.hollow === 0), graphs.find((g) => !g.fitted)];
      check(`${at}: a graph per group, with no line where nothing was fitted`, groups === 3 && graphs.length === 3 && bare?.filled === 0 && bare.hollow === 1, [groups, graphs.length, bare?.hollow]);
      check(`${at}: overflow 0, problems []`, overflow === 0 && page.problems.length === 0, [overflow, page.problems]);
      check(
        `${at}: nothing collides, every mark answers for itself, 24px to hit`,
        graphs.every((g) => g.collisions.length === 0 && g.labelOnMarks === 0 && g.inside && g.ownTitles && g.hit >= 24 && g.tickPx === "12px"),
        graphs.map(({ collisions, labelOnMarks, inside, ownTitles, hit, tickPx }) => ({ collisions, labelOnMarks, inside, ownTitles, hit, tickPx })),
      );
      check(`${at}: at most 480 wide, the whole column on a phone`, graphs.every((g) => g.width === Math.min(480, g.column)), graphs.map((g) => [g.width, g.column]));
      check(`${at}: five filled and two hollow with a legend, three filled and none`, mixed?.filled === 5 && mixed.hollow === 2 && mixed.legend !== null && single?.filled === 3 && single.legend === null);
      if (theme === "light" && width === 1440) for (const { name, titles } of graphs) console.log(name, titles);
      await shoot(page, page.locator(".equipment-etch"), `section-${width}-${theme}-${lang}`);
      for (const [index, graph] of (await page.locator(".etch-fit-graph").all()).entries())
        await shoot(page, graph, `graph-${index + 1}-${width}-${theme}-${lang}`);
      if (shots && theme === "light") await page.screenshot({ path: path.join(shots, `page-${width}-${lang}.png`), fullPage: true });
      await page.context().close();
    }

await browser.close();
if (failed.length > 0) {
  console.error(`${failed.length} failed`);
  process.exit(1);
}
