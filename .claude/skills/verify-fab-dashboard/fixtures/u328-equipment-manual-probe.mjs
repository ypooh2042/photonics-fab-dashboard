// A machine's 사용법 PDF through the running app: an editor picks a generated
// PDF of about 40 MB on the page and it is stored, a reader's press saves the
// same bytes under the same Korean name, a refusal is said on the page, and the
// detail page is shot with and without a manual as both.
//
// Usage, after equipment-scene.sh and u327-equipment-gallery-scene.sh, whose
// machine 1 and accounts it assumes:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<playwright-core/index.js> \
//     node .claude/skills/verify-fab-dashboard/fixtures/u328-equipment-manual-probe.mjs [shot dir]
//
// Exits 1 when any check fails.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const CF = path.join(path.dirname(fileURLToPath(import.meta.url)), "../control-fab");
const MACHINE = `http://127.0.0.1:${PORT}/equipment/1`;
const MANUAL = `http://127.0.0.1:${PORT}/api/beta/equipment/1/manual`;
const NAME = "식각 장비 사용법 (개정 2).pdf";
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

function cookiesOf(username, password) {
  execFileSync(CF, ["account-login", username, password], { stdio: "ignore" });
  return fs
    .readFileSync(path.join(DIR, "jar.txt"), "utf8")
    .split("\n")
    // curl marks an httpOnly cookie by prefixing its domain field.
    .map((line) => line.replace(/^#HttpOnly_/, ""))
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t"))
    .filter((f) => f.length >= 7)
    .map(([, , cookiePath, , , name, value]) => ({ name, value, domain: "127.0.0.1", path: cookiePath }));
}
const accounts = {
  reader: cookiesOf("designer_u305", "DesignPass_123"),
  editor: cookiesOf("operator_u305", "OperatorPass_123"),
};

const browser = await chromium.launch();
const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

async function open(who, width = 1440, theme = "light", lang = "ko") {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  await context.addCookies([...accounts[who], { name: "lang", value: lang, domain: "127.0.0.1", path: "/" }]);
  const page = await context.newPage();
  page.problems = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && page.problems.push(m.text()));
  page.on("pageerror", (e) => page.problems.push(String(e)));
  await page.goto(MACHINE, { waitUntil: "networkidle" });
  return page;
}

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const LINK = 'a[href$="/manual"]';
const INPUT = 'input[name="manual"]';

async function shootAll(state) {
  for (const who of ["reader", "editor"])
    for (const width of [1440, 400])
      for (const theme of ["light", "dark"])
        for (const lang of ["ko", "en"]) {
          const at = `${state} ${who} ${width} ${theme} ${lang}`;
          const page = await open(who, width, theme, lang);
          const seen = await page.evaluate(
            ([link, input]) => {
              const box = document.querySelector(link)?.getBoundingClientRect();
              return {
                overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                link: document.querySelector(link)?.getAttribute("aria-label") ?? null,
                linkBottom: box ? Math.round(box.bottom) : null,
                upload: document.querySelector(input) !== null,
              };
            },
            [LINK, INPUT],
          );
          check(`${at}: overflow 0, problems []`, seen.overflow === 0 && page.problems.length === 0, page.problems);
          check(`${at}: the controls it should have`, (seen.link !== null) === (state === "with") && seen.upload === (who === "editor"), seen);
          if (seen.linkBottom !== null && width === 1440) check(`${at}: in view without scrolling`, seen.linkBottom <= 900);
          if (shots) await page.screenshot({ path: path.join(shots, `${state}-${who}-${width}-${theme}-${lang}.png`), fullPage: true });
          await page.context().close();
        }
}

const bytes = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(40_000_000)]);
const work = fs.mkdtempSync(path.join(DIR, "u328-"));
const file = path.join(work, NAME);
fs.writeFileSync(file, bytes);
const notPdf = path.join(work, "not-a-pdf.pdf");
fs.writeFileSync(notPdf, "<html></html>");
const tooLarge = path.join(work, "too-large.pdf");
fs.writeFileSync(tooLarge, Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(64 * 1024 * 1024)]));

