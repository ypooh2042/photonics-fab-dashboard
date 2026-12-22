/**
 * A picture on a catalog entry, with the line that says what it is.
 *
 * D13 AND D150 ARE ONE STRUCTURE AND TWO QUESTIONS. A resist can carry two
 * pictures of the same quantity: a photo of a spin curve somebody uploaded,
 * and a chart this surface drew from the points somebody typed in. They
 * stacked one under the other, 521px of them on a 44px row, and nothing on
 * screen said which was the measurement and which was the drawing (D13) or
 * which resist either belonged to (D150). Both are answered by a caption, so
 * both are answered here.
 *
 * A `figure` AND NOT TWO SIBLINGS, which is the whole reason this is a
 * component rather than a `<p>` after each picture. A record's children are
 * laid out at the record's own gap, so a loose caption would sit as far from
 * its picture as the picture sits from the facts, which is the floating this
 * exists to end. The figure binds the two and `.catalog-figure` gives them the
 * tight gap a label gets.
 *
 * THE CALLER SUPPLIES THE WHOLE LINE. Which entry a picture is of is the
 * caller's fact and which kind of picture it is is the caller's choice of
 * key, so nothing here reads the dictionary and this file has no language in
 * it at all.
 */
export default function CatalogFigure({
  caption,
  children,
}: {
  readonly caption: string;
  readonly children: React.ReactNode;
}) {
  return (
    <figure className="catalog-figure">
      {children}
      <figcaption className="meta">{caption}</figcaption>
    </figure>
  );
}
