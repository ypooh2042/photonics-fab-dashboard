"use client";

import { useId, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { MARKER_LETTERS, type MarkerLetter } from "@/lib/beta/alignment-markers";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { numberFrom } from "../../FieldBoxes";

/**
 * One aligned exposure's mark centres, P and Q and on request R and S, as boxes.
 *
 * Marks are made and placed differently by different people, so every box
 * opens empty and nothing here derives one mark from another: the designer
 * types the centres of the two to four they use, in micrometres of the layout
 * with the origin at its centre, and an empty row is a mark they do not use.
 * step-debt.ts owes the box until two marks are whole.
 *
 * P AND Q ALWAYS, R AND S BEHIND A CHECKBOX. `일단 P, Q 마크만 뜨게 한 뒤에,
 * "R, S 마크 사용"을 누르면 R S 마크 좌표도 입력하는 형식으로.` Two marks is what
 * most designers use and what step-debt.ts asks for. The checkbox opens on when
 * the draft already holds an R or S centre, so nothing saved is ever hidden,
 * and turning it off takes R and S out of the draft: a box nobody can see must
 * not keep a mark that still counts or still reaches JobMaker.
 *
 * ONE ROW PER SHOWN LETTER, and the captions are the letter and the axis, which
 * are the machine's own words and the ones JobMaker's marker boxes wear. They
 * also have to differ per mark, because a box is named by its caption and four
 * marks would otherwise put four boxes called `x(µm)` on one pane.
 *
 * THE DRAFT KEEPS A HALF-TYPED MARK and the save does not. A mark with one
 * centre is a box somebody is still filling, so it stays on screen while the
 * wire sends only whole marks, which is `alignMarksOf`.
 */

/** One mark as its two boxes hold it, either centre possibly still untyped. */
export interface MarkDraft {
  readonly xUm?: number;
  readonly yUm?: number;
}

export type MarksDraft = Readonly<Partial<Record<MarkerLetter, MarkDraft>>>;

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** The two letters drawn only while 「R, S 마크 사용」 is on. */
const EXTRA_LETTERS: readonly MarkerLetter[] = ["R", "S"];

function holdsExtraMarks(marks: MarksDraft): boolean {
  return EXTRA_LETTERS.some((letter) => marks[letter] !== undefined);
}

/** The draft with R and S taken out, which is what turning them off writes. */
export function withoutExtraMarks(marks: MarksDraft): MarksDraft {
  return Object.fromEntries(
    Object.entries(marks).filter(([letter]) => !EXTRA_LETTERS.includes(letter as MarkerLetter)),
  );
}

/** The boxes' own reading of whatever the draft holds, keeping a mark with one centre typed. */
export function marksDraftOf(value: unknown): MarksDraft {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const bag = value as Readonly<Record<string, unknown>>;
  return Object.fromEntries(
    MARKER_LETTERS.flatMap((letter) => {
      const entry = bag[letter];
      if (typeof entry !== "object" || entry === null) return [];
      const xUm = finiteOrUndefined((entry as Record<string, unknown>).xUm);
      const yUm = finiteOrUndefined((entry as Record<string, unknown>).yUm);
      return xUm === undefined && yUm === undefined ? [] : [[letter, { xUm, yUm }]];
    }),
  );
}

/** The draft with one centre retyped, a mark with both boxes emptied being no mark at all. */
export function withMarkCentre(
  marks: MarksDraft,
  letter: MarkerLetter,
  axis: keyof MarkDraft,
  value: number | undefined,
): MarksDraft {
  const mark = { ...marks[letter], [axis]: value };
  const rest = Object.fromEntries(Object.entries(marks).filter(([held]) => held !== letter));
  return mark.xUm === undefined && mark.yUm === undefined ? rest : { ...rest, [letter]: mark };
}

export default function AlignMarksField({
  marks,
  busy,
  onChange,
}: {
  readonly marks: MarksDraft;
  readonly busy: boolean;
  readonly onChange: (next: MarksDraft) => void;
}) {
  const { t } = useLanguage();
  const boxId = useId();
  const [extra, setExtra] = useState(() => holdsExtraMarks(marks));

  function row(letter: MarkerLetter) {
    return (
      <div className={FIELD_PACK} key={letter}>
        {(["xUm", "yUm"] as const).map((axis) => {
          const caption = `${letter} ${axis === "xUm" ? "x" : "y"}(µm)`;
          const box = fieldMarkup({
            base: `${boxId}-${letter}${axis}`,
            caption,
            width: "digits",
            drawn: {},
          });
          const value = marks[letter]?.[axis];
          return (
            <label className={box.className} key={axis}>
              <span>{caption}</span>
              <input
                name={`alignMark${letter}${axis === "xUm" ? "X" : "Y"}`}
                type="number"
                step="any"
                disabled={busy}
                value={value === undefined ? "" : String(value)}
                onChange={(event) =>
                  onChange(withMarkCentre(marks, letter, axis, numberFrom(event.target.value)))
                }
                {...box.control}
              />
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flow-card">
      <div className="flow-card-head">
        <span className="caption-strong">{t("betaFlowAlignMarksHeading")}</span>
      </div>
      {MARKER_LETTERS.filter((letter) => !EXTRA_LETTERS.includes(letter)).map(row)}
      {/* Between Q and R, so ticking it opens the rows under it and the box
          the pointer is on does not move. */}
      <label className="recipe-check">
        <input
          name="alignMarksExtra"
          type="checkbox"
          disabled={busy}
          checked={extra}
          onChange={(event) => {
            setExtra(event.target.checked);
            if (!event.target.checked && holdsExtraMarks(marks)) onChange(withoutExtraMarks(marks));
          }}
        />
        <span>{t("betaFlowFieldAlignMarksExtra")}</span>
      </label>
      {extra ? EXTRA_LETTERS.map(row) : null}
    </div>
  );
}
