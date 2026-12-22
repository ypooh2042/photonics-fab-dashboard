"use client";

import { useLanguage } from "@/components/LanguageContext";
import { countPhrase } from "@/lib/i18n";
import type { RegionOutline } from "@/components/LayoutGridPreview";
import type { EbeamJobCommand, PatternFacts, PatternSlot } from "@/lib/beta/ebeam-jobs";
import {
  figureLayerKeys,
  layerKey,
  layerPickRows,
  pickedLayers,
  toggled,
  type LayerPickRow,
} from "@/lib/beta/exposure-layer-pick";
import { squareMillimetres } from "@/lib/beta/layout-extent";
import type { PatternRegion, PickedLayer } from "@/lib/beta/loading-pattern-list";
import { exposedBox } from "@/lib/beta/pattern-frame";
import ExposureLayerFigure from "../ExposureLayerFigure";
import RegionFields, {
  regionDraftOf,
  regionVerdict,
  type RegionDraft,
  type RegionVerdict,
} from "./RegionFields";

/**
 * WHICH LAYERS ONE PATTERN WRITES AND THE REGION IT LOADS, for the two popups
 * that set them: the card's `+` picker, once a radio is on, and the row's own
 * pen. `불러올 패턴 영역을 지정할 수 있도록 해줘`, and the region is edited later
 * from the pattern's row in 패턴 목록, so the ticks, the corners and the rules
 * between them are here once and both popups draw them.
 *
 * THE DRAFT AND WHAT 확인 SENDS ARE HERE BESIDE THE FIELDS, which is
 * `MarkerFields`' arrangement: the popup holds the draft, asks `sentSettings`
 * whether 확인 is offered, and hands the same form down to be drawn.
 *
 * THESE LAYERS ARE THE REHEARSAL'S AND NOT THE PLAN'S. A flow step's own
 * `exposures[].layers` is what the booking boundary prices and what a 공정 관리자
 * is quoted; this is what the person at the machine means to write on the day,
 * which is what the machine's Job screen asks for per pattern. Nothing here reads
 * the step's figure and nothing here writes it, so a rehearsal cannot quietly
 * re-price a booking. `ExposureLayerPickDialog` is the one on the flow editor,
 * and it is the one that moves the priced figure.
 *
 * NOTHING TICKED IS NOT NOTHING EXPOSED, and the line under the list says so.
 * `PickSettings.layers` in lib/beta/loading-pattern-list.ts holds why absence
 * rather than an empty list is what gets stored: a list naming every layer goes
 * stale the moment the layout is re-uploaded with one more.
 *
 * THE CORNERS OPEN HOLDING THE TICKED LAYERS' OWN BOX and follow the ticks until
 * the reader types; a typed region stays while it still holds the ticked layers
 * and goes back to their box when a tick takes it past an edge. `반드시 내가 지정한
 * 레이어의 패턴들을 포함할 수 있는 영역이어야 하고.`
 *
 * THE FIGURE OUTLINES WHATEVER BOX THE CORNERS MAKE, as they are typed: `그 내가
 * 입력한 왼쪽아래/오른쪽위 꼭짓점 영역을 오른쪽 레이아웃에 점선으로 테두리 표현을
 * 해주면 좋겠는데.` A box that cuts a ticked layer is outlined too, in the
 * refusal's ink, because seeing the cut is how the reader fixes it.
 */

/** A reader's unsent choice for one pattern. */
export interface PickDraft {
  /** Layer keys, as `layerKey` spells them. */
  readonly ticked: ReadonlySet<string>;
  /** The corners as typed, or null while they follow the ticked layers' own box. */
  readonly typedRegion: RegionDraft | null;
}

/** What the list stores for a pattern it holds. */
type HeldPick = Pick<PatternSlot, "exposedLayers" | "region">;

/**
 * What the fields open on: the list's own pick for a pattern it holds, which is
 * what makes 확인 an edit, and nothing ticked for one it does not.
 */
export function pickDraftOf(held: HeldPick | undefined): PickDraft {
  return {
    ticked: new Set((held?.exposedLayers ?? []).map((layer) => layerKey(layer))),
    typedRegion: held?.region ? regionDraftOf(held.region) : null,
  };
}

/** One pattern's draft read against its layout. */
export interface PickForm {
  readonly pattern: PatternFacts;
  readonly draft: PickDraft;
  readonly rows: readonly LayerPickRow[];
  /** The ticked rows in the list's order, never a locked one. */
  readonly sending: readonly PickedLayer[];
  /** The box the ticked layers need, the corners against it and their verdict; null for a pattern with no measured layer to hold. */
  readonly region: {
    readonly needed: PatternRegion;
    readonly corners: RegionDraft;
    readonly verdict: RegionVerdict;
  } | null;
}

/**
 * The tick list goes through `layerPickRows` like the chip page's dose dialog and
 * the two layout dialogs, so the field-block row is shown locked here too and a
 * layer the held pick names but the layout no longer draws is shown, ticked,
 * where the reader can untick it. Nothing is claimed elsewhere: a pattern's
 * layers are one list, not several doses.
 */
export function pickFormOf(
  pattern: PatternFacts,
  held: HeldPick | undefined,
  draft: PickDraft,
): PickForm {
  const rows = layerPickRows(
    pattern.layoutLayers.map((entry) => ({
      layer: entry.layer,
      datatype: entry.datatype,
      areaUm2: entry.area_um2,
    })),
    held?.exposedLayers ?? [],
  );
  const sending = pickedLayers(rows, draft.ticked);
  const needed = exposedBox(pattern.layoutLayers, sending);
  if (needed === null) return { pattern, draft, rows, sending, region: null };
  const corners = draft.typedRegion ?? regionDraftOf(needed);
  return {
    pattern,
    draft,
    rows,
    sending,
    region: { needed, corners, verdict: regionVerdict(corners, needed) },
  };
}

