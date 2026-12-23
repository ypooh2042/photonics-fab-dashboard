import type { GuideFeature } from "./guides";

/**
 * Which guides an account has read, kept in the browser it read them in.
 *
 * changelog-seen.ts's arrangement with the account in the key, because the lab's
 * PCs are shared: one person closing a guide must not take it from the next one
 * to sign in. The id and not the login name, which would leave a list of names
 * on that PC. An id is never handed on once its account has been active:
 * `deleteAccountRow` removes only an account that never became a member.
 */
export const GUIDE_SEEN_PREFIX = "fab-guide-seen";

/** The value of a guide that has been read. Anything else in its place is unread. */
export const GUIDE_READ = "read";

/** The values of one that has been put on screen, as long as `GUIDE_READ` so that a full storage which took this takes that. */
const GUIDE_SHOWN = "open";
/** Written over `GUIDE_SHOWN`, because writing the same value again could not be told from a write that was dropped. */
const GUIDE_SHOWN_AGAIN = "show";

export function guideSeenKey(readerId: number, feature: GuideFeature): string {
  return `${GUIDE_SEEN_PREFIX}:${readerId}:${feature}`;
}

/**
 * Whether a guide may open by itself now, which it may only where closing it can
 * be remembered.
 *
 * SO IT WRITES BEFORE IT ANSWERS. The badge's dot can come back at every visit
 * and cost nobody anything; a popup that covers the page at every visit is a
 * fault. A browser that refuses the write, or drops it, never gets one, and its
 * reader still has the ?.
 */
export function claimGuide(readerId: number, feature: GuideFeature): boolean {
  const key = guideSeenKey(readerId, feature);
  try {
    const storage = window.localStorage;
    const before = storage.getItem(key);
    if (before === GUIDE_READ) return false;
    const shown = before === GUIDE_SHOWN ? GUIDE_SHOWN_AGAIN : GUIDE_SHOWN;
    storage.setItem(key, shown);
    return storage.getItem(key) === shown;
  } catch {
    return false;
  }
}

export function markGuideRead(readerId: number, feature: GuideFeature): void {
  try {
    window.localStorage.setItem(guideSeenKey(readerId, feature), GUIDE_READ);
  } catch {
    // Only a guide opened from the ? reaches this in a browser that keeps
    // nothing, and there is nothing to keep it from doing later.
  }
}

/** Calls back when this account reads this guide in another tab. The browser tells every tab but the one that wrote. */
export function onGuideReadElsewhere(
  readerId: number,
  feature: GuideFeature,
  onRead: () => void,
): () => void {
  const key = guideSeenKey(readerId, feature);
  const hear = (event: StorageEvent) => {
    if (event.key === key && event.newValue === GUIDE_READ) onRead();
  };
  window.addEventListener("storage", hear);
  return () => window.removeEventListener("storage", hear);
}

/**
 * The Batch 추천 Job 생성 has just made, told to the page it opens.
 *
 * OpenJobMakerButton leaves by a whole navigation, so no state survives it, and
 * the URL cannot say it: a reload and a Back would say it again. A note that is
 * taken when it is read says it once.
 *
 * IT IS FOR THE PAGE THAT PRESS OPENED, and a press that ended at the sign-in
 * page leaves it untaken. So it carries when it was written, and only a page the
 * browser set out for within `LEAVING_MS` of that takes it. The count stops when
 * the browser sets out and not when the page is ready, so a slow line has as
 * long as it needs. Setting out is the statement after the note, and two seconds
 * is room for a busy PC. A reload and a Back can follow that quickly, so only an
 * ordinary way in takes it. A second tab opened from the page before its script
 * arrives still can, and reads about the result once more.
 */
const SUGGESTED_BATCH_KEY = "fab-suggested-batch";
const LEAVING_MS = 2_000;

export function noteSuggestedBatch(batchId: number): void {
  try {
    window.sessionStorage.setItem(SUGGESTED_BATCH_KEY, `${batchId}@${Date.now()}`);
  } catch {
    // The builder then explains making a Job rather than reading this one.
  }
}

export function takeSuggestedBatch(): number | null {
  try {
    const noted = window.sessionStorage.getItem(SUGGESTED_BATCH_KEY);
    window.sessionStorage.removeItem(SUGGESTED_BATCH_KEY);
    if (noted === null) return null;
    const [batchId, notedAt] = noted.split("@").map(Number);
    const { performance } = window;
    const [arrival] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (arrival?.type !== "navigate") return null;
    // Either way round, because the two clocks are rounded apart. Not
    // `timeOrigin`, which does not follow a wall clock that is set.
    const setOut = Date.now() - performance.now();
    if (!(Math.abs(setOut - notedAt) <= LEAVING_MS)) return null;
    return Number.isInteger(batchId) && batchId > 0 ? batchId : null;
  } catch {
    return null;
  }
}

/**
 * Whether a popup is up or somebody has begun on the page, either of which a
 * guide would be taking the page from.
 *
 * Begun is a focus inside `<main>` or something typed. The server's page can be
 * used before its script arrives, so by now a reader may have filled a box and
 * moved on to the next control, or to nothing. The bar is outside `<main>`, and
 * the focus is still on its link after an ordinary way in.
 */
export function pageIsTaken(page: Document): boolean {
  if (page.querySelector("dialog[open]") !== null) return true;
  if ([...page.querySelectorAll("[popover]")].some((one) => one.matches(":popover-open"))) return true;
  if (page.activeElement?.matches("main *, input, select, textarea, [contenteditable]")) return true;
  // What the page filled in itself is the box's default as well. A checkbox has a value nobody typed.
  const boxes = page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input:not([type=checkbox], [type=radio]), textarea",
  );
  return [...boxes].some((box) => box.value !== box.defaultValue);
}
