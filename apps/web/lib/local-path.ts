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
 *
 * A page is handed a list when the address names `next` twice, and the first
 * one counts, as it does for `URLSearchParams.get`.
 */
export function localPath(next: string | readonly string[] | null | undefined): string | null {
  const named = typeof next === "string" ? next : next?.[0];
  if (!named?.startsWith("/")) return null;
  try {
    const url = new URL(named, HERE);
    if (url.origin !== HERE) return null;
    // Cut from `href`, because `search` and `hash` drop a bare `?` or `#`.
    const cleaned = url.href.slice(HERE.length);
    return new URL(cleaned, HERE).href === url.href ? cleaned : null;
  } catch {
    return null;
  }
}
