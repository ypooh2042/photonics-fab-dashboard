import { changelogStamp } from "./changelog";

/**
 * Which update log a browser has read, kept in that browser.
 *
 * The badge reads it to draw its dot and the log page writes it on arrival, so
 * a reader who opens the page by its address clears the dot as surely as one
 * who presses the badge. A write in this tab reaches the badge through the
 * listeners here, because the nav is not re-mounted on a client navigation; a
 * write in another tab reaches it through `storage`.
 */

const SEEN_KEY = "fab-changelog-seen";

const listeners = new Set<() => void>();

export function subscribeSeen(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function readSeen(): string | null {
  try {
    return window.localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function markChangelogSeen(): void {
  try {
    window.localStorage.setItem(SEEN_KEY, changelogStamp());
  } catch {
    // A browser that refuses storage shows the dot again next time, which is the honest answer.
  }
  for (const listener of listeners) listener();
}
