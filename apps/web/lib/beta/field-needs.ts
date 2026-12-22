import { STEP_TYPES, type StepType } from "./step-registry";
import { fieldsOf, stageCardOf, stageFieldsOf, type FieldNeed, type RecordedField } from "./flow-fields";
import { translate, type DictKey } from "../i18n";

/**
 * The list of every box and the rung it sits on, written out so a person can
 * find one and ask for it to be moved.
 *
 * GENERATED AND NOT WRITTEN, WHICH IS THE WHOLE POINT. The owner asked for the
 * required-box standard to be listed somewhere findable, and a hand-written
 * list is false the moment somebody adds a field. `FIELDS` and `STAGE_CARDS` in
 * flow-fields.ts are the authority; this renders them. field-needs.test.ts
 * compares the render against `docs/field-needs.md`, so a field added without
 * regenerating fails the commit gate rather than leaving a stale page.
 *
 * NO LIVE FIGURES IN THE RENDER, DELIBERATELY. This repository is public and
 * AGENTS.md names live-data figures among the things to re-check before every
 * commit. How many of the lab's own steps fill a given box is live data, so the
 * committed document carries the rungs and the keys, which are code, and the
 * fill counts are printed to a terminal on demand by `scripts/field-needs.ts
 * --live` and never written to the file.
 *
 * TWO TABLES PER STEP TYPE BECAUSE THERE ARE TWO. A step's own form draws
 * `fieldsOf`, and a stage card draws `stageFieldsOf` per variant. Both count
 * toward the 미입력 badge, which reads `need !== "optional"` at step-debt.ts's
 * two sites, so a reader deciding whether a box should accuse needs to see both
 * and needs to know they are declared in different places.
 */

/** The deposition's two methods and the coat's protectant arm, which are every variant a stage card draws. */
const VARIANTS: readonly (string | null)[] = [null, "ebeam", "sputter", "protectant"];

/**
 * The name a tag gives one arm, for the arm nobody answered.
 *
 * No card reaches it today. `stageBoxes` below keeps only the arms that draw
 * boxes, and the three cards whose `stageFields` ignores `variant` draw the same
 * list on all four, so a box on the null arm is a box on every arm and loses its
 * tag. It is written rather than left to `String(null)` because `(null)` in the
 * owner's own document reads as a bug in the generator.
 */
function variantSaid(variant: string | null): string {
  return variant ?? "변형 없음";
}

const RUNG_ORDER: Readonly<Record<FieldNeed, number>> = { required: 0, expected: 1, optional: 2 };

const RUNG_SAID: Readonly<Record<FieldNeed, string>> = {
  required: "필수",
  expected: "기대",
  optional: "선택",
};

interface Box {
  readonly key: string;
  readonly label: DictKey;
  readonly need: FieldNeed;
  /** The variants this box appears under, or `null` when it appears under every arm the card draws. */
  readonly onlyOn: string | null;
}

function ko(label: DictKey): string {
  return translate(label, "ko");
}

function stepBoxes(stepType: StepType): readonly Box[] {
  return fieldsOf(stepType).map((field) => ({
    key: field.key,
    label: field.label,
    need: field.need,
    onlyOn: null,
  }));
}

/**
 * Every box a stage of this type can draw, with the arms it is conditional on.
 *
 * THE TAG USED TO NAME WHICHEVER ARM WAS WALKED FIRST, WHICH MADE IT FALSE FOR
 * ANY BOX ON MORE THAN ONE. The walk deduplicated by key and kept the first
 * variant it met, so after D295 put 증착 시간 and 목표 두께 on both deposition
 * arms the document printed them as `(ebeam)` and told a reader looking for a
 * sputter's own boxes that neither was there. Measured: `durationS` and
 * `thicknessNm` in `docs/field-needs.md`.
 *
 * A BOX ON EVERY ARM LOSES THE TAG RATHER THAN CARRYING ALL OF THEM. The tag
 * answers when a box appears, and in this document no tag already means always:
 * cleaning, resist coating and the polish draw one list per card and their rows
 * have never carried one. Printing `(ebeam, sputter)` would give a reader two
 * spellings of that one fact, and the second invites reading a third method into
 * the gap. A box on some arms and not others carries exactly those arms.
 *
 * AN ARM THAT DRAWS NOTHING IS NOT AN ARM. `METHODLESS_STAGE_FIELDS` is the
 * empty answer a deposition gives before anybody picks a method, so counting it
 * would leave every deposition box tagged with the two that do draw.
 */
function stageBoxes(stepType: StepType): readonly Box[] {
  if (stageCardOf(stepType) === null) return [];
  const arms = VARIANTS.map((variant) => ({ variant, fields: stageFieldsOf(stepType, variant) })).filter(
    (arm) => arm.fields.length > 0,
  );
  const found = new Map<string, { field: RecordedField; arms: (string | null)[] }>();
  for (const arm of arms) {
    for (const field of arm.fields) {
      const held = found.get(field.key);
      if (held === undefined) found.set(field.key, { field, arms: [arm.variant] });
      else held.arms.push(arm.variant);
    }
  }
  return [...found.values()].map(({ field, arms: on }) => ({
    key: field.key,
    label: field.label,
    need: field.need,
    onlyOn: on.length === arms.length ? null : on.map(variantSaid).join(", "),
  }));
}

