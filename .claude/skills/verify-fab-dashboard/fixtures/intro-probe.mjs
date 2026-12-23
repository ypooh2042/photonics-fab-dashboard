// Run after control-fab login. With --home, also sign in as a member with no flows.
import { spawn } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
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
const { chromium } = playwright;
const browser = await chromium.launch();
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
    const auth = await page.context().cookies(base);
    for (const method of ["tab", "scroll"]) {
      await withRealTabs(context => checkResume(context, auth, method));
    }
    for (const [width, autoplay] of [[1440, true], [1440, false], [400, false]]) {
      const fresh = await browser.newPage({ hasTouch: width === 400 });
      await fresh.context().addCookies(auth);
      await checkPicture(fresh, width, autoplay);
      await fresh.close();
    }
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

async function checkPicture(page, width, autoplay) {
  await page.setViewportSize({ width, height: 900 });
  if (width === 1440 && !autoplay) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(base);
  const picture = page.locator(".intro-preview video");
  const launch = page.locator(".intro-caption button[aria-haspopup=dialog]");
  if (autoplay) {
    await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.2);
    await picture.evaluate(v => { v.currentTime = 15; });
    await page.waitForFunction(() => document.querySelector("video").currentTime > 15);
  } else {
    await page.waitForTimeout(400);
    assert.equal(await picture.getAttribute("src"), null);
    // A sourceless video otherwise exposes an extra "Unable to play media"
    // target to screen readers. The caption and real button name the poster.
    assert.equal(await picture.getAttribute("aria-hidden"), "true");
  }
  assert.equal(await launch.innerText(), autoplay ? "소리 켜고 처음부터" : "재생");
  assert.equal(await picture.evaluate(v => getComputedStyle(v).cursor), "pointer");
  // Chromium reports tabIndex 0 even on a video without controls. Walk the
  // keyboard order to ensure the picture did not become a second stop.
  await page.locator(".intro-caption button").first().focus();
  await page.keyboard.press("Shift+Tab");
  assert(await page.locator(".utility-card").last().evaluate(link => link === document.activeElement));
  assert.equal(await page.getByRole("button", { name: await launch.innerText(), exact: true }).count(), 1);
  if (width === 400) await picture.tap();
  else await picture.click();
  await page.waitForFunction(() => document.querySelector("dialog video")?.currentTime > 0.1);
  const movie = page.locator("dialog video");
  assert(await movie.evaluate(v => !v.paused && !v.muted && v.currentTime < 5));
  assert(await picture.evaluate(v => v.paused));
  if (width === 400) {
    await page.waitForFunction(() => !!document.fullscreenElement);
    await page.evaluate(() => document.exitFullscreen());
  }
  await page.keyboard.press("Escape");
  await movie.waitFor({ state: "detached" });
  assert(await launch.evaluate(button => document.activeElement === button));
  process.stdout.write(`picture ${width} ${autoplay ? "playing" : "poster"}: sound from start, focus returned\n`);
}

async function checkResume(context, cookies, method) {
  await context.addCookies(cookies);
  const page = context.pages()[0];
  page.setDefaultTimeout(6000);
  await page.goto(base);
  const preview = page.locator(".intro-preview video");
  await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0.2);
  await preview.evaluate(v => { v.currentTime = 15; });
  await page.waitForFunction(() => document.querySelector("video").currentTime > 15);
  const pause = await page.getByRole("button", { name: "일시 정지" }).elementHandle();
  const before = await preview.evaluate(v => v.currentTime);
  const visibility = await page.evaluateHandle(() => {
    const events = [];
    document.addEventListener("visibilitychange", () => events.push(document.visibilityState));
    return events;
  });
  let away;
  if (method === "tab") {
    away = await context.newPage();
    await away.bringToFront();
    assert(await page.evaluate(() => document.hidden));
  } else {
    await page.evaluate(() => {
      document.body.style.paddingBottom = "200vh";
      window.scrollTo(0, innerHeight);
    });
  }
  await page.waitForFunction(() => document.querySelector("video").paused, null, { polling: 50 });
  const at = await preview.evaluate(v => v.currentTime);
  assert(at >= before, `${method} reset the preview to ${at}`);
  await page.waitForTimeout(300);
  assert.equal(await preview.evaluate(v => v.currentTime), at);
  assert(await pause.evaluate(button => button.isConnected));
  if (away) await page.bringToFront();
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(time => document.querySelector("video").currentTime > time, at);
  assert(await pause.evaluate(button => button.isConnected));
  if (away) assert.deepEqual(await visibility.jsonValue(), ["hidden", "visible"]);
  const resumed = await preview.evaluate(v => v.currentTime);
  process.stdout.write(`${method}: ${before} -> ${at} paused -> ${resumed} resumed\n`);
  assert(await preview.evaluate(v => v.muted && !v.paused));
  assert(await page.evaluate(() =>
    !Object.keys(localStorage).some(k => k.startsWith("fab-intro-seen:") && localStorage[k] === "seen")
  ));
}

async function withRealTabs(check) {
  // Playwright normally forces every page to stay visible. Attach to an
  // isolated Chromium profile without focus emulation, using pipes only.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "intro-tabs-"));
  const chrome = spawn(chromium.executablePath(), [
    "--headless", "--no-sandbox", "--no-first-run", "--no-default-browser-check",
    "--remote-debugging-pipe", "--window-size=1440,900", "--user-data-dir=" + profile, "about:blank",
  ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const exited = once(chrome, "exit");
  try {
    let buffer = "";
    const transport = {
      send(message) { chrome.stdio[3].write(JSON.stringify(message) + "\0"); },
      close() { chrome.stdio[3].end(); },
    };
    chrome.stdio[4].setEncoding("utf8").on("data", chunk => {
      const messages = (buffer + chunk).split("\0");
      buffer = messages.pop();
      for (const message of messages) transport.onmessage?.(JSON.parse(message));
    });
    chrome.once("exit", () => transport.onclose?.());
    const browser = await chromium.connectOverCDP(transport, { noDefaults: true });
    await check(browser.contexts()[0]);
    await browser.close();
  } finally {
    chrome.kill();
    await exited;
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
