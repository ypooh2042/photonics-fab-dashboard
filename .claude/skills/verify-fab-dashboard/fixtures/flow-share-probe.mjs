// What only a browser can say about sharing a flow: that a value typed a moment
// before 공유 is on the reader's page, that the link survives both logins and
// lands on the flow, that the address can be copied by hand when the browser
// blocks the copy, that a stopped link is shut on the next load, that the page
// asks for its picture without naming its own address, and that a tab left open
// reaches neither the link nor the flow made since.
//
// It CHANGES the scene, deletes its reader and ends with one link that opens. Run
// it once, after flow-share-scene.sh.
//
// Usage:
//   FAB_VERIFY_PORT=<port> FAB_VERIFY_PLAYWRIGHT=<this skill>/playwright.mjs \
//     node .claude/skills/verify-fab-dashboard/fixtures/flow-share-probe.mjs [shot dir]
//
// Exits 1 when any check fails.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const pkg = await import(process.env.FAB_VERIFY_PLAYWRIGHT ?? "playwright-core");
const { chromium } = pkg.default ?? pkg;

const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const BASE = `http://127.0.0.1:${PORT}`;
const [SITE_PW] = fs.readFileSync(path.join(DIR, "credentials"), "utf8").split("\n");
const PW = "DesignPass_123";
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const sql = (query) =>
  execFileSync("sqlite3", [`file:${DIR}/data/fab_dashboard.sqlite?mode=ro`, query], { encoding: "utf8" }).trim();
const shares = () => Number(sql("SELECT COUNT(*) FROM flow_shares"));
const audits = () => sql("SELECT group_concat(action, ' ') FROM (SELECT action FROM audit_log WHERE action LIKE 'flow_share.%' ORDER BY id)");

