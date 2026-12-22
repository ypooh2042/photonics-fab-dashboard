/**
 * The one way this surface shows an analyzer preview, so the reason below is
 * written once and cannot drift between the pages that show one.
 *
 * An <img> rather than inline markup. The preview comes out of a file the
 * designer supplied, and an SVG referenced this way cannot run script, where
 * the same document injected into the page could.
 *
 * It takes the id of a PNG preview and nothing else: `Layout.previewFileId`
 * holds why a flat SVG is never one, and a caller whose layout has none shows
 * its no-preview sentence instead of this.
 *
 * THE SHAPE IS THE CALLER'S AND THE FRAME IS THE STYLESHEET'S, which is D128.
 * The drawing inside the file is already at the ratio of the box the analyzer
 * framed it on; what is square is the frame around it. So the one thing this
 * component adds is the ratio the frame should take, as a custom property the
 * two classes that draw a preview both read. lib/beta/layout-extent.ts holds where the number comes
 * from and why cropping to it throws away only white.
 */
export default function LayoutPreview({
  fileId,
  className,
  alt,
  ratio,
}: {
  fileId: number;
  className: string;
  alt: string;
  /** The framed box's width over its height (`previewBox`), or null for a layout with no measurable extent. */
  ratio: number | null;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={`/api/beta/files/${fileId}`}
      alt={alt}
      style={ratio === null ? undefined : ({ "--layout-aspect": ratio } as React.CSSProperties)}
    />
  );
}
