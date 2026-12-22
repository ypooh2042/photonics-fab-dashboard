import { AccountError } from "./errors";
import { LAYOUT_EXTENSIONS, hasLayoutExtension } from "./layout-analysis";

/**
 * What a designer calls a layout, on the way in and on the way out.
 *
 * Both directions are here rather than at the two call sites, because they are
 * one rule read from two ends. Until this module the name was display-only:
 * 0004_layouts.sql says so in its own comment, and the download answered with
 * the storage name instead, so a designer who uploaded `ring resonator.gds`
 * got `4f2a91c0b7e3_ring_resonator.gds` back. Making the name editable makes it
 * the download's name too, and that is what puts a value a person typed inside
 * a Content-Disposition header. A name is therefore parsed once on the way in
 * and encoded once on the way out, and neither call site decides what is safe.
 */

/**
 * Measured against the filenames already stored on this surface: the longest
 * is 64 characters and the median is 41, so this is almost twice the longest
 * name anybody here has used and still short enough that a card's heading
 * stays one line. The column is TEXT and takes anything, so this is the only
 * bound there is.
 */
export const MAX_LAYOUT_NAME_LENGTH = 120;

/**
 * Three bans in one character class, because a name only has to clear all
 * three and nothing reads them apart.
 *
 * C0 and DEL carry CR and LF, which are what would end the Content-Disposition
 * header and begin one of the caller's choosing. The slash and the backslash
 * are path separators: the name is not a path component today and the stored
 * path is still the only value that reaches the filesystem, but a name that
 * cannot hold a separator is one a later reader cannot turn into a path by
 * accident. The rest, `:*?"<>|`, are illegal in a Windows filename, so a name
 * that passes here is one the designer's own machine can save the download as.
 */
const FORBIDDEN_CHARACTERS = /[\u0000-\u001f\u007f/\\:*?"<>|]/;

/**
 * The name to store, or a refusal.
 *
 * A name with no layout extension keeps the one it had. Requiring the designer
 * to type `.gds` was the alternative and it buys a rule to explain on a page
 * whose complaint was that it explains too much; a bare `test chip` downloading
 * as a file KLayout will not open is the only thing that choice has to avoid,
 * and completing the extension avoids it without a sentence.
 */
export function parseLayoutName(raw: string, currentName: string): string {
  const trimmed = raw.trim();
  // Trimmed first, so the CHECK on original_filename can never be what fires:
  // a refusal here is one the designer reads, a CHECK violation is a 500.
  if (trimmed === "") throw new AccountError("invalid_input", { layoutName: "empty" });
  if (trimmed.length > MAX_LAYOUT_NAME_LENGTH) {
    throw new AccountError("invalid_input", { layoutName: "too_long", length: trimmed.length });
  }
  if (FORBIDDEN_CHARACTERS.test(trimmed)) {
    throw new AccountError("invalid_input", { layoutName: "forbidden_character" });
  }
  // No separator survives the class above, so these two are the only traversal
  // spellings left.
  if (trimmed === "." || trimmed === "..") throw new AccountError("invalid_input", { layoutName: "dots_only" });

  return hasLayoutExtension(trimmed) ? trimmed : `${trimmed}${layoutExtensionOf(currentName)}`;
}

/**
 * The name to show, which is the stored name without the layout extension.
 *
 * Display only. The extension is noise on a card whose whole subject is a
 * layout, but it is load-bearing on the way out, so downloadNameFor answers
 * with the stored name and the file still arrives as something KLayout opens.
 * Only a layout extension comes off, so `ring 1.5um pitch` keeps its dot.
 *
 * parseLayoutName is the inverse: it completes the extension from the current
 * name, so prefilling a rename box with this value stores the name unchanged.
 */
export function displayLayoutName(stored: string): string {
  const extension = layoutExtensionOf(stored);
  return extension === "" ? stored : stored.slice(0, stored.length - extension.length);
}

/**
 * The suffix a converted layout's name carries.
 *
 * ASCII, and the one word in this file that is not Korean on a Korean surface.
 * The name reaches a filesystem: it is what `contentDispositionFor` writes into
 * a download header and what a lab member's own machine saves the file as, and
 * `_positive` is what the old page already produced, so a run converted on both
 * sites sorts together in one directory. The card says 포지티브 in the reader's
 * own language, which is where the Korean belongs.
 */
const POSITIVE_SUFFIX = "_positive";

/**
 * What the conversion's output is called, derived rather than asked for.
 *
 * ASKING WAS THE ALTERNATIVE AND IT IS A THIRD BOX ON A DIALOG WITH TWO. The
 * conversion already needs a layer set and a gap, and a designer who has to
 * invent a name for a file the site is about to make will type the original's
 * name with something after it. So the site does that, and the pen beside the
 * card is how they change it afterwards.
 *
 * IT GOES THROUGH parseLayoutName'S OWN RULES BY CONSTRUCTION. The suffix holds
 * no character `FORBIDDEN_CHARACTERS` bans, so a stored name that passed on the
 * way in still passes with it; the one rule that could fail is the length, and
 * the base is truncated rather than the whole name refused. A designer whose
 * 120-character name loses nine characters off the end of its base keeps a
 * layout; a refusal there would mean a conversion they cannot run at all.
 *
 * NOT IDEMPOTENT ON PURPOSE. Converting the output again gives
 * `ring_positive_positive`, which is what happened and is worth seeing: the
 * second pass draws a moat around the first moat, which is a different file and
 * not a no-op. Collapsing the suffix would name two different GDSs the same.
 */
export function positiveLayoutName(stored: string): string {
  return suffixedLayoutName(stored, POSITIVE_SUFFIX);
}

/**
 * What 정렬 마크 추가 calls its output, by `positiveLayoutName`'s rules and for
 * its reasons: `foo.gds` becomes `foo_marks.gds`, and adding marks again to that
 * gives `foo_marks_marks.gds`, which is a different file.
 */
export function marksLayoutName(stored: string): string {
  return suffixedLayoutName(stored, "_marks");
}

function suffixedLayoutName(stored: string, suffix: string): string {
  const extension = layoutExtensionOf(stored);
  const room = MAX_LAYOUT_NAME_LENGTH - suffix.length - extension.length;
  const base = displayLayoutName(stored).slice(0, Math.max(room, 0));
  return `${base}${suffix}${extension}`;
}

function layoutExtensionOf(name: string): string {
  const lowered = name.toLowerCase();
  return LAYOUT_EXTENSIONS.find((extension) => lowered.endsWith(extension)) ?? "";
}

/**
 * The whole header value, so no call site assembles one.
 *
 * Both forms, because neither alone is enough. `filename` is a quoted ASCII
 * token and most of this lab's names are Korean, so it carries a transliterated
 * fallback for a reader that understands nothing else. `filename*` is RFC 5987
 * and is what every current browser actually reads, so it carries the real
 * name. The route this replaces had one `filename`, percent-encoded, which no
 * browser decodes: a Korean name arrived on disk as its own escape sequence.
 *
 * Total by construction rather than by trusting its caller. The ASCII half
 * keeps only printable ASCII and then replaces the two characters that could
 * end its quoted string, and the extended half is percent-encoded, so no input
 * reaches the header as a character the header reads as syntax.
 */
export function contentDispositionFor(name: string): string {
  const ascii = name.replace(/[^\u0020-\u007e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeExtended(name)}`;
}

/** encodeURIComponent leaves `'()*` alone and RFC 5987's attr-char does not allow them. */
function encodeExtended(name: string): string {
  return encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
