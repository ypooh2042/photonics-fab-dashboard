// Run after control-fab login. With --home, also sign in as a member with no flows.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const port = process.env.FAB_VERIFY_PORT;
assert(port && process.env.FAB_VERIFY_PLAYWRIGHT);
const dir = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify-${port}`;
const base = `http://127.0.0.1:${port}`;
const jar = fs.readFileSync(path.join(dir, "jar.txt"), "utf8");
const cookies = jar.split("\n").map(line => line.split("\t"));
const session = cookies.find(fields => fields[5] === "fab_session");
assert(session, "Run control-fab login first");
const { default: playwright } = await import(process.env.FAB_VERIFY_PLAYWRIGHT);
const browser = await playwright.chromium.launch();
try {
  const page = await browser.newPage();
  await page.context().addCookies([{ name: "fab_session", value: session[6], url: base }]);
  let requests = 0;
  page.on("request", request => {
    if (request.url().endsWith("/intro/intro.mp4")) requests++;
  });
  await page.goto(base + "/signin");
  const link = page.locator(".intro-link");
  await link.waitFor();
  assert.equal(requests, 0);
  await link.click();
  const video = page.locator("dialog[open] video");
  await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.2);
  assert(await video.evaluate(v => !v.paused && !v.muted));

  await page.locator(".intro-controls button").first().click();
  await page.locator(".intro-controls button").last().click();
  // The first key must stick even when the last timeupdate held fractional seconds.
  await page.locator(".intro-controls input").press("End");
  const [paused, muted, remaining] = await video.evaluate(v => [v.paused, v.muted, v.duration - v.currentTime]);
  assert(paused && muted);
  assert(remaining < 1, `End left ${remaining} seconds to play`);
  await page.keyboard.press("Escape");
  await page.locator("dialog video").waitFor({ state: "detached" });
  assert(await link.evaluate(button => button === document.activeElement));

  // The approval instructions come first. Even then the reader should not
  // have to scroll down to stop the movie on a laptop.
  if (process.argv.includes("--signup")) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(base + "/signup");
    const username = "intro_" + crypto.randomUUID().slice(0, 8);
    const password = crypto.randomUUID();
    const fields = {
      displayName: "Sample",
      username,
      email: username + "@lab.example",
      password,
      passwordConfirm: password,
    };
    for (const [name, value] of Object.entries(fields)) {
      await page.fill(`[name="${name}"]`, value);
    }
    await page.click("form [type=submit]");
    await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.2);
    const pause = page.getByRole("button", { name: "일시 정지" });
    assert(await pause.evaluate(button => button.getBoundingClientRect().bottom <= innerHeight));
  }

  // With an approved account and no flows, also test the poster immediately
  // after closing the dialog and a keyboard stop. Reload alone hides stale UI.
  if (process.argv.includes("--home")) {
    const account = cookies.find(fields => fields[5] === "fab_user");
    assert(account, "Run control-fab account-login first");
    await page.context().addCookies([{ name: "fab_user", value: account[6], url: base }]);
    for (const action of ["help", "pause", "end"]) {
      await page.goto(base);
      await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.2);
      const preview = page.locator(".intro-preview video");
      assert(await preview.evaluate(v => v.muted && !v.loop));
      if (action === "help") {
        await page.locator(".guide-help").click();
        await video.waitFor();
        await page.keyboard.press("Escape");
        await page.locator("dialog video").waitFor({ state: "detached" });
      } else if (action === "pause") {
        await page.locator(".intro-caption button").first().press("Space");
      } else {
        await preview.evaluate(v => { v.currentTime = v.duration - 0.4; });
      }
      await page.waitForFunction(() => !document.querySelector("video").hasAttribute("src"));
      await page.locator(".intro-caption").getByRole("button", { name: "재생", exact: true })
        .waitFor({ timeout: 2000 });
      requests = 0;
      await page.reload();
      await page.waitForTimeout(600);
      assert.equal(requests, 0);
      await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith("fab-intro-seen:")) localStorage.removeItem(key);
        }
      });
    }
  }
} finally {
  await browser.close();
}