function byRungThenKey(a: Box, b: Box): number {
  const rung = RUNG_ORDER[a.need] - RUNG_ORDER[b.need];
  return rung === 0 ? a.key.localeCompare(b.key) : rung;
}

function tableOf(boxes: readonly Box[]): readonly string[] {
  if (boxes.length === 0) return ["  칸이 없습니다."];
  return [
    "| 등급 | 칸 | 키 | 배지가 세나 |",
    "| --- | --- | --- | --- |",
    ...[...boxes].sort(byRungThenKey).map((box) => {
      const name = box.onlyOn === null ? ko(box.label) : `${ko(box.label)} (${box.onlyOn})`;
      return `| ${RUNG_SAID[box.need]} | ${name} | \`${box.key}\` | ${box.need === "optional" ? "아니오" : "예"} |`;
    }),
  ];
}

export interface FieldNeedTally {
  readonly required: number;
  readonly expected: number;
  readonly optional: number;
}

/** Every box on the surface, both tables, deduplicated per step type the way the document counts them. */
export function fieldNeedTally(): FieldNeedTally {
  const count = { required: 0, expected: 0, optional: 0 };
  for (const stepType of STEP_TYPES) {
    for (const box of [...stepBoxes(stepType), ...stageBoxes(stepType)]) count[box.need] += 1;
  }
  return count;
}

/**
 * The document, as a string, so the test can compare it without running a
 * script and the script can write it without duplicating the layout.
 */
export function renderFieldNeeds(): string {
  const tally = fieldNeedTally();
  const lines: string[] = [
    "# 칸 등급 목록 (필수 입력란 기준)",
    "",
    "> **이 문서는 생성됩니다. 손으로 고치지 마세요.**",
    "> 다시 뽑기: `npm run docs:field-needs`",
    "> 라이브 채움 횟수까지 보기 (터미널에만 찍힙니다): `npm run docs:field-needs -- --live`",
    "",
    "## 세 등급의 기준",
    "",
    "`FieldNeed`가 어휘이고 `flow-fields.ts`가 그 집입니다.",
    "",
    "| 등급 | 뜻 | 누가 정하나 |",
    "| --- | --- | --- |",
    "| **필수** (`required`) | 무언가가 그것 없이는 거절한다. `.optional()` 없는 스키마, 예약 규칙, 또는 소유자의 문장 | 사실입니다. 고를 것이 없습니다 |",
    "| **기대** (`expected`) | 아무것도 거절하지 않지만 **공정 엔지니어가 그것 없이 장비 앞에서 멈춘다** | **여기만 판단입니다** |",
    "| **선택** (`optional`) | 정당하게 비어 있고, 그 칸 주석이 빈 것의 뜻을 적는다 | 칸마다 이유가 코드에 적혀 있습니다 |",
    "",
    `지금 **필수 ${tally.required} · 기대 ${tally.expected} · 선택 ${tally.optional}** 입니다.`,
    "",
    "**⚠ 미입력 배지는 `need !== \"optional\"`을 셉니다** (`step-debt.ts`의 두 자리). 그래서",
    "필수와 기대가 배지를 올리고 선택은 안 올립니다.",
    "",
    "## 고치는 법",
    "",
    "칸 하나의 등급을 바꾸고 싶으면 그 칸의 키로 선언을 찾습니다.",
    "",
    "```",
    'grep -n \'key: "<키>"\' apps/web/lib/beta/flow-fields.ts',
    "```",
    "",
    "**선택으로 내릴 때는 빈 것의 뜻을 한 줄 같이 적습니다.** 그게 `optional`의 기준이고,",
    "이유 없이 내린 칸은 다음 독자에게 아무 말도 하지 않습니다.",
    "",
    "## 두 표가 있는 이유",
    "",
    "스텝 자기 폼은 `fieldsOf`를 그리고 단계 카드는 `stageFieldsOf`를 그립니다. **선언하는",
    "자리가 다릅니다.** 배지는 둘 다 셉니다.",
    "",
    "**단계 카드 표에서 칸 이름 뒤의 괄호는 그 칸이 나오는 변형입니다.** 괄호가 없으면 그",
    "카드가 그리는 변형 전부에 나옵니다. 목표 두께가 그렇습니다.",
    "",
  ];

  for (const stepType of STEP_TYPES) {
    lines.push(`---`, "", `## ${stepType}`, "");
    lines.push("### 스텝 폼", "");
    lines.push(...tableOf(stepBoxes(stepType)));
    lines.push("");
    const stages = stageBoxes(stepType);
    if (stages.length > 0) {
      lines.push("### 단계 카드", "");
      lines.push(...tableOf(stages));
      lines.push("");
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}
