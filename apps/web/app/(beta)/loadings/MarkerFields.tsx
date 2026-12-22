"use client";

import { useLanguage } from "@/components/LanguageContext";
import {
  markerSpanUm,
  type AlignmentMarkers,
  type MarkerLetter,
  type MarkerPos,
} from "@/lib/beta/alignment-markers";
import { NumberBox } from "./DialogBox";

/**
 * ONE JOB'S ALIGNMENT MARKERS, AS BOXES, and one placement's chip marks, which
 * are the same six figures. Mounted by every popup that sets them.
 *
 * THREE POPUPS ASK FOR MARKERS AND THERE IS ONE SET OF BOXES, which is this
 * file's whole reason to exist. `마커 설정을 Job 생성할 때 입력 팝업창에서도 값을
 * 설정할 수 있게 해줘` -- so the Job's own popup asks for markers as well as the
 * marker dialog behind the row's crosshair, and the placement popup asks for its
 * chip marks: `Job 설정 시 마크랑 동일한 기능`. Written per popup, the next marker
 * to be added lands in one of them and the screens then disagree about what a
 * marker is; written once, there is no version of that bug to have.
 *
 * THE DRAFT AND THE PARSE ARE HERE TOO, not only the elements. A caller holding
 * the draft but writing its own `markersOf` would be the same duplication one
 * level down, and the parse is where the real decisions are: an unticked R stores
 * nothing, a ticked R with an unreadable box blocks 확인 rather than storing a
 * default, and the arm and the width must both be positive. `markersOf` answering
 * null IS the validity, so no caller can offer 확인 on a set nothing can send.
 *
 * WHAT IS NOT HERE IS 확인, THE HEADING AND THE WRITE. The marker dialog sends
 * `set_job_markers` for a Job that exists, the Job dialog folds the same figures
 * into `add_job` and the placement popup folds its chip marks into
 * `edit_placement`, which is one press each and three different commands. A
 * component owning the write would have to know which, and that is the caller's
 * own question.
 */

/** One position as two boxes hold it, which is text until 확인. */
export interface PosDraft {
  readonly x: string;
  readonly y: string;
}

export interface MarkerDraft {
  readonly armUm: string;
  readonly widthUm: string;
  readonly p: PosDraft;
  readonly q: PosDraft;
  readonly r: PosDraft;
  readonly s: PosDraft;
  readonly rOn: boolean;
  readonly sOn: boolean;
}

function posDraft(at: MarkerPos): PosDraft {
  return { x: String(at.xUm), y: String(at.yUm) };
}

const EMPTY_POS: PosDraft = { x: "", y: "" };

/**
 * The boxes a dialog opens holding for a set that exists: the Job's own
 * markers, or a placement's chip marks. An unused R or S opens empty, because
 * marks are made and placed differently by different people and no template's
 * position is the one somebody meant.
 */
export function draftOf(markers: AlignmentMarkers): MarkerDraft {
  return {
    armUm: String(markers.armUm),
    widthUm: String(markers.widthUm),
    p: posDraft(markers.p),
    q: posDraft(markers.q),
    r: markers.r === null ? EMPTY_POS : posDraft(markers.r),
    s: markers.s === null ? EMPTY_POS : posDraft(markers.s),
    rOn: markers.r !== null,
    sOn: markers.s !== null,
  };
}

/**
 * Every box empty, which is what a new Job's popup and the placement popup's 칩
 * 마크 open holding. Marks are made and placed differently by different people,
 * so nothing here is filled in until somebody types it.
 */
export function blankDraft(): MarkerDraft {
  return {
    armUm: "",
    widthUm: "",
    p: EMPTY_POS,
    q: EMPTY_POS,
    r: EMPTY_POS,
    s: EMPTY_POS,
    rOn: false,
    sOn: false,
  };
}

/** Nothing typed and neither R nor S ticked, which the placement popup sends as "no chip marks". */
export function isBlank(draft: MarkerDraft): boolean {
  const boxes = [draft.armUm, draft.widthUm, draft.p.x, draft.p.y, draft.q.x, draft.q.y];
  return !draft.rOn && !draft.sOn && boxes.every((raw) => raw.trim() === "");
}

function finite(raw: string): number | null {
  const value = Number(raw.trim());
  return raw.trim() !== "" && Number.isFinite(value) ? value : null;
}

function positive(raw: string): number | null {
  const value = finite(raw);
  return value !== null && value > 0 ? value : null;
}

function posOf(draft: PosDraft): MarkerPos | null {
  const xUm = finite(draft.x);
  const yUm = finite(draft.y);
  return xUm === null || yUm === null ? null : { xUm, yUm };
}

/**
 * The draft as the command wants it, or null while a box holds something the
 * command would refuse.
 *
 * ONE FUNCTION FOR THE VALIDITY AND THE VALUE, because they are the same
 * question: a draft either parses into a whole marker set or it does not, and
 * asking twice is two chances for 확인 to be offered on a set nothing can send.
 */
export function markersOf(draft: MarkerDraft): AlignmentMarkers | null {
  const armUm = positive(draft.armUm);
  const widthUm = positive(draft.widthUm);
  const p = posOf(draft.p);
  const q = posOf(draft.q);
  const r = draft.rOn ? posOf(draft.r) : null;
  const s = draft.sOn ? posOf(draft.s) : null;
  if (armUm === null || widthUm === null || p === null || q === null) return null;
  if (draft.rOn && r === null) return null;
  if (draft.sOn && s === null) return null;
  return { armUm, widthUm, p, q, r, s };
}