const editor = await open("editor");
if ((await editor.locator(LINK).count()) > 0) {
  await editor.getByRole("button", { name: /PDF 삭제$/ }).click();
  await editor.locator(LINK).waitFor({ state: "detached" });
}
await shootAll("without");

for (const [refused, status, sentence] of [
  [notPdf, 400, "PDF를 읽을 수 없습니다"],
  [tooLarge, 413, "64 MiB까지"],
]) {
  const answered = editor.waitForResponse((r) => r.url() === MANUAL && r.request().method() === "POST");
  await editor.setInputFiles(INPUT, refused);
  const response = await answered;
  await editor.locator(".notice-error").waitFor();
  const said = await editor.locator(".notice-error").innerText();
  check(`${path.basename(refused)} is refused on the page`, response.status() === status && said.includes(sentence), [response.status(), said]);
}
if (shots) await editor.screenshot({ path: path.join(shots, "refused-too-large.png") });

const answered = editor.waitForResponse((r) => r.url() === MANUAL && r.request().method() === "POST", { timeout: 120_000 });
const uploadStarted = performance.now();
await editor.setInputFiles(INPUT, file);
const said = await editor.locator('.file-field [role="status"]').innerText();
if (shots) await editor.screenshot({ path: path.join(shots, "uploading.png") });
const stored = await answered;
const uploadMs = Math.round(performance.now() - uploadStarted);
await editor.locator(LINK).waitFor();
check("a 40 MB PDF uploads and the page says so meanwhile", stored.status() === 200 && said === "올리는 중...", {
  status: stored.status(),
  said,
  uploadMs,
  bytes: bytes.length,
});

const reader = await open("reader");
const saving = reader.waitForEvent("download");
const downloadStarted = performance.now();
await reader.locator(LINK).click();
const download = await saving;
const saved = fs.readFileSync(await download.path());
const downloadMs = Math.round(performance.now() - downloadStarted);
check("a reader's press saves the same bytes under the uploaded name", sha(saved) === sha(bytes) && download.suggestedFilename() === NAME, {
  name: download.suggestedFilename(),
  sent: sha(bytes),
  saved: sha(saved),
  downloadMs,
});
check("and stays on the machine's page", reader.url() === MACHINE);

const direct = await reader.request.get(MANUAL);
const headers = direct.headers();
check("the answer is an attachment nothing sniffs or keeps", direct.status() === 200 && headers["content-disposition"].startsWith("attachment;"), {
  status: direct.status(),
  ...Object.fromEntries(
    ["content-type", "content-length", "content-disposition", "x-content-type-options", "cache-control"].map((h) => [h, headers[h]]),
  ),
});
const readerWrite = await reader.request.post(MANUAL, { multipart: { file: { name: "m.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") } } });
const readerDelete = await reader.request.delete(MANUAL, { data: {} });
check("a reader can neither upload nor delete", readerWrite.status() === 403 && readerDelete.status() === 403);

await shootAll("with");

const small = path.join(work, "replacement.pdf");
fs.writeFileSync(small, "%PDF-1.7 replacement");
const manuals = () => fs.readdirSync(path.join(DIR, "data/equipment")).filter((name) => name.startsWith("m1-"));
const before = manuals();
await editor.setInputFiles(INPUT, small);
await editor.getByText("20 B", { exact: true }).waitFor();
check("a replacement leaves only its own file", before.length === 1 && manuals().length === 1 && manuals()[0] !== before[0], [before, manuals()]);
await editor.getByRole("button", { name: /PDF 삭제$/ }).click();
await editor.locator(LINK).waitFor({ state: "detached" });
check("deleting it takes the file and the download off", manuals().length === 0);

fs.rmSync(work, { recursive: true });
await browser.close();
console.log(failed.length === 0 ? "all checks passed" : `${failed.length} failed`);
process.exit(failed.length === 0 ? 0 : 1);