/** The box the corners make, as the figure outlines it; null while they make none. */
function outlineOf(region: PickForm["region"]): RegionOutline | null {
  if (region === null) return null;
  const { verdict } = region;
  if (verdict.kind === "holds") return { region: verdict.region ?? region.needed, cuts: false };
  if (verdict.kind === "short") return { region: verdict.region, cuts: true };
  return null;
}

/** The draft with one row's tick turned around, keeping typed corners only while they still hold the ticked layers. */
export function withTick(form: PickForm, key: string): PickDraft {
  const ticked = toggled(form.draft.ticked, key);
  const typed = form.draft.typedRegion;
  if (typed === null) return { ticked, typedRegion: null };
  const needed = exposedBox(form.pattern.layoutLayers, pickedLayers(form.rows, ticked));
  const cut = needed !== null && regionVerdict(typed, needed).kind === "short";
  return { ticked, typedRegion: cut ? null : typed };
}

/**
 * The layers and the region 확인 sends, or null while a box holds something
 * either command would refuse. Sent unchanged, a held line's draft is the pick
 * the list already stores.
 */
export function sentSettings(
  form: PickForm,
): Pick<Extract<EbeamJobCommand, { type: "set_pattern" }>, "layers" | "region"> | null {
  const verdict = form.region?.verdict ?? null;
  if (verdict !== null && verdict.kind !== "holds") return null;
  return { layers: [...form.sending], region: verdict?.region ?? null };
}

/**
 * Two columns of `.layer-pick-body`: the ticks with the corners under them, and
 * the figure. A null form is the picker before a radio is on.
 */
export default function PatternPickFields({
  form,
  open,
  busy,
  onDraft,
}: {
  readonly form: PickForm | null;
  readonly open: boolean;
  readonly busy: boolean;
  readonly onDraft: (draft: PickDraft) => void;
}) {
  const { t, lang } = useLanguage();
  const drawn = form !== null && form.pattern.layoutLayers.length > 0 ? form : null;
  const region = drawn?.region ?? null;

  return (
    <>
      <div className="layer-pick-choices">
        <p className="caption-strong">{t("betaLoadingExposeLayers")}</p>
        {/* THE SENTENCE IS WHAT TO DO AND NOT WHAT IS WRONG. With no pattern
            picked this column was the heading and then blank space to the foot
            of the popup, which reads as a list that failed to load, and nothing
            said why 확인 did nothing. Nothing has gone wrong yet, so it is
            `.step-sum` in the column it explains rather than a notice. */}
        {form === null ? (
          <p className="step-sum">{t("betaLoadingPickPatternFirst")}</p>
        ) : drawn === null ? (
          <p className="step-sum">{t("betaLoadingNoLayout")}</p>
        ) : (
          <>
            <ul className="layer-pick-list">
              {drawn.rows.map((row) => (
                <li
                  className="layer-pick-row"
                  data-locked={row.locked ? "true" : undefined}
                  key={row.key}
                >
                  <label>
                    {/* The user agent's own checkbox, unlike the radios on this
                        surface, which are drawn. D107 found the native radio
                        inverted across the two themes; a checkbox's two states
                        differ by a mark being there at all, which no colour
                        scheme turns around. */}
                    <input
                      type="checkbox"
                      name={`exposeLayer${row.key}`}
                      checked={drawn.draft.ticked.has(row.key)}
                      disabled={busy || row.locked}
                      onChange={() => onDraft(withTick(drawn, row.key))}
                    />
                    <span className="body-strong">{row.key}</span>
                    <span className="step-sum">
                      {row.areaUm2 === null
                        ? t("betaFlowLayoutDeleted")
                        : squareMillimetres(row.areaUm2)}
                    </span>
                    {row.locked ? (
                      <span className="step-sum">{t("betaFlowExposureLayerFieldBlock")}</span>
                    ) : null}
                  </label>
                </li>
              ))}
            </ul>
            {/* Said whenever nothing is ticked, including the moment the reader
                unticks the last box, because that gesture is how a pattern gets
                back to every layer and it has to read as a choice rather than as
                an emptied form. */}
            <p className="step-sum">
              {drawn.sending.length === 0
                ? t("betaLoadingExposeAll")
                : countPhrase(drawn.sending.length, "betaLoadingLayersCount", lang)}
            </p>
            {region === null ? null : (
              <RegionFields
                draft={region.corners}
                needed={region.needed}
                onType={(change) =>
                  onDraft({ ...drawn.draft, typedRegion: { ...region.corners, ...change } })
                }
              />
            )}
          </>
        )}
      </div>
      {/* `이거 기존 방식처럼 레이어 선택할 때마다 패턴 그림으로 나타나게 해줘`, and
          the 기존 방식 is `app/(beta)/ExposureLayerFigure.tsx`, whose docblock
          warns that `a second copy of either is a copy that drifts`.

          THE COLUMN IS RENDERED EVEN EMPTY, because the dialog takes its wider
          measure from this layout and a popup that changed width on the first
          radio press would move the list out from under the pointer. */}
      <div className="layer-pick-choices pattern-pick-figure">
        {drawn === null ? null : (
          <ExposureLayerFigure
            open={open}
            measured={drawn.pattern.layoutLayers}
            patternFileId={drawn.pattern.patternSvgFileId}
            shown={figureLayerKeys(drawn.pattern.layoutLayers, drawn.sending)}
            outline={outlineOf(region)}
          />
        )}
      </div>
    </>
  );
}