const failed = [];
function check(what, ok, seen) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${seen === undefined ? "" : `  ${JSON.stringify(seen)}`}`);
  if (!ok) failed.push(what);
}

const browser = await chromium.launch();
const problems = [];
async function visitor(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  context.setDefaultTimeout(8_000);
  const page = await context.newPage();
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  return { context, page };
}
const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
async function openShare(page) {
  await page.getByRole("button", { name: / · 플로우 도구$/ }).click();
  await page.getByRole("menuitem", { name: "링크 공유", exact: true }).click();
}
async function throughBothDoors(page, username) {
  await page.locator('input[type="password"]').fill(SITE_PW);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/signin/);
  const signin = page.url();
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(PW);
  await page.locator('button[type="submit"]').click();
  return signin;
}
async function shoot(page, name) {
  if (!shots) return;
  await page.evaluate(() => Promise.all([...document.images].map((image) => { image.loading = "eager"; return image.decode().catch(() => {}); })));
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
}

const owner = await visitor({ permissions: ["clipboard-read", "clipboard-write"] });
await owner.page.goto(`${BASE}/chips`);
await throughBothDoors(owner.page, "owner_fs");
await owner.page.waitForURL(/\/chips$/);
await owner.page.goto(`${BASE}/chips/1`, { waitUntil: "networkidle" });
await shoot(owner.page, "editor-head-1440");

// Typed and shared inside the 800 ms the editor waits before it saves.
const memo = owner.page.getByRole("textbox", { name: "이 스텝 메모" });
await memo.fill("공유 직전에 적은 메모");
await openShare(owner.page);
const dialog = owner.page.locator("dialog[open]");
await dialog.waitFor();
check("a memo typed right before 공유 is stored when the popup opens", sql("SELECT COUNT(*) FROM flow_steps WHERE note = '공유 직전에 적은 메모'") === "1");
await shoot(owner.page, "dialog-none-1440");

await press(owner.page, "링크 만들기");
const box = dialog.getByRole("textbox", { name: "공유 링크" });
await box.waitFor();
const link = await box.inputValue();
check("the address is this site's and names no chip", new RegExp(`^${BASE}/share/[\\w-]{43}$`).test(link));
check("the address has the focus and is selected", await box.evaluate((el) => document.activeElement === el && el.selectionEnd - el.selectionStart === el.value.length));
check("the end is thirty days on", (await dialog.innerText()).includes(sql("SELECT strftime('%Y-%m-%d %H:%M', expires_at, '+9 hours') FROM flow_shares")));
await press(owner.page, "링크 복사");
await dialog.getByText("링크를 복사했습니다.").waitFor();
check("the copy holds the address", (await owner.page.evaluate(() => navigator.clipboard.readText())) === link);
await shoot(owner.page, "dialog-live-1440");
await owner.page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("blocked")); });
await press(owner.page, "링크 복사");
await dialog.getByText("직접 복사하세요").waitFor();
check("a blocked copy leaves the address selected", await box.evaluate((el) => document.activeElement === el && el.selectionEnd === el.value.length));
await shoot(owner.page, "dialog-blocked-1440");
await press(owner.page, "닫기");
check("one link is stored", shares() === 1);

const reader = await visitor();
await reader.page.goto(link);
check("no cookie goes to the shared login", new URL(reader.page.url()).pathname === "/login");
const signin = await throughBothDoors(reader.page, "reader_fs");
check("then to the account login, which still knows the link", new URL(signin).searchParams.get("next") === new URL(link).pathname);
await reader.page.waitForURL(link);
await reader.page.getByRole("heading", { level: 1, name: "링 공진기" }).waitFor();
check("and the login lands on the flow", true);

const asked = [];
reader.page.on("request", (request) => asked.push(request));
const answer = await reader.page.reload({ waitUntil: "networkidle" });
const picture = reader.page.locator("main img");
await picture.scrollIntoViewIfNeeded();
await reader.page.waitForLoadState("networkidle");
check("the page is not kept by any cache", /no-store/.test(answer.headers()["cache-control"] ?? ""), answer.headers()["cache-control"]);
check("the picture is drawn", await picture.evaluate((image) => image.complete && image.naturalWidth > 0));
const pictures = asked.filter((request) => request.url().endsWith("/preview"));
check("the picture's request names no referrer", pictures.length > 0 && (await pictures[0].allHeaders()).referer === undefined);
const told = await Promise.all(asked.map(async (request) => (await request.allHeaders()).referer ?? ""));
check("no request the page makes names the link as its referrer", asked.length > 10 && !told.some((from) => from.includes("/share/")), asked.length);
check("the page carries no row's id to the browser", !/stepId|chipId|layoutId/.test(await answer.text()));
check("the page asks no other site for anything", asked.every((request) => request.url().startsWith(BASE)));
check("the tab says the site and not the flow", (await reader.page.title()) === "KIMGROUP PDK", await reader.page.title());
const text = await reader.page.locator("main").innerText();
check("the memo typed right before 공유 is there", text.includes("공유 직전에 적은 메모"));
check("nothing in the page can be pressed", (await reader.page.locator("main :is(button, a, input, textarea, select)").count()) === 0);
await shoot(reader.page, "shared-1440");
await reader.page.setViewportSize({ width: 400, height: 860 });
check("400 does not scroll sideways", await reader.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shoot(reader.page, "shared-400");
await reader.page.setViewportSize({ width: 1440, height: 900 });

await owner.page.goto(`${BASE}/chips`, { waitUntil: "networkidle" });
const row = owner.page.locator(".record", { hasText: "링 공진기" });
// The mark's own space is a no-break one.
const marked = async (record) => /공유\s중/.test(await record.innerText());
check("내 공정 marks the shared flow", await marked(row));
check("and not the other one", !(await marked(owner.page.locator(".record", { hasText: "빈 공정" }))));
await shoot(owner.page, "chips-1440");

await owner.page.goto(`${BASE}/chips/1`, { waitUntil: "networkidle" });
await owner.page.setViewportSize({ width: 400, height: 860 });
await openShare(owner.page);
await box.waitFor();
check("a second press shows the same link", (await box.inputValue()) === link);
check("the popup fits 400", await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
await shoot(owner.page, "dialog-live-400");
await press(owner.page, "공유 중단");
await dialog.getByText("공유를 중단했습니다.").waitFor();
check("the focus is on the press that makes another", await dialog.getByRole("button", { name: "링크 만들기" }).evaluate((el) => document.activeElement === el));
await shoot(owner.page, "dialog-stopped-400");
check("no link is stored", shares() === 0);

await reader.page.reload({ waitUntil: "networkidle" });
check("the reader's next load is the closed page", (await reader.page.locator("h1").innerText()) === "열 수 없는 링크입니다");
await shoot(reader.page, "closed-1440");
await reader.page.setViewportSize({ width: 400, height: 860 });
await shoot(reader.page, "closed-400");

await press(owner.page, "링크 만들기");
await box.waitFor();
check("sharing again is another address", (await box.inputValue()) !== link);
await press(owner.page, "닫기");
await owner.page.goto(`${BASE}/chips/2`, { waitUntil: "networkidle" });
const send = (page, path, bodies) =>
  page.evaluate(
    ([to, all]) =>
      Promise.all(
        all.map((body) =>
          fetch(to, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(
            (response) => response.json(),
          ),
        ),
      ),
    [path, bodies],
  );
const empty = { chipId: 2, createdAt: sql("SELECT created_at FROM chips WHERE id = 2") };
const both = await send(owner.page, "/api/beta/flow-shares", Array(6).fill({ type: "share", ...empty }));
check("six presses at once answer with one link", new Set(both.map((one) => one.share.token)).size === 1 && shares() === 2);
await reader.page.setViewportSize({ width: 1440, height: 900 });
await reader.page.goto(`${BASE}/share/${both[0].share.token}`, { waitUntil: "networkidle" });
await shoot(reader.page, "shared-empty-1440");
await send(owner.page, "/api/beta/flow-shares", [{ type: "stop", ...empty, token: both[0].share.token }]);
check(
  "each making and stopping is recorded once",
  audits() === "flow_share.created flow_share.stopped flow_share.created flow_share.created flow_share.stopped",
  audits(),
);

check("no console problem", problems.length === 0, problems);
problems.length = 0;

// Two tabs on one flow. `old` is left showing a link while `owner.page` replaces it.
const old = await owner.context.newPage();
const oldDialog = old.locator("dialog[open]");
const oldBox = oldDialog.getByRole("textbox", { name: "공유 링크" });
await old.goto(`${BASE}/chips/1`, { waitUntil: "networkidle" });
await openShare(old);
await oldBox.waitFor();
const before = await oldBox.inputValue();
await owner.page.setViewportSize({ width: 1440, height: 900 });
await owner.page.goto(`${BASE}/chips/1`, { waitUntil: "networkidle" });
await openShare(owner.page);
await press(owner.page, "공유 중단");
await press(owner.page, "링크 만들기");
await box.waitFor();
const after = await box.inputValue();
await press(old, "공유 중단");
await oldDialog.getByText("다른 창에서 새 링크가 만들어져").waitFor();
check("a tab left open does not stop the link made since", before !== after && sql("SELECT token FROM flow_shares") === after.split("/share/")[1]);
check("and shows that link instead", (await oldBox.inputValue()) === after);
await shoot(old, "dialog-changed-1440");
await press(old, "닫기");
await press(owner.page, "공유 중단");
await dialog.getByText("공유를 중단했습니다.").waitFor();
await openShare(old);
await oldDialog.getByRole("button", { name: "링크 만들기" }).waitFor();
check("opening the popup again shows no link stopped elsewhere", (await oldBox.count()) === 0);
await press(old, "닫기");
await press(owner.page, "링크 만들기");
await box.waitFor();

// The server slow, then not answering.
let release;
await old.route("**/api/beta/flow-shares", async (route) => {
  await new Promise((go) => { release = go; });
  await route.abort();
});
await old.setViewportSize({ width: 400, height: 860 });
await openShare(old);
await oldDialog.getByText("확인하는 중").waitFor();
check("no address is shown while it is being read", (await oldBox.count()) === 0);
await shoot(old, "dialog-reading-400");
release();
await oldDialog.getByRole("alert").waitFor();
check("nor when it could not be", (await oldBox.count()) === 0);
check("the focus is on reading it again", await oldDialog.getByRole("button", { name: "다시 확인" }).evaluate((el) => document.activeElement === el));
await shoot(old, "dialog-unread-400");
await old.unroute("**/api/beta/flow-shares");
await press(old, "다시 확인");
await oldBox.waitFor();
check("reading again shows it", (await oldBox.inputValue()) === (await box.inputValue()));

// The making reaches the server and its answer does not come back, first with the
// popup open and then with it closed before the loss.
const sent = [];
const lose = async (route) => {
  const { type } = route.request().postDataJSON();
  sent.push(type);
  if (type !== "share") return route.continue();
  await route.fetch();
  await new Promise((go) => setTimeout(go, 400));
  return route.abort();
};
await press(old, "공유 중단");
await oldDialog.getByRole("button", { name: "링크 만들기" }).waitFor();
await old.route("**/api/beta/flow-shares", lose);
await press(old, "링크 만들기");
await oldBox.waitFor();
check("a making whose answer was lost shows its link and no error", (await oldDialog.getByRole("alert").count()) === 0 && sent.join() === "share,read", sent);
await press(old, "공유 중단");
await oldDialog.getByRole("button", { name: "링크 만들기" }).waitFor();
sent.length = 0;
await press(old, "링크 만들기");
await press(old, "닫기");
await old.waitForTimeout(1200);
check("a closed popup asks nothing more", sent.join() === "share", sent);
await old.unroute("**/api/beta/flow-shares");
await openShare(old);
await oldBox.waitFor();
check("and opening it again finds the link", (await oldBox.inputValue()).endsWith(sql("SELECT token FROM flow_shares")));

// A flow deleted under an open tab, and its number given to the next one.
const make = (name) =>
  send(owner.page, "/api/beta/flows", [
    { type: "create_chip", name, layoutId: null, ebeamMode: "self_run", substrate: { kind: "typed", text: "SiN300" } },
  ]);
await make("지울 공정");
const doomed = Number(sql("SELECT MAX(id) FROM chips"));
await old.setViewportSize({ width: 1440, height: 900 });
await old.goto(`${BASE}/chips/${doomed}`, { waitUntil: "networkidle" });
await openShare(old);
await oldDialog.getByRole("button", { name: "링크 만들기" }).waitFor();
await old.waitForTimeout(1100);
await send(owner.page, "/api/beta/flows", [{ type: "delete_chip", chipId: doomed, confirmName: "지울 공정" }]);
await make("다음 공정");
check("the next flow took the number", sql(`SELECT name FROM chips WHERE id = ${doomed}`) === "다음 공정");
await press(old, "링크 만들기");
await oldDialog.getByRole("alert").waitFor();
check("a tab left open on a deleted flow does not share the next one", sql(`SELECT COUNT(*) FROM flow_shares WHERE chip_id = ${doomed}`) === "0");
await shoot(old, "dialog-gone-1440");
await send(owner.page, "/api/beta/flows", [{ type: "delete_chip", chipId: doomed, confirmName: "다음 공정" }]);

// The owner's account deleted by the admin. The scene's owner is the admin, so the
// reader makes a flow, shares it and is the one who goes.
await send(reader.page, "/api/beta/flows", [
  { type: "create_chip", name: "떠날 공정", layoutId: null, ebeamMode: "self_run", substrate: { kind: "typed", text: "SiN300" } },
]);
const [left, madeAt] = sql("SELECT id, created_at FROM chips WHERE name = '떠날 공정'").split("|");
const [{ share: leaving }] = await send(reader.page, "/api/beta/flow-shares", [{ type: "share", chipId: Number(left), createdAt: madeAt }]);
await owner.page.goto(`${BASE}/share/${leaving.token}`, { waitUntil: "networkidle" });
check("another person's link opens for the admin", (await owner.page.locator("h1").innerText()) === "떠날 공정");
const goer = sql("SELECT id FROM users WHERE username = 'reader_fs'");
await send(owner.page, `/api/beta/admin/accounts/${goer}/command`, [{ type: "delete", confirmPhrase: "Delete Reader.", expectedFrom: "active" }]);
await owner.page.reload({ waitUntil: "networkidle" });
check("and is shut once that account is deleted", sql(`SELECT status FROM users WHERE id = ${goer}`) === "deleted" && (await owner.page.locator("h1").innerText()) === "열 수 없는 링크입니다");
// The browser logs each refusal this part asked for.
const unasked = problems.filter((text) => !text.startsWith("Failed to load resource"));
check("nothing else in the console", unasked.length === 0, unasked);
await browser.close();
console.log(failed.length === 0 ? "all checks passed" : `${failed.length} failed`);
process.exit(failed.length === 0 ? 0 : 1);
