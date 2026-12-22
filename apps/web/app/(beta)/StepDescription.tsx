import { Fragment } from "react";
import Link from "next/link";
import StepDescriptionFold from "./StepDescriptionFold";
import { DownloadIcon } from "./glyphs";
// The typeset formulas' stylesheet, and the one runtime cost of drawing them.
// It is imported here rather than in the beta layout so that it reaches the one
// route that has math on it: `app/(beta)/steps/StepGlyph.tsx` imports its
// own sheet the same way. The fonts it names come with it, resolved out of
// node_modules by the CSS pipeline and served from /_next/static/media, so the
// page asks no CDN for anything. apps/web/lib/beta/step-description-math.ts
// says why that is the only thing KaTeX costs here.
import "katex/dist/katex.min.css";
import type { AdminContact } from "@/lib/beta/accounts";
import {
  documentRuns,
  headingSlug,
  soleAttachmentOf,
  type AttachmentSpan,
  type Block,
  type DescribedStepType,
  type FigureBlock,
  type ListItem,
  type Span,
  type StepDescription as StepDescriptionDoc,
  type TableRow,
} from "@/lib/beta/step-description-markup";
import { stepAttachmentHref } from "@/lib/beta/step-attachments";
import { stepPhotoHref } from "@/lib/beta/step-photos";
import { translate, type DictKey, type Lang } from "@/lib/i18n";

/**
 * One process type's long description, drawn.
 *
 * A RENDERER OF TWELVE SHAPES, NOT A MARKDOWN LIBRARY. The documents use two
 * heading levels, paragraphs, bold, italic, inline code, inline and display math,
 * tables, nested lists, figures with a caption, a link to a file beside the
 * document, and the admin placeholder.
 * step-description-markup.ts parses exactly that and refuses the rest, so every
 * arm below has a document behind it and there is no arm for a syntax nobody
 * wrote. Ten of those twelve are React elements holding text, so React escapes
 * every character of them.
 *
 * THE OTHER TWO ARE THE FORMULAS AND THEY ARE THIS FILE'S ONLY
 * `dangerouslySetInnerHTML`. The previous round emitted none at all, so the
 * exception has to earn itself, and here is the argument.
 *
 * WHAT GOES IN. Four things, and the fourth is the one that matters. The string
 * is `span.html` or `block.html` off a document lib/beta/step-descriptions.ts
 * read out of `docs/<type>/step-descriptions.md` on this box, and the only
 * producer of either field is `katex.renderToString` in
 * lib/beta/step-description-math.ts. So the bytes below are KaTeX's output over
 * TeX that a file on the serving filesystem holds, and there is no path from a
 * request, a form, a database row or a file upload into either field.
 *
 * THAT SOURCE USED TO BE A COMMITTED MODULE AND THE DIFFERENCE IS WORTH SAYING.
 * The markdown is gitignored now, placed on the box by hand beside the pictures
 * (deploy/README.md), so the sentence that carried this argument before, that
 * the TeX went through code review, no longer holds. What holds instead is that
 * writing it needs filesystem access to the service's own tree, which is a
 * strictly narrower set of people than a pull request is, and that the paragraph
 * below bounds what any TeX at all can do here.
 *
 * WHAT KaTeX CAN PUT IN IT. `trust: false`, which is that module's own
 * paragraph: with it off, `\href`, `\url`, `\htmlClass`, `\htmlId`,
 * `\htmlStyle` and `\htmlData` are refused, so even a formula somebody wrote to
 * be hostile cannot carry an attribute of its own choosing into this markup. The
 * one place an authored value does reach an attribute is the MathML
 * `<annotation>`, which holds the TeX source and which KaTeX escapes.
 *
 * WHY NOT ELEMENTS INSTEAD. `\frac{A\,D}{I}` is a stack of two boxes with a rule
 * between them at a measured offset, and KaTeX expresses that as nested spans
 * carrying computed `style` heights. Rebuilding that from this file's own
 * elements would be a second implementation of a typesetter, which is the thing
 * the dependency was taken on to avoid.
 *
 * THE DOCUMENT'S HEADINGS STEP DOWN FROM THE PAGE'S, which is why `##` lands on
 * `h3` and `###` on `h4`. The page's own `h1` is the step type's name, and its
 * other sections, 고를 수 있는 항목 and 이 단계가 적는 것, are `h2`s at
 * `.tagline`. A reader scanning the page therefore sees where the long prose
 * begins and ends, which a flat run of fourteen `h2`s would not say.
 *
 * THE THREE SIZES ARE THE FILE'S OWN LADDER, AFTER THE OWNER COULD NOT SEE THE
 * SECTIONS. They first shipped as 21/17/14, which put a section heading at the
 * body's own 17px and a subsection at 14px, BELOW it, so only weight separated
 * a section from the paragraph under it. The owner read the live page and said
 * 섹션 구분이 잘 안가. Each level moved up one rung to 28/21/17, which is the
 * ladder design-system.css argues for in its own words beside `--type-display-md`:
 * `the title stands over its section headings by about what they stand over the
 * body`. No token was added; all three already existed.
 *
 * THE COST, WHICH IS REAL. The document's title is now 28px where the page's
 * other `h2`s stay at 21px, so it no longer reads as their peer. That is the
 * trade this surface can make, because the document is the page's long content
 * and those two are short lists, and because there is no token between 17 and
 * 21 to give the sections instead.
 *
 * KOREAN ONLY, SAID OUT LOUD, WHERE IT IS. An English reader gets the English
 * translation where one is placed beside the Korean document. Where none is,
 * they get the Korean document and one sentence naming the language, rather than
 * a page that changes language under them without saying so.
 */
