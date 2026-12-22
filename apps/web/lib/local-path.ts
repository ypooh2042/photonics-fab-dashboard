/** Only an origin to resolve against. `.invalid` never names a real host. */
const HERE = "http://here.invalid";

/**
 * The address a login goes back to, or null when it is not one on this site.
 *
 * `next` is in the URL, so anybody can write it. A browser drops tabs and
 * newlines and reads `\` as `/`, so `//host`, `/\host` and `/<tab>/host` all
 * leave the site while beginning with a slash. The browser's own parser is
 * asked where the address leads rather than a pattern guessing it.
 */
export function localPath(next: string | null | undefined): string | null {
  if (!next?.startsWith("/")) return null;
  try {
    const url = new URL(next, HERE);
    return url.origin === HERE ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}
