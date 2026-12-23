// playwright-core with every first-use guide already read.
//
// The four pages with a guide (/chips, /layouts, /slots, /loadings) open it over
// themselves the first time an account reaches them, and every script here
// starts a browser that has read nothing. So each one would meet a popup where
// it means to press a control. The site has no switch for that, and this is the
// one place the harness answers instead: a new context reports each guide as
// read, for whichever account signs in.
//
//   export FAB_VERIFY_PLAYWRIGHT=<this file>
//
// is how a script gets it, because all of them load what that variable names.
// harness-paths.sh points it here for control-fab and the scenes even when it
// names playwright-core itself, and passes that path on as the one to wrap.
//
// FAB_VERIFY_GUIDES=show leaves the guides alone, for a run that is about them.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HERE = path.join(os.homedir(), "fab-dashboard-e2e-test/e2e/node_modules/playwright-core/index.js");
const pkg = await import(
  process.env.FAB_VERIFY_PLAYWRIGHT_CORE ?? (fs.existsSync(HERE) ? HERE : "playwright-core")
);
const playwright = pkg.default ?? pkg;

// lib/beta/guide-seen.ts's own key and value; guide-seen.test.ts compares them.
const GUIDES = { prefix: "fab-guide-seen", read: "read" };

/** Runs in the page before its own scripts. It answers rather than stores, because an account's id is not known here. */
function answerRead({ prefix, read }) {
  const stored = Storage.prototype.getItem;
  Storage.prototype.getItem = function getItem(key) {
    return String(key).startsWith(`${prefix}:`) ? read : stored.call(this, key);
  };
}

async function withGuidesRead(context) {
  await context.addInitScript(answerRead, GUIDES);
  return context;
}

if (process.env.FAB_VERIFY_GUIDES !== "show") {
  for (const type of [playwright.chromium, playwright.firefox, playwright.webkit]) {
    const launch = type.launch.bind(type);
    type.launch = async (options) => {
      const browser = await launch(options);
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (asked) => withGuidesRead(await newContext(asked));
      return browser;
    };
    const persistent = type.launchPersistentContext.bind(type);
    type.launchPersistentContext = async (...asked) => withGuidesRead(await persistent(...asked));
  }
}

export default playwright;
