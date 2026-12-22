"use client";

import { useId } from "react";

import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { blankDraft, noticeProblem, viewOf, type Draft } from "@/lib/beta/notice-draft";
import {
  MAX_NOTICE_BODY,
  MAX_NOTICE_LINES,
  NOTICE_ATTACHMENT_RULES,
  type NoticeAttachment,
  type NoticeListRule,
} from "@/lib/beta/notice-lists";
import { NESTED_RECORD, RECORD, RECORD_CONTROLS, RECORD_NAME } from "@/lib/beta/record-shape";
import AddButton from "../../AddButton";
import { ChevronLeftIcon, TrashIcon } from "../../glyphs";

/**
 * 사이트에 맞는 형식의 작성폼을 생각해 보면 좋을듯? 너무 많은 자유도를 줄 필요는
 * 없어.
 *
 * 저장 버튼이 아래에 작게 있는게 보기 좋지 않네. 위쪽에 "저장" 텍스트 버튼이
 * 명확히 있는 편이 좋을 것 같아.
 */
export default function NoticeSection({
  rule,
  lines,
  busy,
  onChange,
}: {
  readonly rule: NoticeListRule;
  readonly lines: readonly Draft[];
  readonly busy: boolean;
  readonly onChange: (lines: readonly Draft[]) => void;
}) {
  const { t } = useLanguage();
  const { key: listKey, attachments } = rule;
  const boxId = useId();
  /**
   * One line's box, through the one call although none of the three says
   * anything under itself.
   *
   * SUFFIXED BY THE LINE AND BY THE BOX, because this card draws the same three
   * boxes once per line and one `useId()` would give every line's 한국어 box the
   * same ids. `CustomQuantitiesField` suffixes by index for the same reason.
   *
   * Through `fieldMarkup` rather than a hand-written `field` class, which is
   * what D310 closed: a label spelling the class itself is a label the sweep
   * cannot see, so a sentence added here later would fold into the box's own
   * name with no gate looking.
   *
   * `prose` FOR ALL THREE, AND THIS CARD IS WHERE D331 COST THE MOST. The width
   * was `null`, which said nothing, and this card is the one place on the
   * surface that draws boxes in a `tool`-width frame rather than a 420px form,
   * so nothing capped them: measured with `drive fields` at 1440 before, every
   * box on the editor was **1374px**, where the widest stored line is 1018px in
   * English and 635px in Korean and the select's widest option is 330px and
   * 140px, which `optionSizedSelects` reported as 997px and 1187px of fit.
   * Forty-five boxes of that, at 480px each now.
   *
   * The two textareas are words a person wrote, which is `prose` exactly. The
   * select is `prose` rather than `code` and the figure is why: `code` is for a
   * token recognised rather than read and holds 129px, while these options are
   * sentences, measured at 330px for `The field block pitch (read from the slot
   * rules)` against 140px for its Korean half, so `code` would cut the English
   * list by 201px. One width and not a table of three, because three identical
   * values keyed by their own names is a place for them to drift; the fourth box
   * of another width is what earns the parameter.
   *
   * AT 400 THIS CHANGES NOTHING, AND ONE THING THERE IS WRONG EITHER WAY. The
   * viewport is narrower than the token, so every box measures 334px before and
   * after, and the English option list is cut by 43px at that width in both
   * builds. It is the frame and not this token, so it is a row of its own rather
   * than something `prose` can answer.
   */
  function boxFor(index: number, key: string, caption: string) {
    return fieldMarkup({
      base: `${boxId}-${key}-${index}`,
      caption,
      width: "prose",
      drawn: {},
    });
  }

  const sectionName = t(rule.headingKey);
  /**
   * Live as the boxes are typed in, and beside the boxes, which is a different
   * job from the report the 저장 at the top leaves. It is the same question the
   * save asks and the store answers, so this cannot promise a save the route
   * then refuses.
   */
  const problem = noticeProblem(listKey, lines.map(viewOf));

  function edit(index: number, change: Partial<Draft>) {
    onChange(lines.map((line, at) => (at === index ? { ...line, ...change } : line)));
  }

  function add() {
    onChange([...lines, blankDraft()]);
  }

  function remove(index: number) {
    onChange(lines.filter((_, at) => at !== index));
  }

  function move(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= lines.length) return;
    const next = [...lines];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
  }

  function moveButton(index: number, by: -1 | 1) {
    const up = by === -1;
    const action = up ? "betaNoticeMoveUp" : "betaNoticeMoveDown";
    return (
      <button
        // Both spellings written out rather than built from `by`.
        // design-system-classes.test.ts matches literal class names, and a
        // name half of which is an interpolation is a name it cannot check.
        className={up ? "icon-btn notice-move-up" : "icon-btn notice-move-down"}
        type="button"
        disabled={busy || (up ? index === 0 : index === lines.length - 1)}
        aria-label={`${sectionName} ${index + 1} · ${t(action)}`}
        onClick={() => move(index, by)}
      >
        <ChevronLeftIcon />
      </button>
    );
  }

  function lineFields(line: Draft, index: number) {
    return (
      <div className={`${NESTED_RECORD} notice-line`} key={line.id}>
        <p className="caption-strong">{index + 1}</p>

        <label className={boxFor(index, "bodyKo", t("betaNoticeFieldKo")).className}>
          <span>{t("betaNoticeFieldKo")}</span>
          <textarea
            name={`${listKey}-bodyKo-${index}`}
            rows={4}
            maxLength={MAX_NOTICE_BODY}
            value={line.bodyKo}
            disabled={busy}
            onChange={(event) => edit(index, { bodyKo: event.target.value })}
            {...boxFor(index, "bodyKo", t("betaNoticeFieldKo")).control}
          />
        </label>

        <label className={boxFor(index, "bodyEn", t("betaNoticeFieldEn")).className}>
          <span>{t("betaNoticeFieldEn")}</span>
          <textarea
            name={`${listKey}-bodyEn-${index}`}
            rows={4}
            maxLength={MAX_NOTICE_BODY}
            value={line.bodyEn}
            disabled={busy}
            onChange={(event) => edit(index, { bodyEn: event.target.value })}
            {...boxFor(index, "bodyEn", t("betaNoticeFieldEn")).control}
          />
        </label>

        {attachments.length === 0 ? null : (
          <label className={boxFor(index, "attachment", t("betaNoticeFieldAttachment")).className}>
            <span>{t("betaNoticeFieldAttachment")}</span>
            <select
              name={`${listKey}-attachment-${index}`}
              value={line.attachment ?? ""}
              disabled={busy}
              onChange={(event) =>
                edit(index, {
                  attachment: event.target.value === "" ? null : (event.target.value as NoticeAttachment),
                })
              }
              {...boxFor(index, "attachment", t("betaNoticeFieldAttachment")).control}
            >
              <option value="">{t("betaNoticeAttachmentNone")}</option>
              {attachments.map((attachment) => (
                <option key={attachment} value={attachment}>
                  {t(NOTICE_ATTACHMENT_RULES[attachment].labelKey)}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className={RECORD_CONTROLS}>
          {moveButton(index, -1)}
          {moveButton(index, 1)}
          <button
            className={actionClass({ form: "glyph", tone: "danger" })}
            type="button"
            disabled={busy}
            aria-label={`${sectionName} ${index + 1} · ${t("betaNoticeLineRemove")}`}
            onClick={() => remove(index)}
          >
            <TrashIcon />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={RECORD}>
      {/* D172. A bare `.tagline` until now, which is the name of this record
          written in the voice every call site used to guess at. Wave 7 made
          `.record-name` that voice; this and the slot card were two of the
          three sites still spelling 600/21 by hand. */}
      <h2 className={RECORD_NAME}>{sectionName}</h2>
      <p className="meta">{t("betaNoticeMarkerHint")}</p>

      {lines.length === 0 ? <p className="meta">{t("betaNoticeEmpty")}</p> : null}
      <div className="notice-lines">{lines.map(lineFields)}</div>

      <div className={RECORD_CONTROLS}>
        {lines.length >= MAX_NOTICE_LINES ? (
          <p className="meta">{t("betaNoticeFull")}</p>
        ) : (
          <AddButton subject={sectionName} action="betaNoticeLineAdd" disabled={busy} onPress={add} />
        )}
      </div>

      {problem === null ? null : <p className="notice notice-error">{t(problem)}</p>}
    </div>
  );
}
