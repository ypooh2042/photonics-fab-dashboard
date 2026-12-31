// What only a browser can say about a flow file: that nothing goes in differently
// from what the file said without being on the screen first, that a preview which
// went stale is replaced and not acted on, that the layer warning follows the
// layout, and that a download says what it could not write. What was stored is
// read out of the database.
//
// It CHANGES the scene: run it once at each width, after flow-file-scene.sh.
//
// Usage:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<this skill>/playwright.mjs \
//     node .claude/skills/verify-fab-dashboard/fixtures/flow-file-probe.mjs <width> [shot dir]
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
const BASE = `http://127.0.0.1:${PORT}`;
const width = Number(process.argv[2] ?? 1440);
const shots = process.argv[3];
if (shots) fs.mkdirSync(shots, { recursive: true });

const cookies = fs
  .readFileSync(path.join(DIR, "jar.txt"), "utf8")
  .split("\n")
  .map((line) => line.replace(/^#HttpOnly_/, ""))
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => line.split("\t"))
  .filter((f) => f.length >= 7)
  .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));

const sql = (query) =>
  execFileSync("sqlite3", [`file:${DIR}/data/fab_dashboard.sqlite?mode=ro`, query], { encoding: "utf8" }).trim();
const versionOf = (id) => execFileSync(CF, ["catalog-version", String(id)], { encoding: "utf8" }).trim();
const chips = () => Number(sql("SELECT COUNT(*) FROM chips"));

const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
await context.addCookies([...cookies, { name: "lang", value: "ko", domain: "127.0.0.1", path: "/" }]);
const page = await context.newPage();
page.setDefaultTimeout(8000);
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
page.on("pageerror", (e) => problems.push(String(e)));