/**
 * One marker's two boxes.
 *
 * ITS CAPTIONS ARE THE LETTER AND THE AXIS, which are the machine's own words
 * and the same in both languages. They also have to differ per marker, because
 * `DialogBox` names a control by its caption and four markers on one popup would
 * otherwise put four boxes called `x(µm)` on it.
 */
function PosBoxes({
  letter,
  draft,
  onType,
}: {
  readonly letter: MarkerLetter;
  readonly draft: PosDraft;
  readonly onType: (change: Partial<PosDraft>) => void;
}) {
  return (
    <>
      <NumberBox
        caption={`${letter} x(µm)`}
        width="digits"
        value={draft.x}
        onType={(raw) => onType({ x: raw })}
      />
      <NumberBox
        caption={`${letter} y(µm)`}
        width="digits"
        value={draft.y}
        onType={(raw) => onType({ y: raw })}
      />
    </>
  );
}

export default function MarkerFields({
  draft,
  busy,
  onType,
}: {
  readonly draft: MarkerDraft;
  readonly busy: boolean;
  readonly onType: (change: Partial<MarkerDraft>) => void;
}) {
  const { t } = useLanguage();
  // Nothing typed is no refusal on either popup. For chip marks it is the
  // answer "none"; for a Job's markers the boxes open empty and 확인 waiting is
  // the whole of what the reader needs to know before they type.
  const refused = markersOf(draft) === null && !isBlank(draft);
  const span = positive(draft.armUm);

  return (
    <>
      <div className="loading-dialog-fields">
        <NumberBox
          caption={t("betaLoadingMarkerArm")}
          width="digits"
          value={draft.armUm}
          onType={(raw) => onType({ armUm: raw })}
        />
        <NumberBox
          caption={t("betaLoadingMarkerWidth")}
          width="digits"
          value={draft.widthUm}
          onType={(raw) => onType({ widthUm: raw })}
        />
      </div>
      {/* The reader's own check that the figure they typed is the marker they
          meant, which is how the owner stated it: `마커 길이를 1500um, 폭 5um로
          두면 크기가 3000um x 3000um 영역인 십자 마크가 생성되는 식임.` */}
      {span === null ? null : (
        <p className="step-sum">
          {t("betaLoadingMarkerSpan").replace(/\{span\}/g, String(markerSpanUm({ armUm: span })))}
        </p>
      )}

      <div className="loading-dialog-fields">
        <PosBoxes letter="P" draft={draft.p} onType={(change) => onType({ p: { ...draft.p, ...change } })} />
        <PosBoxes letter="Q" draft={draft.q} onType={(change) => onType({ q: { ...draft.q, ...change } })} />
      </div>

      {/* `추가로 R, S 마커까지 설정 가능함. 체크박스 누르면 활성화되는 형식.` The
          box is the user agent's own, like the layer picker's and for its
          measured reason: D107 found the drawn radio inverted across the two
          themes, and what a checkbox puts in the box is a mark rather than a
          fill, so its two states differ by the mark being there at all.

          R AND S KEEP WHAT WAS TYPED WHILE THE DIALOG IS OPEN. Their boxes exist
          only while the box is ticked and the draft holds the position either
          way, so ticking R off to see the drawing without it and back on again
          returns the coordinate the reader chose. What is STORED for an unticked
          marker is nothing at all, which is `MarkerPos | null`. */}
      {(["R", "S"] as const).map((letter) => {
        const on = letter === "R" ? draft.rOn : draft.sOn;
        const pos = letter === "R" ? draft.r : draft.s;
        return (
          <div className="loading-marker-optional" key={letter}>
            <label className="loading-pick">
              <input
                type="checkbox"
                name={`marker${letter}`}
                checked={on}
                disabled={busy}
                onChange={() => onType(letter === "R" ? { rOn: !on } : { sOn: !on })}
              />
              <span className="body-strong">
                {t("betaLoadingMarkerEnable").replace("{letter}", letter)}
              </span>
            </label>
            {on ? (
              <div className="loading-dialog-fields">
                <PosBoxes
                  letter={letter}
                  draft={pos}
                  onType={(change) =>
                    onType(letter === "R" ? { r: { ...pos, ...change } } : { s: { ...pos, ...change } })
                  }
                />
              </div>
            ) : null}
          </div>
        );
      })}

      {refused ? (
        <p className="notice notice-error">
          {positive(draft.armUm) === null || positive(draft.widthUm) === null
            ? t("betaLoadingMarkerPositive")
            : t("betaLoadingMarkerNumber")}
        </p>
      ) : null}
      {/* MARKERS ARE DRAWN AND NEVER SHOT, SAID ON EVERY SCREEN THAT SETS THEM.
          `아 근데 마커는 노광하는 패턴이 아니고 그냥 윈도우에 표시만 되면
          되는거니까 조심해!` It rides with the boxes rather than sitting in one
          popup, because the sentence is about the figures and a reader meeting
          them in the Job's own popup needs it just as much. */}
      <p className="step-sum">{t("betaLoadingMarkerNotExposed")}</p>
    </>
  );
}
