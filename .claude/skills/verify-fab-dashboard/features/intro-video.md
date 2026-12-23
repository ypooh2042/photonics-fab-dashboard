# Introduction video

An optional introduction plays silently after signup and on the home page before the first flow. Members can always open it from the home heading or the personal sign-in form.

## Sub-features

- The signup notice and login link precede the preview. Signup playback does not mark the account.
- On home, stopping the preview, reaching the end or opening the player suppresses later automatic playback for that account in that browser.
- Phone widths, reduced motion and blocked storage leave a poster and a play button. A phone requests fullscreen on a press.

## How to get to it (user POV)

Pass the shared password. Choose 소개 영상 보기 under the personal login form or make an account and look below the approval notice. After approval, visit home before creating a flow. Switch tabs or scroll away, then return to resume. Click the picture to restart with sound. Press 일시 정지 with Space during a fresh preview, reload and press 재생. After making a flow, press the ? beside the home heading.

## Driving it with control-fab

Place the local intro.mp4 and intro.jpg in apps/web/public/intro before starting the harness with --build. Leave both files untracked. After login, with FAB_VERIFY_PORT and FAB_VERIFY_PLAYWRIGHT exported as in SKILL.md, run:

```
node .claude/skills/verify-fab-dashboard/fixtures/intro-probe.mjs
```

Append --signup to create a pending test account and check Pause fits at 1280×720. After account-login with an account without a flow, append --home to exercise stopping, completing and closing the player. With --home, the probe also clicks the preview and poster at desktop width, taps the poster at phone width, checks focus after closing, and follows the same pause control through tab and scroll changes. The probe opens the sign-in player, pauses and mutes it, seeks with End, then checks Escape and focus. For home, use an approved account with no chips and a fresh browser context for each stop condition. Check that currentTime advances while muted, then seek to duration minus half a second and wait for the preview to drop its src. Reload and check for zero MP4 requests. Repeat with reduced motion and a 400px viewport. Verify that the account still has the help button after creating a flow.

## Gotchas

Use a browser with H.264 and AAC. The tab check uses full Chromium with a temporary profile and Playwright’s connectOverCDP pipe transport with noDefaults, since Playwright normally keeps background tabs visible. Wait for playback or the poster instead of network idle, since a media request can stay open. Without either local file all three surfaces omit the player and its triggers. Check byte ranges with the shared cookie and expect a redirect to the shared login without it.
