import type { Layout } from "./layouts";

/** What the workbench puts above its cards. */
export type LayoutHero =
  | { readonly kind: "rendered"; readonly layout: Layout; readonly previewFileId: number }
  | { readonly kind: "unrendered"; readonly layout: Layout }
  | { readonly kind: "none" };

/**
 * One layout read as what can be drawn of it.
 *
 * Three cases and not two, which is the whole of this module: the analyzer may
 * fail to draw a layout it otherwise stored, so "there is no layout" and "there
 * is a layout with no picture" are different sentences and a hero that
 * collapsed them would print a filename under an empty frame.
 *
 * IT USED TO PICK THE LAYOUT ITSELF, and that was the newest upload. The
 * workbench now shows the layout the most recently worked flow was drawn from,
 * so which layout is lib/beta/recent-flow.ts's question and this module is left
 * with the mapping. A designer who uploads a file and does not put it on a chip
 * no longer sees it here, which is the intended consequence: the hero answers
 * 내 공정 and not 내 업로드.
 */
export function heroOf(layout: Layout | null): LayoutHero {
  if (layout === null) return { kind: "none" };
  if (layout.previewFileId === null) return { kind: "unrendered", layout };
  return { kind: "rendered", layout, previewFileId: layout.previewFileId };
}
