// What a machine works on, through the running app: 증착 가능 금속 leads a metal
// deposition machine's card and 식각 가능 물질 an etcher's, each reading the same
// as the machine's own page, neither on a machine of another process, and a
// tick made in the edit dialog reaches the card.
//
// Usage, after equipment-scene.sh on a fresh instance (its accounts are assumed):
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u330-works-on-probe.mjs [shot dir]
//
// Exits 1 when any check fails.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const CF = path.join(path.dirname(fileURLToPath(import.meta.url)), "../control-fab");
const LIST = `http://127.0.0.1:${PORT}/equipment`;
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

function signIn(username, password) {
  execFileSync(CF, ["account-login", username, password], { stdio: "ignore" });
}
/** `control-fab api` prints the body and then the status. */
function api(method, route, body) {
  const said = execFileSync(CF, ["api", method, route, JSON.stringify(body)], { encoding: "utf8" });
  return JSON.parse(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1));
}

signIn("admin_u305", "AdminPass_123");
const option = (catalogKey, label, labelEn = "", details = null) =>
  api("POST", "/api/beta/admin/catalog", { catalogKey, label, labelEn, details }).option.id;
const metal = Object.fromEntries(
  [["Ag"], ["Al"], ["Au"], ["Cr"], ["Ni"], ["Pt"], ["Ti"], ["니크롬", "Nichrome"]].map(([ko, en]) => [ko, option("metal", ko, en)]),
);
const recipe = option("deposition_recipe", "Ti/Au 증착", "Ti/Au evaporation");
const film = option("film", "PE SiN");
option("substrate", "SiN on SiO2", "", { subMaterial: "Si", lowerOxideThicknessUm: 3, topMaterial: "Si3N4", topThicknessNm: 300 });

signIn("operator_u305", "OperatorPass_123");
const machine = (group, name, extra = {}) =>
  api("POST", "/api/beta/equipment", {
    group,
    name,
    institution: "Fab A",
    info: "",
    spec: [],
    capabilities: [],
    method: null,
    directUse: true,
    sampleSizes: ["piece", "4in"],
    substrates: ["silicon"],
    etchMaterials: [],
    ...extra,
  }).equipment.id;
const id = {
  many: machine("metal_deposition", "Evaporator A", {
    method: "ebeam",
    capabilities: [recipe, ...Object.values(metal)],
    spec: [{ item: "도가니", value: "6개", main: true }],
  }),
  one: machine("metal_deposition", "Evaporator B", { method: "ebeam", capabilities: [metal.Au] }),
  none: machine("metal_deposition", "Evaporator C", { method: "ebeam" }),
  sputter: machine("metal_deposition", "Sputter A", { method: "sputter", capabilities: [metal.Al, metal.Cr, metal.Pt] }),
  etcher: machine("etch", "Etcher A", { etchMaterials: ["Si", "SiO2", "Si3N4", "LiNbO3", "Sapphire", "Lithium tantalate"] }),
  etcherNone: machine("etch", "Etcher B"),
  cvd: machine("cvd", "PECVD A", { capabilities: [film] }),
  saw: machine("dicing", "Saw A"),
};
signIn("admin_u305", "AdminPass_123");
const version = execFileSync(CF, ["catalog-version", String(metal.Cr)], { encoding: "utf8" }).trim();
const { outcome } = api("DELETE", `/api/beta/admin/catalog/${metal.Cr}`, { confirmName: "Cr", version });
signIn("operator_u305", "OperatorPass_123");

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

async function open(url, width, theme, lang) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  await context.addCookies([...cookies, { name: "lang", value: lang, domain: "127.0.0.1", path: "/" }]);
  const page = await context.newPage();
  page.problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  await page.goto(url, { waitUntil: "networkidle" });
  return page;
}

/** Each card's facts by machine name, as `term: value`, and the lines the first term takes. */
const cardsOf = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll(".equipment-card")].map((card) => {
        const text = (node) => node.textContent.replace(/\s+/g, " ").trim();
        const terms = [...card.querySelectorAll("dt")];
        const range = document.createRange();
        range.selectNodeContents(terms[0]);
        return [
          text(card.querySelector("h2")),
          {
            facts: terms.map((term) => `${text(term)}: ${text(term.nextElementSibling)}`),
            termLines: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size,
          },
        ];
      }),
    ),
  );
const pageFact = (page, term) =>
  page.evaluate(
    (wanted) =>
      [...document.querySelectorAll(".slot-facts dt")]
        .filter((dt) => dt.textContent === wanted)
        .map((dt) => dt.nextElementSibling.textContent.replace(/\s+/g, " ").trim()),
    term,
  );
async function sound(page, at) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`${at}: overflow 0, problems []`, overflow === 0 && page.problems.length === 0, { overflow, problems: page.problems });
}
async function shot(page, name) {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
}

