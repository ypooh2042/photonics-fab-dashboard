import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { COMMISSION_STEP, FLOW_FILE_FORMAT, FLOW_FILE_VERSION } from "./flow-file-format";
import { TYPED_KEY } from "./flow-file-decode";
import { entriesNamed, type FlowFileLists } from "./flow-file-names";
import type { CatalogKey } from "./step-registry";

/**
 * The example a designer starts from, which goes in as it is on any day.
 *
 * EVERY NAME IN IT IS MADE UP, and that is what makes it last: a recipe or a
 * machine is refused off its list, so it names neither, and every material is
 * written as typed. An example built of what the lab stocks would stop working
 * on a designer's disk the day an entry was withdrawn. The names that are really
 * on offer are in the guide beside it.
 *
 * A NAME SOMEBODY HAS SINCE PUT ON A LIST TAKES A NUMBER. The lab may well call
 * an entry 예시 레지스트. The file would go in all the same, with a line about the
 * list having that name, which is no use to somebody trying the example.
 */
export function exampleFlowFile(lang: Lang, lists: FlowFileLists): string {
  const t = (key: DictKey) => translate(key, lang);
  const unlisted = (catalog: CatalogKey, key: DictKey) => {
    const taken = (name: string) => entriesNamed(lists.offered[catalog], name).length > 0;
    let name = t(key);
    for (let next = 2; taken(name); next += 1) name = `${t(key)} ${next}`;
    return { [TYPED_KEY]: name };
  };
  const resist = unlisted("resist", "betaFlowFileExampleResist");
  const file = {
    format: FLOW_FILE_FORMAT,
    version: FLOW_FILE_VERSION,
    name: t("betaFlowFileExampleFlow"),
    ebeam: "commissioned",
    substrate: unlisted("substrate", "betaFlowFileExampleSubstrate"),
    tags: [t("betaFlowFileExampleTag")],
    steps: [
      { type: "chip_prep" },
      {
        type: "cleaning",
        note: t("betaFlowFileExampleNote"),
        params: {
          stages: [
            { cleaning_chemistry: unlisted("cleaning_chemistry", "betaFlowFileExampleSolvent"), temperatureC: 60, durationMin: 10, ultrasonic: true },
            { cleaning_chemistry: unlisted("cleaning_chemistry", "betaFlowFileExampleRinse"), durationMin: 5 },
          ],
        },
      },
      {
        type: COMMISSION_STEP,
        steps: [
          {
            type: "resist_coating",
            params: {
              stages: [
                { resist, rpm: 4000, durationS: 60, softBakeC: 150, softBakeS: 120, thicknessNm: 300 },
              ],
              dehydrationBake: "yes",
              dehydrationBakeC: 180,
              dehydrationBakeS: 300,
            },
          },
          {
            type: "ebeam_litho",
            materials: { resist, developer: unlisted("developer", "betaFlowFileExampleDeveloper") },
            params: {
              exposures: [
                { doseUcCm2: 200, layers: ["1/0"] },
                { doseUcCm2: 240, layers: ["2/0", "3/0"] },
              ],
              developS: 60,
            },
          },
          {
            type: "etch",
            materials: { resist, etch_chemistry: unlisted("etch_chemistry", "betaFlowFileExampleChemistry") },
            params: { maskType: "resist", resistThicknessNm: 300, durationS: 90, targetFilm: t("betaFlowFileExampleFilm") },
          },
        ],
      },
      {
        type: "custom",
        params: {
          name: t("betaFlowFileExampleCustom"),
          quantities: [{ name: t("betaFlowFileExampleQuantity"), value: 50 }],
        },
      },
      { type: "dicing" },
    ],
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}
