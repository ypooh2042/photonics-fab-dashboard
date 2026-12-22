import { photoNamesOf, type DescribedStepType } from "./step-description-markup";
import { placedStepDescriptionsOf } from "./step-descriptions";

/**
 * What a browser is told the bytes are, per extension, as a closed table.
 *
 * SVG IS SERVED AND IS NOT AN EXCEPTION HERE, although it is the one image of the
 * fifty-seven that is in git. `cassette-windows.svg` is the cassette window
 * diagram and it is the lab's own drawing, placed by the same hand as the
 * screenshots, so giving it a second source would put a branch in this route
 * whose only input is which file it is, and a second line in deploy/README.md
 * saying which file to skip. It is referenced from an `<img>`, where a browser
 * runs no script in an SVG document, and `nosniff` goes out beside it.
 *
 * The diagram draws itself with `fill="currentColor"`, which in an `<img>`
 * resolves to the document's initial ink rather than the page's, so the page
 * gives the picture the white ground `.spin-curve-photo` already gives an
 * exported plot, for that rule's own reason.
 */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

export interface StepPhoto {
  readonly stepType: DescribedStepType;
  /** A literal out of the registry, which is what makes it safe to join to a path. */
  readonly file: string;
  readonly contentType: string;
}

/**
 * The registry row for one request, or `null` when the pair names no photo that
 * step type's document shows.
 *
 * THE REGISTRY IS THE DOCUMENT AND IS NOT WRITTEN DOWN. A hand-kept list would
 * be a second answer to what each document embeds, and it would be wrong the
 * first time the owner dropped a screenshot into the markdown. It used to be
 * built once at module load off a committed module; the prose left git, so this
 * reads the document the same way the page does, through
 * lib/beta/step-descriptions.ts and its mtime-keyed cache. A step type whose
 * document nobody has placed offers no photo at all.
 *
 * WHY A ROUTE OVER A REGISTRY RATHER THAN FILES UNDER `public/`, which is
 * design-rule-documents.ts's argument and holds here for the same two measured
 * reasons. This repository is public, so bytes in `public/` are published on the
 * next push, and the NNFC screenshots carry a real name and an account id. And
 * `next start` reads the `public/` listing once at boot, so a file dropped there
 * on the live box 404s until the service is restarted, which is exactly the
 * operation placing these by hand is meant to avoid.
 *
 * HOW A DYNAMIC SEGMENT IS SAFE WITH A FILE NAME IN IT. The step type is parsed
 * against `DESCRIBED_STEP_TYPES` at the route's boundary, so only a described
 * value reaches the handler. The file name is not joined to a path: it
 * is looked up in that step type's own list and the literal that was found
 * there is what reaches
 * `path.join`. So the set of paths the route can open is exactly the names that
 * document embeds, and nothing a caller typed is ever part of one. A name that
 * is not in the list is `not_found` and never a read. The other half of that
 * argument is `isOnePathComponent` in step-description-markup.ts, which refuses
 * an embed naming a folder or a `..`, and which is why a document arriving from
 * outside git cannot write a traversal into this list.
 *
 * KEYED ON THE PAIR AND NOT ON THE NAME ALONE, because the folder is the owner's
 * own unit: a picture arrives by being dropped into `docs/<type>/`, which is also
 * how the Obsidian embed beside it resolves. Five names now sit in two folders
 * each. `emc_14.jpg` is in resist coating's and e-beam's, and `1.png` through
 * `4.png` are in chip prep's and CVD's, because the two commission procedures
 * walk a reader through the same NNFC screens. All five pairs are byte-identical
 * today, which is a copy the owner made and not a fact anything holds, and a flat
 * set of names would quietly make replacing one of them replace both.
 *
 * The returned `file` is the registry's own string. A caller that joins the value
 * it was given instead has reintroduced the traversal this function exists to
 * remove, which is why the row carries the name rather than only confirming it.
 */
export function findStepPhoto(stepType: DescribedStepType, requested: string): StepPhoto | null {
  const file = placedStepDescriptionsOf(stepType)
    .flatMap(photoNamesOf)
    .find((name) => name === requested);
  if (file === undefined) return null;
  const dot = file.lastIndexOf(".");
  const contentType = CONTENT_TYPES[file.slice(dot).toLowerCase()];
  if (contentType === undefined) return null;
  return { stepType, file, contentType };
}

/** Named once, here, so the page's `<img>` and the route's path cannot be spelled differently. */
export function stepPhotoHref(stepType: DescribedStepType, file: string): string {
  return `/api/beta/step-photos/${stepType}/${encodeURIComponent(file)}`;
}