export default function StepDescription({
  description,
  lang,
  admin,
}: {
  readonly description: StepDescriptionDoc;
  readonly lang: Lang;
  readonly admin: AdminContact | null;
}) {
  const draw: Draw = {
    stepType: description.stepType,
    admin,
    t: (key: DictKey) => translate(key, lang),
  };
  return (
    <>
      <h2 className="display-md">{description.title}</h2>
      {description.lang !== lang ? <p className="meta">{draw.t("betaStepDescKoreanOnly")}</p> : null}
      <div className="step-desc">
        {documentRuns(description.blocks, description.stepType, description.lang).map((run, index) =>
          run.kind === "folded" ? (
            <StepDescriptionFold key={index} title={run.title}>
              {run.blocks.map((block, inner) => (
                <BlockView key={inner} block={block} draw={draw} />
              ))}
            </StepDescriptionFold>
          ) : (
            <BlockView key={index} block={run.block} draw={draw} />
          ),
        )}
      </div>
    </>
  );
}

/**
 * What every arm below needs and no block carries. The step type is a fact about
 * the document rather than about a figure inside it, which is why it is here and
 * not a field on `FigureBlock`: a photo's name is only meaningful beside it, and
 * one copy of the pair cannot disagree with another.
 */
interface Draw {
  readonly stepType: DescribedStepType;
  readonly admin: AdminContact | null;
  readonly t: (key: DictKey) => string;
}

function BlockView({ block, draw }: { readonly block: Block; readonly draw: Draw }) {
  switch (block.kind) {
    case "heading":
      // The id is what a `(ref:<type>#<제목>)` link lands on, and
      // step-description-markup.ts owns its spelling so the two cannot drift.
      return block.level === 2 ? (
        <h3 className="tagline" id={headingSlug(plainText(block.spans, draw))}>
          <SpanRun spans={block.spans} draw={draw} />
        </h3>
      ) : (
        <h4 className="body-strong" id={headingSlug(plainText(block.spans, draw))}>
          <SpanRun spans={block.spans} draw={draw} />
        </h4>
      );
    case "paragraph": {
      // A line holding nothing but a download is the download, and
      // `soleAttachmentOf` is what decides that rather than this arm.
      const download = soleAttachmentOf(block.spans);
      return download === null ? (
        <p className="body">
          <SpanRun spans={block.spans} draw={draw} />
        </p>
      ) : (
        <DownloadRow span={download} draw={draw} />
      );
    }
    case "list":
      return block.marker === "decimal" ? (
        <ol className="step-desc-steps">
          <Items items={block.items} draw={draw} />
        </ol>
      ) : (
        <ul className="step-desc-list">
          <Items items={block.items} draw={draw} />
        </ul>
      );
    case "table":
      // The scroller belongs to the table and not to the page. The five-column
      // cassette table does not fit 400px of phone, and without a scrolling
      // parent the document itself would be wider than the viewport, which is
      // the overflow `control-fab shot` fails a run on.
      return (
        <div className="step-desc-scroll">
          <table className="step-desc-table">
            <thead>
              <Cells row={block.header} head draw={draw} />
            </thead>
            <tbody>
              {block.rows.map((row, index) => (
                <Cells key={index} row={row} head={false} draw={draw} />
              ))}
            </tbody>
          </table>
        </div>
      );
    case "figure":
      return <Figure block={block} draw={draw} />;
    case "formula":
      // A set-apart equation in its own band. KaTeX's `.katex-display` does the
      // centring inside it, and the band carries the tint and the scroller,
      // because `\frac{A\,D}{I}+t_{\text{cal}}+n_{\text{layer}}\,t_{\text{layer}}`
      // typeset is wider than 400px of phone.
      return <p className="step-desc-formula" dangerouslySetInnerHTML={{ __html: block.html }} />;
  }
}

