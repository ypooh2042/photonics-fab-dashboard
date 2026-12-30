/**
 * Where a line of a printed document may end.
 *
 * pdfkit breaks a line by the Unicode line-breaking rules, which let one end
 * between any two Hangul syllables. That is right for a newspaper column and
 * wrong here: a cell reading `전자빔 노광` came out as `전자빔 노` over `광`. So
 * lines end at an ordinary space and nowhere else, which is how the screen's
 * `word-break: keep-all` reads.
 *
 * A NO-BREAK SPACE IS NOT A SPACE HERE, which is how `factRun` and `withUnit`
 * keep a figure beside its unit on the screen and why their text can be handed
 * over as it is.
 *
 * ONE WORD WIDER THAN ITS CELL IS CUT RATHER THAN LEFT TO RUN OUT OF IT. A
 * layout's file name has no spaces and may be 120 characters. It is cut after a
 * mark a file name is built of where one falls inside the cell, and between two
 * characters where none does. Nothing is added at the cut: a hyphen would read
 * as part of the name.
 */

/** The printed width of a run of text, in points. */
export type Measure = (text: string) => number;

/** The marks a long name may be cut after. */
const NAME_JOINTS = "_-./,:)";

/**
 * How little of the line a cut at a mark may leave used. Below it the cut falls
 * between two characters, so one early underscore does not leave a line all but
 * empty.
 */
const LEAST_FILLED = 0.5;

/** The longest start of one word that fits, never shorter than one character. */
function headThatFits(characters: readonly string[], maxWidth: number, measure: Measure): number {
  let fitting = 1;
  let low = 2;
  let high = characters.length;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (measure(characters.slice(0, middle).join("")) <= maxWidth) {
      fitting = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  const joint = characters
    .slice(0, fitting)
    .findLastIndex((character) => NAME_JOINTS.includes(character));
  return joint + 1 >= fitting * LEAST_FILLED ? joint + 1 : fitting;
}

/** One word as the pieces its cell can hold. */
function piecesOf(word: string, maxWidth: number, measure: Measure): readonly string[] {
  const pieces: string[] = [];
  let rest = [...word];
  while (rest.length > 1 && measure(rest.join("")) > maxWidth) {
    const at = headThatFits(rest, maxWidth, measure);
    pieces.push(rest.slice(0, at).join(""));
    rest = rest.slice(at);
  }
  return rest.length === 0 ? pieces : [...pieces, rest.join("")];
}

/** One paragraph, which is text with no line feed in it. */
function paragraphLines(text: string, maxWidth: number, measure: Measure): readonly string[] {
  const space = measure(" ");
  const lines: string[] = [];
  let line = "";
  let width = 0;
  for (const word of text.split(" ").filter((part) => part !== "")) {
    for (const [index, piece] of piecesOf(word, maxWidth, measure).entries()) {
      const pieceWidth = measure(piece);
      // The second piece of a cut word always opens a line: the cut is only
      // there because the word did not fit on one.
      const joins = line !== "" && index === 0 && width + space + pieceWidth <= maxWidth;
      if (joins) {
        line = `${line} ${piece}`;
        width += space + pieceWidth;
        continue;
      }
      if (line !== "") lines.push(line);
      line = piece;
      width = pieceWidth;
    }
  }
  return line === "" ? lines : [...lines, line];
}

/**
 * The text as the lines to print. A typed line feed is kept, a blank line
 * between two paragraphs is kept, and empty text is one empty line, so a cell
 * always has a height.
 */
export function fitLines(text: string, maxWidth: number, measure: Measure): readonly string[] {
  return text
    .replaceAll("\r\n", "\n")
    .replaceAll("\t", " ")
    .trimEnd()
    .split("\n")
    .flatMap((paragraph) => {
      const lines = paragraphLines(paragraph, maxWidth, measure);
      return lines.length === 0 ? [""] : lines;
    });
}

/** The widest word, which is the narrowest a column can be without cutting one. */
export function widestWord(text: string, measure: Measure): number {
  return Math.max(0, ...text.split(/[ \n\t]/).map(measure));
}
