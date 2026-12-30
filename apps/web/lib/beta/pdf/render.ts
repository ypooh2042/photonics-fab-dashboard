import type { PdfDocument } from "./doc-model";
import { footerOps, PAGE, pagesOf } from "./layout";
import type { PageOp } from "./page-ops";
import { openDocument } from "./pdf-fonts";

/**
 * A document as the bytes of a PDF. The text in it is text, so a name can be
 * searched for and a coordinate copied out.
 */

type Document = ReturnType<typeof openDocument>["document"];

/** pdfkit takes a whole pattern as well as one length; its types only name the length. */
function setDash(document: Document, dash: readonly number[] | undefined): void {
  if (dash === undefined) document.undash();
  else document.dash(dash as unknown as number);
}

function draw(document: Document, op: PageOp): void {
  switch (op.kind) {
    case "text":
      if (op.text === "") return;
      document
        .font(op.weight)
        .fontSize(op.size)
        .fillColor(op.color)
        .text(op.text, op.x, op.y, { lineBreak: false });
      return;
    case "line":
      document.lineWidth(op.width).strokeColor(op.color);
      setDash(document, op.dash);
      document.moveTo(op.x1, op.y1).lineTo(op.x2, op.y2).stroke();
      return;
    case "rect":
      if (op.fill !== undefined) document.rect(op.x, op.y, op.width, op.height).fill(op.fill);
      if (op.stroke !== undefined) {
        document.lineWidth(op.stroke.width).strokeColor(op.stroke.color);
        setDash(document, op.stroke.dash);
        document.rect(op.x, op.y, op.width, op.height).stroke();
      }
      return;
    case "clip":
      document.save();
      document.rect(op.x, op.y, op.width, op.height).clip();
      for (const inner of op.ops) draw(document, inner);
      document.restore();
      return;
  }
}

/** Hands the process back between pages, so a long document does not hold every other request behind it. */
const breath = () => new Promise<void>((resolve) => setImmediate(resolve));

export async function renderPdf(source: PdfDocument): Promise<Buffer> {
  const { document, faces } = openDocument(source.name);
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  const pages = pagesOf(source, faces);
  for (const [index, ops] of pages.entries()) {
    document.addPage({ size: [PAGE.width, PAGE.height], margin: 0 });
    for (const op of [...ops, ...footerOps(source.name, index + 1, pages.length, faces)]) draw(document, op);
    await breath();
  }
  document.end();
  return finished;
}
