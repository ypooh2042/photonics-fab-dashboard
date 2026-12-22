import katex from "katex";
import type { Typeset } from "./step-description-markup";

/**
 * TeX to HTML, in the server process, once per document per save.
 *
 * NO BROWSER DOWNLOADS A TYPESETTER AND THAT HALF HAS NOT MOVED. What a reader
 * gets is the stylesheet, which StepDescription.tsx imports beside the markup;
 * KaTeX's 290 kB of JavaScript stays on this side. What moved is when this runs.
 * It used to run in `npm run docs:step-descriptions`, and the markup it made
 * shipped as a committed module, which published the owner's prose in a public
 * repository. lib/beta/step-descriptions.ts parses the markdown off disk now,
 * behind an mtime-keyed cache, so a formula is typeset when the owner saves the
 * document rather than when somebody commits, and `katex` is a dependency of the
 * running app rather than of the toolchain.
 *
 * IT IS STILL A SEPARATE FILE FROM THE PARSER, for the half of the old reason
 * that outlived the generator. app/(beta)/StepDescription.tsx imports
 * `documentRuns` out of step-description-markup.ts to draw a document, so a
 * `katex` import in that module would follow the renderer into whatever bundle
 * it lands in. The parser declares `Typeset` and is handed one;
 * lib/beta/step-descriptions.ts hands it over on the serving path and
 * scripts/check-step-descriptions.ts on the owner's own box.
 *
 * `katex` IS PINNED TO AN EXACT VERSION IN package.json, like `next`, `react`
 * and `zod`, and it is load-bearing rather than a habit. What this returns is
 * the one thing on this surface that reaches `dangerouslySetInnerHTML`, and
 * StepDescription.tsx's argument for allowing it names this function as the only
 * producer of those bytes and `trust: false` below as what bounds them. A
 * floating range would move the subject of that argument with nobody reading it.
 */

/**
 * The options, each of which is a decision rather than a default worth leaving
 * implicit.
 *
 * `throwOnError` is the whole of requirement six. KaTeX's default renders a
 * broken formula as its own source in red and carries on, which is a page that
 * looks wrong to a reader and green to every gate; with this, a formula KaTeX
 * cannot read refuses out of the parse, which `npm run docs:check-step-descriptions`
 * reports as a failure and which the page reports by not drawing.
 * `strict: "error"` extends that to the input KaTeX would merely warn about,
 * such as Unicode text sitting in math mode.
 *
 * `output` is the default said out loud, because the pair it names is what
 * makes the formula readable twice. `katex-html` is the visual typesetting and
 * carries `aria-hidden`; the MathML beside it is what a screen reader is given.
 * Asking for `html` alone would render the same pixels and leave seventeen
 * formulas with no accessible text at all.
 *
 * `trust: false` is also the default, and it is the sentence that bounds the
 * `dangerouslySetInnerHTML` on the other side. With it off, `\href`, `\url`,
 * `\htmlClass`, `\htmlId`, `\htmlStyle` and `\htmlData` are refused, so no TeX
 * source can put an attribute of its own choosing into the HTML this returns.
 */
export const typesetTex: Typeset = (tex, display) =>
  katex.renderToString(tex, {
    displayMode: display,
    throwOnError: true,
    strict: "error",
    output: "htmlAndMathml",
    trust: false,
  });
