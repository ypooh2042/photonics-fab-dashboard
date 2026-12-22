import type { DictKey } from "@/lib/i18n";
import { pickableLabel, type LayoutAnalysisState } from "./layout-analysis-state";

/**
 * What a chip may be drawn from, as one list of rows a reader picks down.
 *
 * The three cases used to be three branches of JSX inside a `<select>`: an
 * option for 레이아웃 없음, an option for the tombstone written only when the
 * chip named one, and the live layouts mapped after them. One list instead,
 * because every consumer of those branches asks the same three questions of
 * them. What is on offer, which row is the one in hand, and whether the row
 * under the cursor is a choice at all.
 */

export interface LayoutChoiceView {
  readonly id: number;
  readonly name: string;
  /** Only a ready layout is a choice; one still analyzing or failed is listed and blocked. */
  readonly analysis: LayoutAnalysisState;
}

/**
 * The layout a chip names, as the head reads it.
 *
 * Three cases and not a nullable name, because `no layout` and `the layout was
 * deleted` are different facts about the chip and a reader told the first when
 * the second holds would go looking for a GDS the row still points at.
 * SELECT_CHIP_SUMMARIES argues the same for the listing.
 */
export type ChipLayoutView =
  | { readonly kind: "none" }
  | { readonly kind: "linked"; readonly id: number; readonly name: string }
  | { readonly kind: "deleted"; readonly id: number };

/**
 * What a row settles the chip on, which is the route's own argument.
 *
 * `null` AND NOT THE EMPTY STRING the box used to carry. A `<select>` holds
 * strings, so clearing a chip's layout was spelled `""` in the control and
 * `null` on the wire, and one line in the submit translated between them. A
 * list of buttons has no such requirement, so the two spellings collapse into
 * the one the route already takes.
 */
export type LayoutPick = number | null;

export interface LayoutPickRow {
  readonly pick: LayoutPick;
  readonly label: string;
  /**
   * A row shown and not offered: the tombstone a chip names, where picking it
   * changes nothing, and a layout whose analysis is not ready, which has no
   * layers for a chip to read yet.
   */
  readonly blocked: boolean;
}

/**
 * Which row the picker opens on, which is whatever the chip names right now.
 *
 * The tombstone included, so a reader opening the list is told what the chip
 * points at before they are asked what to point it at instead. Leaving it out
 * would make the list open on 레이아웃 없음, which is the same lie the old box
 * told the moment it rendered.
 */
export function layoutPickOf(layout: ChipLayoutView): LayoutPick {
  return layout.kind === "none" ? null : layout.id;
}

/**
 * 레이아웃 없음 first and always, because clearing a chip's layout is a real
 * action and not the absence of one. Then the tombstone when there is one, then
 * what this designer has uploaded, in the order the page handed them over. An
 * upload still being analyzed is in that list as itself, blocked and saying so,
 * rather than missing from it.
 */
export function layoutPickRows(
  layout: ChipLayoutView,
  layouts: readonly LayoutChoiceView[],
  t: (key: DictKey) => string,
): readonly LayoutPickRow[] {
  return [
    { pick: null, label: t("betaChipsLayoutNone"), blocked: false },
    ...(layout.kind === "deleted"
      ? [{ pick: layout.id, label: t("betaFlowLayoutDeleted"), blocked: true }]
      : []),
    ...layouts.map((choice) => ({
      pick: choice.id,
      label: pickableLabel(choice.name, choice.analysis, t),
      blocked: choice.analysis !== "ready",
    })),
  ];
}
