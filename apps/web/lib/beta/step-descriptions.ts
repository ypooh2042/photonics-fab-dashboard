import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Lang } from "../i18n";
import {
  STEP_DESCRIPTION_FILE,
  parseStepDescription,
  type DescribedStepType,
  type StepDescription,
} from "./step-description-markup";
import { typesetTex } from "./step-description-math";

/**
 * The owner's long descriptions of a process type, read off disk when a page asks
 * for one.
 *
 * WHY THE MARKDOWN IS NOT IN GIT, WHICH IS WHY THIS FILE EXISTS AT ALL. This
 * repository is public and these documents are the lab's own teaching material,
 * so the `docs/<type>/step-descriptions.md` files are gitignored beside the
 * screenshots they embed and placed on the box by hand, the way deploy/README.md
 * already asks for the pictures. A generated module carrying the parsed blocks
 * published every line of that prose on the next push, and it is gone.
 *
 * WHAT MOVED INTO THE SERVER PROCESS. The parse and KaTeX both. A formula KaTeX
 * refuses used to be a red commit and is now one page refusing to draw, which is
 * why `npm run docs:check-step-descriptions` exists: it is the gate the generator
 * used to be, run against every document in `docs/` on the owner's own box.
 * What the move buys is the authoring loop. Editing a document in Obsidian and
 * reloading the page needed a 2-minute `next build` while the prose only reached
 * the page through a committed module.
 *
 * THE CACHE IS KEYED ON THE FILE'S mtime, AND THAT IS WHAT MAKES THE LOOP FREE.
 * `/steps/<type>` reads cookies through `requireActive`, so it renders per
 * request and is never statically generated; one `statSync` per request says
 * whether the parse can be reused, and the owner's save is the only thing that
 * invalidates it. Keyed on the resolved path rather than on the step type,
 * because the path is the document's identity and the root below is overridable.
 *
 * A PARSE THAT THROWS TAKES ONE STEP TYPE WITH IT AND NO MORE, and that is a
 * property of the shape rather than of a `try`. Nothing here reads a document it
 * was not asked for, so a broken formula in 칩 준비 cannot reach
 * /steps/cleaning. It is deliberately not caught: every refusal in
 * step-description-markup.ts names the file and the line for whoever is editing
 * that file, and swallowing it would turn one typo into a page quietly missing
 * its prose with the message nowhere a reader or the owner can see.
 */

/** `<root>/<step type>/step-descriptions.md` or `.en.md`, the layout the owner authors in, spelled once. */
export function stepDescriptionPath(root: string, stepType: string, lang: Lang): string {
  return path.join(root, stepType, STEP_DESCRIPTION_FILE[lang]);
}

/**
 * The folder the serving box holds those documents in.
 *
 * `process.cwd()` is `apps/web` under the service, which is the anchor
 * lib/beta/storage.ts resolves `../../data` off, and the turbopackIgnore marker
 * is the one that file carries on the same expression for the same reason.
 *
 * THE OVERRIDE IS WHAT MAKES THIS FILE TESTABLE, and it is `DB_PATH`'s own
 * bargain. The suite runs with its cwd at the repository root rather than at
 * `apps/web`, so the default resolves outside the checkout there and every test
 * of a read would pass by reading nothing at all.
 */
function documentsRoot(): string {
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    process.env.STEP_DESCRIPTIONS_ROOT ?? "../../docs",
  );
}

/** One parsed document beside the mtime it was parsed at. */
interface ParsedDocument {
  readonly mtimeMs: number;
  readonly description: StepDescription;
}

const parsed = new Map<string, ParsedDocument>();

/**
 * One step type's document in the reader's language, or `null` when nobody has
 * placed it.
 *
 * ABSENT IS AN ORDINARY STATE HERE, which is the photo route's own answer and for
 * its reason: a fresh clone has no `docs/chip_prep/` at all, and the page then
 * draws the registry's one-paragraph `about` without the long document rather
 * than 500ing. Only ENOENT reads that way. A file that is there and cannot be
 * read is a misconfigured box, and answering that with `null` would file it as
 * prose nobody has written yet.
 *
 * AN ENGLISH READER GETS THE KOREAN DOCUMENT WHERE NO TRANSLATION IS PLACED,
 * because the Korean prose is still the explanation, and the page says it is
 * Korean only off the returned `lang`.
 */
export function stepDescriptionOf(stepType: DescribedStepType, lang: Lang): StepDescription | null {
  const translated = lang === "ko" ? null : documentOf(stepType, lang);
  return translated ?? documentOf(stepType, "ko");
}

/**
 * Every language's document that is placed for one step type, which is what the
 * photo and download routes serve from: a reader in either language follows the
 * names their own document embeds.
 */
export function placedStepDescriptionsOf(stepType: DescribedStepType): readonly StepDescription[] {
  return (Object.keys(STEP_DESCRIPTION_FILE) as Lang[]).flatMap((lang) => {
    const description = documentOf(stepType, lang);
    return description === null ? [] : [description];
  });
}

function documentOf(stepType: DescribedStepType, lang: Lang): StepDescription | null {
  const file = stepDescriptionPath(documentsRoot(), stepType, lang);
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const seen = parsed.get(file);
  if (seen !== undefined && seen.mtimeMs === mtimeMs) return seen.description;
  const description = parseStepDescription(readFileSync(file, "utf8"), stepType, typesetTex, lang);
  parsed.set(file, { mtimeMs, description });
  return description;
}
