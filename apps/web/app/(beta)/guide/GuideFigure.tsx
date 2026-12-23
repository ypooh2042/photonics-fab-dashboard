import type { GuideFigureName } from "@/lib/beta/guides";

/**
 * A card's picture. The place is kept and the drawings are still to come, one
 * for each name.
 *
 * Hidden from a screen reader, so whatever a drawing shows has to be in the
 * card's sentences as well.
 */
export default function GuideFigure({ name }: { readonly name: GuideFigureName }) {
  return <div className="guide-figure" data-figure={name} aria-hidden="true" />;
}