function Items({ items, draw }: { readonly items: readonly ListItem[]; readonly draw: Draw }) {
  return (
    <>
      {items.map((item, index) => (
        <li key={index}>
          <SpanRun spans={item.spans} draw={draw} />
          {item.children.map((child, childIndex) => (
            <BlockView key={childIndex} block={child} draw={draw} />
          ))}
        </li>
      ))}
    </>
  );
}

function Cells({
  row,
  head,
  draw,
}: {
  readonly row: TableRow;
  readonly head: boolean;
  readonly draw: Draw;
}) {
  return (
    <tr>
      {row.map((cell, index) =>
        head ? (
          <th key={index} scope="col">
            <SpanRun spans={cell} draw={draw} />
          </th>
        ) : (
          <td key={index}>
            <SpanRun spans={cell} draw={draw} />
          </td>
        ),
      )}
    </tr>
  );
}

function Figure({ block, draw }: { readonly block: FigureBlock; readonly draw: Draw }) {
  /* `.catalog-figure` and not a second rule of its own. It is this surface's
     figure primitive: a measured gap that binds a caption to the picture above it
     and a larger one under the pair. The stylesheet carries the measurement. */
  return (
    <figure className="catalog-figure">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="step-desc-photo"
        src={stepPhotoHref(draw.stepType, block.file)}
        alt={block.caption === null ? draw.t("betaStepDescPhotoAlt") : plainText(block.caption, draw)}
        // The four figures the owner sized by hand, with Obsidian's `|342`.
        // The class carries the default and this narrows the ones carrying a
        // number, which on the Piranha beaker is what stops a photograph
        // reading as a diagram at full measure.
        //
        // `min()` AND NOT THE AUTHOR'S FIGURE ALONE, because an inline
        // `max-width` replaces the class's `max-width: 100%` rather than
        // joining it, and the picture then refuses to shrink under its own
        // number. `PECVD.png|524` is the first hand-set width wider than a
        // phone. Measured on /steps/cvd at a 400px viewport, the document
        // reported `scrollWidth: 548` against `clientWidth: 400` and every
        // paragraph on the page sat 524 wide, because the figure set the
        // column's min-content width. The other three are 342, 340 and 300 and
        // could never show it. Every figure is wider than its own number
        // intrinsically, so nothing moves at a width that fits.
        style={
          block.widthPx === null ? undefined : { maxWidth: `min(100%, ${block.widthPx}px)` }
        }
      />
      {block.caption === null ? null : (
        <figcaption className="meta">
          <SpanRun spans={block.caption} draw={draw} />
        </figcaption>
      )}
    </figure>
  );
}

/**
 * A download on a line of its own, drawn as the design rules page draws one.
 *
 * THE OWNER CHOSE THIS SHAPE OVER THE OTHER ONE THE SITE HAD. Both surfaces
 * offer a file, and until now they offered it differently. /slots/notices
 * draws a named row with a glyph beside it, and the prose here drew an
 * underlined span inside the sentence. 그게 깔끔해보여, about the first. So this
 * is the notices page's markup and not a second spelling of it, and nothing
 * here invents a class, so a reader comparing the two surfaces is comparing one
 * rule set.
 *
 * ONE ROW AND NOT TWO BLOCKS, which is the measurement notices/page.tsx carries
 * beside the same markup. `.meta` and `.icon-btn` are both block-level, so as
 * siblings they each take a line of their own; `.record-actions` is already a
 * centred flex row, so inside it the name and the glyph share one.
 *
 * THE NAME IS THE AUTHOR'S LABEL AND NOT THE FILE NAME, which is the one place
 * the two surfaces differ and the difference is in their sources. A design rule
 * document is a registry row whose `downloadName` is the only name there is;
 * here the author wrote 포토마스크 발주신청서 양식 beside `Mask발주신청서_….xls`
 * in their own document, and that sentence is what the reader came for.
 *
 * THE DICTIONARY ENTRY IS THE NOTICES PAGE'S OWN, deliberately shared rather
 * than copied. It is one word, 내려받기, and a second entry holding the same
 * word is the thing that drifts. The two controls would then be able to say
 * different things in English while looking identical. The key's name still
 * says `Notice`, which is where the word was first needed and not a claim about
 * where it may be read.
 *
 * A PLAIN `<a>` AND NOT `next/link`, for the reason the inline arm below spells
 * out. The href answers with bytes, so a prefetch would download the file to
 * look at the page.
 */
