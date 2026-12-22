/**
 * The picture a catalog entry carries, which today is a resist's spin curve.
 *
 * An <img> pointing at the authenticated route rather than markup inlined into
 * the page, which is the line LayoutPreview draws and for the same reason: a
 * document referenced this way cannot run script where the same bytes injected
 * into the page could. /api/beta/catalog-files/[id] answers with the type the
 * bytes were sniffed as on the way in and sends nosniff beside it, and
 * lib/beta/catalog-files.ts refuses SVG outright, so there is no format here
 * that could carry one.
 *
 * It takes the file id and not the type, so this needs no branch: which of the
 * three formats arrived is a column on the stored row.
 */
export default function CatalogImage({ fileId, alt }: { fileId: number; alt: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="spin-curve-photo" src={`/api/beta/catalog-files/${fileId}`} alt={alt} />;
}
