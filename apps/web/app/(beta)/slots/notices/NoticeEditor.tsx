"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta } from "@/lib/beta/client";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import {
  changedLists,
  draftsOf,
  noticeProblem,
  viewOf,
  type Draft,
  type NoticeLineView,
} from "@/lib/beta/notice-draft";
import { NOTICE_LISTS, NOTICE_LIST_KEYS, NOTICE_LIST_RULES, type NoticeListKey } from "@/lib/beta/notice-lists";
import type { DictKey } from "@/lib/i18n";
import NoticeSection from "./NoticeSection";

/**
 * 유의사항 관리 작성 폼에서는 저장 버튼이 아래에 작게 있는게 보기 좋지 않네.
 * 위쪽에 "저장" 텍스트 버튼이 명확히 있는 편이 좋을 것 같아.
 */
type SectionOutcome = { readonly kind: "saved" } | { readonly kind: "refused"; readonly message: DictKey };

type Drafts = Readonly<Record<NoticeListKey, readonly Draft[]>>;
type Stored = Readonly<Record<NoticeListKey, readonly NoticeLineView[]>>;

function draftsFrom(stored: Stored): Drafts {
  return Object.fromEntries(NOTICE_LIST_KEYS.map((key) => [key, draftsOf(stored[key])])) as Drafts;
}

export default function NoticeEditor({ lists }: { readonly lists: Stored }) {
  const { t } = useLanguage();
  const router = useRouter();

  const [stored, setStored] = useState<Stored>(lists);
  const [draft, setDraft] = useState<Drafts>(() => draftsFrom(lists));
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<Readonly<Partial<Record<NoticeListKey, SectionOutcome>>>>({});

  const changed = changedLists(NOTICE_LIST_KEYS, draft, stored);

  function change(key: NoticeListKey, lines: readonly Draft[]) {
    setOutcomes({});
    setDraft({ ...draft, [key]: lines });
  }

  async function saveChanged() {
    setBusy(true);
    setOutcomes({});

    const results = await Promise.all(
      changed.map(async (key) => {
        const lines = draft[key].map(viewOf);
        const problem = noticeProblem(key, lines);
        if (problem !== null) {
          return { key, outcome: { kind: "refused" as const, message: problem }, lines: null };
        }
        const result = await postBeta<{ lines: NoticeLineView[] }>(`/api/beta/notices/${key}`, { lines });
        return result.ok
          ? { key, outcome: { kind: "saved" as const }, lines: result.data.lines }
          : { key, outcome: { kind: "refused" as const, message: result.failure.key }, lines: null };
      }),
    );

    const written = results.filter((result) => result.lines !== null);
    setStored({
      ...stored,
      ...Object.fromEntries(written.map((result) => [result.key, result.lines ?? []])),
    });
    setDraft({
      ...draft,
      ...Object.fromEntries(written.map((result) => [result.key, draftsOf(result.lines ?? [])])),
    });
    setOutcomes(Object.fromEntries(results.map((result) => [result.key, result.outcome])));
    setBusy(false);
    if (written.length > 0) router.refresh();
  }

  /**
   * One list's answer to the save, as the section's own name and then what
   * happened to it.
   *
   * `FACT_SEPARATOR` AND NOT `factRun` ON ANY OF THIS FILE'S THREE RUNS. Each
   * of them has one fact that is longer than the line it sits on: a section
   * heading (`전자빔리소그래피 의뢰 유의사항`, measured two lines in a 272px box
   * at 320), a refusal sentence, or the comma-joined list of changed sections
   * the live region below carries. `unbroken` states that short is its
   * precondition, so what this surface owes these runs is the break rule and
   * not an unbreakable fact.
   */
  function outcomeLine(key: NoticeListKey) {
    const outcome = outcomes[key];
    if (outcome === undefined) return null;
    const name = t(NOTICE_LISTS[key].headingKey);
    return outcome.kind === "saved" ? (
      <p className="notice" key={key}>{`${name}${FACT_SEPARATOR}${t("betaNoticeSaved")}`}</p>
    ) : (
      <p className="notice notice-error" key={key}>{`${name}${FACT_SEPARATOR}${t(outcome.message)}`}</p>
    );
  }

  const reported = NOTICE_LIST_KEYS.filter((key) => outcomes[key] !== undefined);

  return (
    <>
      <div className="notice-edit-head">
        {/* `aria-disabled` and not `disabled`, which here is the owner's own
            request. He asked for `저장` to be 명확히 present at the top, and
            `:disabled` on a primary takes the fill off and drops the label to
            the weak ink. Nothing is changed on a fresh load, so the one
            control he asked to be obvious would have been the faintest thing
            on the page until he typed. It was `opacity: 0.45`, measured at
            1.4:1 ink in light, when this comment was written; the conclusion
            holds under either. The other half is that a disabled element
            cannot hold focus, so the press that saves the last change would
            drop the reader onto the document.

            NOT A RULE THE WHOLE SURFACE KEEPS, which this comment used to
            claim. Recounted on this tree: 124 native `disabled={` under
            `app/(beta)` against ten files using `aria-disabled`; D198 is the
            row for the split. This control is one of the ten on its own two
            reasons, and SaveButton is the tenth on the focus one alone. The
            figure read 115 against nine, and the tree it was taken on is gone:
            measured just before SaveButton moved it was 125 against nine, so
            ten of that drift is the surface having grown and the last one is
            that move. A count in a comment goes stale with nothing failing, so
            read the split and recount the number. */}
        <button
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          type="button"
          aria-disabled={busy || changed.length === 0}
          onClick={() => {
            if (busy || changed.length === 0) return;
            void saveChanged();
          }}
        >
          {busy ? t("betaNoticeSaving") : t("save")}
        </button>

        {/* Always in the DOM and empty until there is something to say, for
            SaveButton's reason: a live region inserted at the same moment as
            its text does not announce. */}
        <p className="notice-edit-state" role="status" aria-live="polite">
          {changed.length === 0
            ? ""
            : `${t("betaNoticeUnsaved")}${FACT_SEPARATOR}${changed
                .map((key) => t(NOTICE_LISTS[key].headingKey))
                .join(", ")}`}
        </p>

        <Link className="text-link" href="/slots/notices">
          {t("betaNoticeEditClose")}
        </Link>
      </div>

      {reported.length === 0 ? null : <div className="notice-edit-report">{reported.map(outcomeLine)}</div>}

      <div className="notice-sections">
        {NOTICE_LIST_RULES.map((rule) => (
          <NoticeSection
            key={rule.key}
            rule={rule}
            lines={draft[rule.key]}
            busy={busy}
            onChange={(lines) => change(rule.key, lines)}
          />
        ))}
      </div>
    </>
  );
}
