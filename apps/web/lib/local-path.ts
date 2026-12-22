/** Only an origin to resolve against. `.invalid` never names a real host. */
const HERE = "http://here.invalid";

/**
 * The address a login goes back to, or null when it is not one on this site.
 *
 * `next` is in the URL, so anybody can write it. A browser drops tabs and
 * newlines and reads `\` as `/`, so `//host`, `/\host` and `/<tab>/host` all
 * leave the site while beginning with a slash. The browser's own parser is
 * asked where the address leads rather than a pattern guessing it.
 *
 * It is asked twice, because what is handed back is text a browser reads again:
 * the cleaned spelling has to lead to the address it was cleaned from.
 */
export function localPath(next: string | null | undefined): string | null {
  if (!next?.startsWith("/")) return null;
  try {
    const url = new URL(next, HERE);
    if (url.origin !== HERE) return null;
    const cleaned = `${url.pathname}${url.search}${url.hash}`;
    return new URL(cleaned, HERE).href === url.href ? cleaned : null;
  } catch {
    return null;
  }
}
