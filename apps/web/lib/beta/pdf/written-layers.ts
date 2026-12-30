import { factRun } from "../fact-run";
import { layerKey, type LayerId } from "../exposure-layer-pick";
import type { LayoutLayer } from "../layout-analysis";
import { exposedGroups, sameGdsLayer } from "../slot-fit";
import { requirementSet, type RequirementSetName } from "../slot-requirements";
import type { Voice } from "./voice";

/**
 * Which layers one exposure really writes, out of the file as it is measured now.
 *
 * `exposedGroups` DECIDES, WHICH IS THE BOOKING'S OWN RULE and takes the booking's
 * two inputs: the slot's 규약 and the file's measured layers. The list a person
 * picked from is neither. A layer picked before the file was replaced is still on
 * the row, and a slot without rules writes the marker layer a slot with them
 * leaves out, so `every layer` is a different answer in each.
 *
 * WHAT IS NAMED AND NOT WRITTEN IS HANDED BACK TOO, in two kinds, because the two
 * send a person to different places: a layer the file does not hold is somebody's
 * mistake, and one the 규약 never writes is a rule.
 */

export interface LayerReading {
  /** False where the file was never measured, or there is none. The lists below are then empty and say nothing. */
  readonly measured: boolean;
  readonly written: readonly LayoutLayer[];
  readonly notInFile: readonly LayerId[];
  readonly neverWritten: readonly LayerId[];
}

/** The rules a Batch built for no slot is read by, which are the ones the 모의 JobMaker works in. */
export const RULES_WITHOUT_A_SLOT: RequirementSetName = "kanc_ebeam_v1";

/** An empty list is a pick nobody made, which is every layer, as null is. */
const namedLayers = (named: readonly LayerId[] | null) => (named === null || named.length === 0 ? null : named);

export function readLayers(
  layoutLayers: readonly LayoutLayer[],
  rules: RequirementSetName | null,
  picked: readonly LayerId[] | null,
): LayerReading {
  if (layoutLayers.length === 0) return { measured: false, written: [], notInFile: [], neverWritten: [] };
  const named = namedLayers(picked);
  const set = rules === null ? null : requirementSet(rules);
  const [{ layers: written }] = exposedGroups(layoutLayers, set, [{ doseUcCm2: 0, layers: named }]);
  const unwritten = (named ?? []).filter((one) => !written.some((layer) => sameGdsLayer(layer, one)));
  const drawn = (one: LayerId) => layoutLayers.some((layer) => layer.area_um2 > 0 && sameGdsLayer(layer, one));
  return {
    measured: true,
    written,
    notInFile: unwritten.filter((one) => !drawn(one)),
    neverWritten: unwritten.filter(drawn),
  };
}

const inOrder = (layers: readonly LayerId[]) =>
  [...layers].sort((a, b) => a.layer - b.layer || a.datatype - b.datatype);

/** `전체 레이어 (1/0, 2/0)`, or the named ones with what is wrong beside each that will not be written. */
export function layersText(
  layoutLayers: readonly LayoutLayer[],
  rules: RequirementSetName | null,
  picked: readonly LayerId[] | null,
  { t }: Voice,
): string {
  const reading = readLayers(layoutLayers, rules, picked);
  const named = namedLayers(picked);
  if (named === null) {
    const written = inOrder(reading.written).map(layerKey).join(", ");
    const said = !reading.measured ? t("betaPdfUnknown") : written === "" ? t("betaPdfNoLayer") : written;
    return `${t("betaLoadingLayersAll")} (${said})`;
  }
  const among = (one: LayerId, layers: readonly LayerId[]) => layers.some((layer) => sameGdsLayer(layer, one));
  return factRun(
    inOrder(named).map((one) => {
      if (among(one, reading.notInFile)) return `${layerKey(one)} (${t("betaPdfLayerNotInFile")})`;
      return among(one, reading.neverWritten) ? `${layerKey(one)} (${t("betaPdfLayerNeverWritten")})` : layerKey(one);
    }),
  );
}