const WORDS = {
  ko: { metals: "증착 가능 금속", etched: "식각 가능 물질", sizes: "대응 가능 사이즈", film: "박막", none: "지정 안 함", nichrome: "니크롬" },
  en: { metals: "Depositable metals", etched: "Etchable materials", sizes: "Sample sizes", film: "Film", none: "Not stated", nichrome: "Nichrome" },
};
const ETCHED = "LiNbO3 · Lithium tantalate · Sapphire · Si · Si3N4 · SiO2";

check("a metal two machines still link is archived rather than erased", outcome.kind === "archived", outcome);

for (const width of [1440, 400])
  for (const theme of ["light", "dark"])
    for (const lang of ["ko", "en"]) {
      const at = `${width} ${theme} ${lang}`;
      const say = WORDS[lang];
      const wanted = {
        metal_deposition: {
          "Evaporator A": `${say.metals}: Ag · Al · Au · Cr · Ni · Pt · Ti · ${say.nichrome}`,
          "Evaporator B": `${say.metals}: Au`,
          "Evaporator C": `${say.metals}: ${say.none}`,
          "Sputter A": `${say.metals}: Al · Cr · Pt`,
        },
        etch: { "Etcher A": `${say.etched}: ${ETCHED}`, "Etcher B": `${say.etched}: ${say.none}` },
      };
      const read = {};
      for (const [group, first] of Object.entries(wanted)) {
        const page = await open(`${LIST}?tab=${group}`, width, theme, lang);
        const cards = await cardsOf(page);
        Object.assign(read, cards);
        for (const [name, fact] of Object.entries(first))
          check(`${at}: ${name}'s card leads with ${fact}`, cards[name].facts[0] === fact && cards[name].facts[1].startsWith(say.sizes), {
            facts: cards[name].facts,
            termLines: cards[name].termLines,
          });
        await sound(page, `${at}: ${group} cards`);
        await shot(page, `cards-${group}-${width}-${theme}-${lang}`);
        await page.context().close();
      }
      for (const [group, name] of [["cvd", "PECVD A"], ["dicing", "Saw A"]]) {
        const page = await open(`${LIST}?tab=${group}`, width, theme, lang);
        const { facts } = (await cardsOf(page))[name];
        check(`${at}: ${name}'s card has the two facts it had`, facts.length === 2 && facts[0].startsWith(say.sizes), facts);
        await sound(page, `${at}: ${group} cards`);
        await shot(page, `cards-${group}-${width}-${theme}-${lang}`);
        await page.context().close();
      }
      for (const [key, name, term] of [
        ["many", "Evaporator A", say.metals],
        ["none", "Evaporator C", say.metals],
        ["etcher", "Etcher A", say.etched],
        ["etcherNone", "Etcher B", say.etched],
      ]) {
        const page = await open(`${LIST}/${id[key]}`, width, theme, lang);
        const values = await pageFact(page, term);
        check(`${at}: ${name}'s page says what its card says`, values.length === 1 && read[name].facts[0] === `${term}: ${values[0]}`, values);
        await sound(page, `${at}: ${name}'s page`);
        await shot(page, `page-${key}-${width}-${theme}-${lang}`);
        await page.context().close();
      }
      const page = await open(`${LIST}/${id.cvd}`, width, theme, lang);
      check(`${at}: PECVD A's page names its film and no metal`, String(await pageFact(page, say.film)) === "PE SiN" && (await pageFact(page, say.metals)).length === 0);
      await sound(page, `${at}: PECVD A's page`);
      await page.context().close();
    }

for (const [key, name, group, term, boxes, value] of [
  ["none", "Evaporator C", "metal_deposition", WORDS.ko.metals, ["Ti", "Au"], "Au · Ti"],
  ["etcherNone", "Etcher B", "etch", WORDS.ko.etched, ["SiO2"], "SiO2"],
]) {
  const page = await open(`${LIST}/${id[key]}`, 1440, "light", "ko");
  await page.getByRole("button", { name: `${name} · 수정` }).click();
  for (const box of boxes) await page.getByRole("checkbox", { name: `${term} · ${box}`, exact: true }).check();
  await page.getByRole("checkbox", { name: `${term} · ${boxes[0]}`, exact: true }).scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: path.join(shots, `dialog-${key}.png`) });
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await page.waitForFunction(([t, v]) => [...document.querySelectorAll(".slot-facts dt")].some((dt) => dt.textContent === t && dt.nextElementSibling.textContent.replace(/\s+/g, " ") === v), [term, value], { timeout: 10_000 }).catch(() => {});
  check(`${name}: a tick reaches its page without a reload`, String(await pageFact(page, term)) === value, await pageFact(page, term));
  await page.getByRole("link", { name: "공정 장비로 돌아가기" }).click();
  await page.waitForURL(new RegExp(`tab=${group}`));
  await page.waitForSelector(".equipment-card");
  const { facts } = (await cardsOf(page))[name];
  check(`${name}: and its card, by the page's own way back`, facts[0] === `${term}: ${value}`, facts);
  await sound(page, `${name}: after the save`);
  await shot(page, `cards-after-tick-${key}`);
  await page.context().close();
}

await browser.close();
console.log(failed.length === 0 ? "all checks passed" : `${failed.length} failed`);
process.exit(failed.length === 0 ? 0 : 1);