function DownloadRow({ span, draw }: { readonly span: AttachmentSpan; readonly draw: Draw }) {
  return (
    <div className="record-actions">
      <p className="meta">{span.text}</p>
      <a
        className="icon-btn"
        href={stepAttachmentHref(draw.stepType, span.file)}
        aria-label={`${span.text} · ${draw.t("betaNoticeDocumentDownload")}`}
      >
        <DownloadIcon />
      </a>
    </div>
  );
}

function SpanRun({ spans, draw }: { readonly spans: readonly Span[]; readonly draw: Draw }) {
  return (
    <>
      {spans.map((span, index) => (
        <Fragment key={index}>
          {span.kind === "strong" ? (
            <strong>
              {span.parts.map((part, at) =>
                part.kind === "code" ? (
                  <code key={at} className="step-desc-code">
                    {part.text}
                  </code>
                ) : (
                  <Fragment key={at}>{part.text}</Fragment>
                ),
              )}
            </strong>
          ) : span.kind === "emphasis" ? (
            <em>{span.text}</em>
          ) : span.kind === "code" ? (
            <code className="step-desc-code">{span.text}</code>
          ) : span.kind === "math" ? (
            // A bare span and no class of its own. KaTeX's `.katex` is the hook
            // the stylesheet needs, and the element is here only because
            // `dangerouslySetInnerHTML` needs one to hang off. Inline, so the
            // formula sits on the sentence's own baseline.
            <span dangerouslySetInnerHTML={{ __html: span.html }} />
          ) : span.kind === "admin" ? (
            adminWord(span.field, draw)
          ) : span.kind === "link" ? (
            <Link className="text-link" href={span.href}>
              {span.text}
            </Link>
          ) : span.kind === "attachment" ? (
            // A DOWNLOAD INSIDE A SENTENCE, WHICH IS NO LONGER A SHAPE THIS
            // SURFACE OFFERS. A paragraph holding nothing else is drawn by
            // `DownloadRow` above, which is what the owner chose; the author's
            // own gate, scripts/check-step-descriptions.ts, refuses an
            // attachment anywhere else and names the fix. So this arm is what
            // draws a document the gate has not been run over yet, and a
            // sentence rather than a control is deliberate here. The row is a
            // `<div>`, and a `<div>` inside a `<p>` is markup a browser
            // re-parses, which would move the control out of the sentence that
            // explains it.
            //
            // The owner's recorded feedback that a link has to LOOK like a link
            // still holds and still decides this arm. What the owner's later
            // call changed is the reading of the paragraph above it. A line
            // that is only a download is a download control and not prose with
            // a link in it, so the feedback no longer reaches it. `.text-link` is what
            // keeps the words here a link both in behaviour and in appearance,
            // which are separate checks.
            //
            // A plain `<a>` and not `next/link`, because the href is a route
            // that answers with bytes and a `content-disposition` of
            // attachment. A client navigation to it would have nothing to
            // render, and prefetching it would download the file to look at the
            // page.
            <a className="text-link" href={stepAttachmentHref(draw.stepType, span.file)}>
              {span.text}
            </a>
          ) : (
            span.text
          )}
        </Fragment>
      ))}
    </>
  );
}

/**
 * The site admin's name or address, or the word for a vacant office.
 *
 * `site_admin` ships empty and only ./admin_account fills it, so the office can
 * genuinely be unheld. Both columns are NOT NULL with a non-blank CHECK, so a row
 * that exists answers both and there is no half-filled case.
 */
function adminWord(field: "name" | "email", draw: Draw): string {
  if (draw.admin === null) return draw.t("betaStepDescAdminUnset");
  return field === "name" ? draw.admin.displayName : draw.admin.email;
}

/** A run of spans as one string, for an `alt` attribute, which cannot hold elements. */
function plainText(spans: readonly Span[], draw: Draw): string {
  return spans
    .map((span) => {
      switch (span.kind) {
        case "admin":
          return adminWord(span.field, draw);
        case "math":
          return span.tex;
        case "strong":
          return span.parts.map((part) => part.text).join("");
        default:
          return span.text;
      }
    })
    .join("");
}
