/**
 * A flow's tags, which are what research projects become, and the listing's
 * search over them.
 *
 * Pure, with no database import, so the write path, the chip page's popup and
 * the listing read the same rules. 0068 holds why a flow carries several.
 */

/** 0068's CHECK, in characters, which is what SQLite's length() counts on TEXT. */
export const MAX_TAG_LENGTH = 40;

/** How many tags one flow may carry. A tag names a project, and a flow in more than ten is a list nobody reads. */
export const MAX_TAGS = 10;

export type TagsVerdict = { readonly ok: true; readonly tags: readonly string[] } | { readonly ok: false };

/**
 * What a typed list of tags is stored as, given the tags this owner already uses.
 *
 * Free text drifts into two spellings of one thing that differ only in case, so
 * a tag equal to an existing one, ignoring case and surrounding space, is stored
 * with the existing spelling. Blank entries drop, a repeat ignoring case keeps
 * the first, and the order typed is the order stored.
 */
export function settleTags(typed: readonly string[], existing: readonly string[]): TagsVerdict {
  const settled: string[] = [];
  for (const entry of typed) {
    const tag = entry.trim();
    if (tag === "") continue;
    if ([...tag].length > MAX_TAG_LENGTH) return { ok: false };
    const folded = tag.toLowerCase();
    if (settled.some((kept) => kept.toLowerCase() === folded)) continue;
    settled.push(existing.find((known) => known.trim().toLowerCase() === folded) ?? tag);
  }
  return settled.length > MAX_TAGS ? { ok: false } : { ok: true, tags: settled };
}

const COLLATOR = new Intl.Collator("ko");

export function compareTags(a: string, b: string): number {
  return COLLATOR.compare(a, b);
}

/** The listing's `?tag=`, trimmed. Blank is no search, and lists every flow. */
export function tagQueryOf(param: string | readonly string[] | undefined): string {
  const first = typeof param === "string" ? param : param?.[0];
  return (first ?? "").trim();
}

/** Whether a flow answers the search: one of its tags contains the query, ignoring case. */
export function carriesTag(tags: readonly string[], query: string): boolean {
  if (query === "") return true;
  const folded = query.toLowerCase();
  return tags.some((tag) => tag.toLowerCase().includes(folded));
}

/**
 * A tag as its pill reads it: `#`, a space, the tag (`#문자하고 딱붙어있는데 한칸띄워주셈`).
 * The space is non-breaking so a pill that wraps never leaves its `#` alone on a line.
 */
export function tagText(tag: string): string {
  return `#\u00a0${tag}`;
}

export function tagSearchHref(tag: string): string {
  return `/chips?tag=${encodeURIComponent(tag)}`;
}