const button = (name) => page.getByRole("button", { name, exact: true });
const dialog = page.locator("dialog[open]");
// A figure and its unit are held together by a no-break space, which is not what is asked about here.
const says = async (text) => (await dialog.innerText()).replaceAll("\u00a0", " ").includes(text);
async function shot(name) {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}-${width}.png`) });
}
async function open() {
  await page.goto(`${BASE}/chips`, { waitUntil: "networkidle" });
  await button("새 공정 플로우 · 추가").click();
  await dialog.getByRole("button", { name: "파일 입력", exact: true }).click();
}
async function getJson() {
  await page.getByRole("button", { name: / · 플로우 도구$/ }).click();
  await page.getByRole("menuitem", { name: "JSON 받기", exact: true }).click();
}
const put = (file) =>
  dialog.locator('input[type="file"]').setInputFiles({
    name: "flow.json",
    mimeType: "application/json",
    buffer: Buffer.isBuffer(file) ? file : Buffer.from(typeof file === "string" ? file : JSON.stringify(file, null, 2)),
  });
async function saved(press) {
  const [download] = await Promise.all([page.waitForEvent("download"), press()]);
  return fs.readFileSync(await download.path(), "utf8");
}
const flow = (steps, more = {}) => ({
  format: "fab-flow",
  version: 1,
  name: `파일 플로우 ${width}`,
  ebeam: "self_run",
  substrate: "보기 기판",
  ...more,
  steps,
});
const spill = () =>
  page.evaluate(() => {
    const open = document.querySelector("dialog[open]");
    return document.documentElement.scrollWidth - innerWidth + (open ? open.scrollWidth - open.clientWidth : 0);
  });

// 1. The guide and the example, and the example as it came.
await open();
const guide = await saved(() => page.getByRole("link", { name: "설명서 받기", exact: true }).click());
check("the guide says what leaving out the layers does", guide.includes("전체 패턴 레이어"));
check("the guide gives both routes", guide.includes("‘내 공정’에서 +") && guide.includes("‘파일 입력’") && guide.includes("⁝ 메뉴에서 ‘JSON 받기’"));
const example = await saved(() => page.getByRole("link", { name: "예시 받기", exact: true }).click());
await put(example);
await button("공정 플로우 추가").waitFor();
check("the example reads clean as it came", true);
check("and none of its own names is pointed out", !(await says("목록에 없는 이름이라")));

// 2. Everything wrong with a file, at once, with the names it could have meant.
await button("다른 파일 넣기").click();
await put(
  flow([
    { type: "cleaning", params: { stages: [{ cleaning_chemistry: "겹친 이름" }] } },
    { type: "etch", equipment: "Solo", params: { pebC: 100 } },
    { type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 200, layers: ["1/0", "1/0", "100/0"] }] } },
    { type: "metal_deposition", params: { stages: [{ metal: "보기 금속", thicknessNm: 5 }] } },
    { type: "photolitho", materials: { photo_recipe: "보기 옛 노광" } },
  ]),
);
await button("오류 복사").waitFor();
check("two languages' one name is asked about", await says('"First"'));
check("one name at two places is asked about", await says("Solo · Fab B"));
check("a layer named twice is refused", await says("같은 레이어를 두 번"));
check("the field block is refused", await says("필드 블록 레이어라"));
check("a stage's hidden box says what it waits for", await says('"method"'));
check("a recipe that fills in what the step does not offer is refused", await says('레지스트 이름("보기 옛 레지스트")을 이 스텝에서는'));
check("no flow can be made of it", (await button("공정 플로우 추가").count()) === 0);
await button("오류 복사").scrollIntoViewIfNeeded();
await shot("problems");
await dialog.getByText("보기 옛 레지스트").evaluate((line) => line.scrollIntoView({ block: "center" }));
await shot("problems-recipe-material");
check("nothing spills sideways", (await spill()) <= 0, await spill());

// 2b. A file in another encoding. The two letters in the note are CP949.
const [head, tail] = JSON.stringify(flow([{ type: "dicing", note: "@@" }], { name: "x", substrate: "x" })).split("@@");
await put(Buffer.concat([Buffer.from(head), Buffer.from([0xbc, 0xbc, 0xc1, 0xa4]), Buffer.from(tail)]));
await dialog.getByText("UTF-8로 저장해서").waitFor();
check("a file that is not UTF-8 is refused before it is checked", (await button("공정 플로우 추가").count()) === 0);
// To its end: the buttons stay over the last lines, and a line under them counts as in view.
await dialog.evaluate((element) => element.scrollTo(0, element.scrollHeight));
await shot("not-utf8");

// 3. The preview: the recipe's figures, the open dose, and the layer that follows the layout.
await put(
  flow(
    [
      { type: "cleaning", materials: { cleaning_recipe: "보기 표준 세정" } },
      { type: "ebeam_litho", params: { exposures: [{ doseUcCm2: 200, layers: ["99/0"] }, { doseUcCm2: 240 }] } },
      { type: "cvd", materials: { film: "보기 고정 막" }, params: { thicknessNm: null } },
      { type: "photolitho", materials: { resist: { typed: "새 레지스트" } }, params: { exposureMjCm2: 220 } },
      { type: "resist_coating", params: { stages: [{ resist: "보기 레지스트", thicknessNm: 300 }] } },
      { type: "etch", materials: { resist: "보기 레지스트" }, params: { hardBakeC: null, resistThicknessNm: null } },
    ],
    { layout: "no-markers.gds" },
  ),
);
await button("공정 플로우 추가").waitFor();
check("what the recipe filled is said", await says("레시피에서 채운 칸"));
check("a dose without layers reads as every layer", await says("전체 레이어"));
check("and is pointed out beside one that names some", await says("다른 도즈에 적은 레이어에도"));
check("a photo step without layers does too", await says("노광할 레이어 전체 레이어"));
check("a thickness the list fixes is shown", (await says("두께 77 nm")) && (await says("목록이 정한 값: 두께 (nm)")));
check("and the null in its box is answered", await says("비울 수 없는 칸이라 목록에 정해진 값(77)"));
const opens = "비워 둔 칸에 편집기가 채울 값: 하드 베이크 여부 예 · 하드 베이크 110 °C · 하드 베이크 시간 60 s · 레지스트 두께 300 nm";
check("what the editor will fill an etch in with is said", await says(opens));
check("a typed name is called typed", (await says("새 레지스트 · 직접 입력")) && !(await says("새 레지스트 · 목록에 없음")));
const missing = "레이아웃에 없는 레이어";
check("the file's own layout is chosen", (await dialog.locator('[aria-pressed="true"]').innerText()).includes("no-markers.gds"));
check("a layer that layout does not draw is warned of", await says(missing));
await shot("preview-top");
const [warned, firstStep] = await Promise.all(
  [dialog.getByText(missing).first(), dialog.locator(".flow-readout")].map((part) => part.boundingBox()),
);
await dialog.getByText("비워 둔 칸에 편집기가").evaluate((line) => line.scrollIntoView({ block: "center" }));
await shot("preview-etch-defaults");
check("above the steps, where a long flow cannot hide it", warned.y < firstStep.y);
await dialog.getByText(missing).last().scrollIntoViewIfNeeded();
await shot("preview-layer-warning");
await dialog.getByRole("button", { name: /^fits\.gds/ }).click();
check("the warning goes with a layout that draws it", !(await says(missing)));
await dialog.getByRole("button", { name: /^레이아웃 없음/ }).click();
check("and there is none with no layout", !(await says(missing)));
await dialog.getByRole("button", { name: /^no-markers\.gds/ }).click();
check("and it is back with the first", await says(missing));
check("nothing spills sideways", (await spill()) <= 0, await spill());

// 4. The recipe is corrected behind an open preview.
await dialog.locator('input[type="text"]').fill(`고친 이름 ${width}`);
const recipe = JSON.parse(
  sql("SELECT json_object('id', id, 'details', json(details_json)) FROM step_catalog_options WHERE label = '보기 표준 세정'"),
);
const [stage] = recipe.details.stages;
const minutes = stage.durationMin + 5;
const patched = await context.request.patch(`${BASE}/api/beta/admin/catalog/${recipe.id}`, {
  data: { version: versionOf(recipe.id), label: "보기 표준 세정", labelEn: "Example clean", details: { stages: [{ ...stage, durationMin: minutes }] } },
});
check("the recipe was corrected", patched.ok(), patched.status());
const before = chips();
problems.length = 0;
await button("공정 플로우 추가").click();
await dialog.getByRole("alert").waitFor();
check("nothing was made", chips() === before);
check("the preview says it changed", await says("달라"), await dialog.getByRole("alert").innerText());
check("and shows the new figure", await says(`${minutes} 분`));
check("the name typed here stayed", (await dialog.locator('input[type="text"]').inputValue()) === `고친 이름 ${width}`);
check("and so did the layout", (await dialog.locator('[aria-pressed="true"]').innerText()).includes("no-markers.gds"));
await shot("preview-changed");
// The refusal is a 409, which the browser itself writes to the console.
check("the 409 is the only thing the console holds", problems.every((said) => said.includes("409")), problems);
problems.length = 0;

// 4b. The same figures under another name: the solution the recipe uses is renamed.
const solution = JSON.parse(
  sql("SELECT json_object('id', id, 'label', label, 'labelEn', label_en, 'details', json(details_json)) FROM step_catalog_options WHERE label_en = 'Example solution'"),
);
const renamed = `보기 용액 ${width}-${minutes}`; // a new name on every run, or there is nothing to refuse
const rename = await context.request.patch(`${BASE}/api/beta/admin/catalog/${solution.id}`, {
  data: { ...solution, id: undefined, version: versionOf(solution.id), label: renamed },
});
check("the solution was renamed", rename.ok(), rename.status());
const told409 = page.waitForResponse((answer) => answer.url().endsWith("/api/beta/flows") && answer.status() === 409);
const again = page.waitForResponse((answer) => answer.url().endsWith("/flows/file/check"));
await button("공정 플로우 추가").click();
await Promise.all([told409, again]);
await dialog.getByText(renamed).first().waitFor();
check("nothing was made under a name that was not shown", chips() === before);
await shot("preview-renamed");
problems.length = 0;

await button("공정 플로우 추가").click();
await page.waitForURL(/\/chips\/\d+$/);
await page.waitForLoadState("networkidle");
const made = Number(new URL(page.url()).pathname.split("/").pop());
check("the second press makes it", chips() === before + 1);
check(
  "with what the second preview showed",
  sql(`SELECT json_extract(planned_params, '$.stages[0].durationMin') FROM flow_steps WHERE chip_id = ${made} ORDER BY position LIMIT 1`) === String(minutes),
);
check(
  "the fixed thickness is in the row",
  sql(`SELECT json_extract(planned_params, '$.thicknessNm') FROM flow_steps WHERE chip_id = ${made} AND step_type = 'cvd'`) === "77",
);

const etched = () => sql(`SELECT planned_params FROM flow_steps WHERE chip_id = ${made} AND step_type = 'etch'`);
check("the etch the file emptied is made empty", etched() === "{}", etched());

// 5. Down again, in again, down again.
const once = await saved(getJson);
check("a typed name goes out as one", JSON.parse(once).steps[3].materials.resist.typed === "새 레지스트");
await open();
await put(once);
await button("공정 플로우 추가").waitFor();
await button("공정 플로우 추가").click();
await page.waitForURL(/\/chips\/\d+$/);
await page.waitForLoadState("networkidle");
check("a download put back in downloads the same", (await saved(getJson)) === once);

// 5b. The editor fills the etch as the preview said it would, at a save of nothing but a note.
await page.goto(`${BASE}/chips/${made}`, { waitUntil: "networkidle" });
await page.getByText("식각", { exact: true }).filter({ visible: true }).last().click();
await page.getByLabel(/메모/).last().fill("메모만");
for (let tries = 0; tries < 20 && etched() === "{}"; tries += 1) await page.waitForTimeout(250);
const filled = JSON.parse(etched());
check(
  "a note on the etch saves what the preview said",
  filled.hardBake === "yes" && filled.hardBakeC === 110 && filled.hardBakeS === 60 && filled.resistThicknessNm === 300,
  filled,
);
await shot("editor-etch-defaults");

// 6. A machine no name picks out.
await page.goto(`${BASE}/chips/${sql("SELECT id FROM chips WHERE name = '쌍둥이 장비'")}`, { waitUntil: "networkidle" });
const twin = await saved(getJson);
check("the file leaves the machine out", !twin.includes("Twin"));
const told = page.getByRole("status").filter({ hasText: "Twin" });
await told.waitFor();
check("and the page says so", true, (await told.innerText()).replace(/\n+/g, " | "));
await told.scrollIntoViewIfNeeded();
await shot("download-notice");
check("nothing spills sideways", (await spill()) <= 0, await spill());

check("no console errors", problems.length === 0, problems);
await browser.close();
if (failed.length > 0) {
  console.log(`\n${failed.length} failed`);
  process.exit(1);
}
