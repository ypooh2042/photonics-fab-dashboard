import { constants } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { Fragment } from "react";
import Link from "next/link";
import { ChevronLeftIcon, DownloadIcon } from "../../glyphs";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { actionClass } from "@/lib/beta/action-weight";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { frameClass } from "@/lib/beta/page-frame";
import {
  DESIGN_RULE_DOCUMENTS,
  DESIGN_RULE_DOCUMENT_KEYS,
  designRuleDocumentHref,
  type DesignRuleDocumentKey,
} from "@/lib/beta/design-rule-documents";
import {
  NOTICE_LISTS,
  NOTICE_LIST_KEYS,
  noticeListClass,
  noticeSpans,
  type NoticeAttachment,
  type NoticeListKey,
  type NoticeListRule,
} from "@/lib/beta/notice-lists";
import { readNotices, type NoticeLine } from "@/lib/beta/notices";
import { labelled } from "@/lib/beta/flow-fields";
import { requirementSet } from "@/lib/beta/slot-requirements";
import { canEditNotices, requireActive } from "@/lib/beta/session";
import { designRuleStorageRoot } from "@/lib/beta/storage";
import LayoutRulesDisclosure from "./LayoutRulesDisclosure";
import NoticeEditor from "./NoticeEditor";

/**
 * Everything a designer has to read before they ask for a run, on one page, and
 * the form the people who run the machines rewrite it in.
 *
 * 그 슬롯 아래 설명을 ... "의뢰 시 유의사항"을 파란글씨 링크로 한 다음 여기에다가
 * 유의사항들을 다 밀어넣어주면 좋겠어. 캘린더가 아래에 보이니 보기안좋네.
 * /slots is the month, and three shut notice headings over it pushed the
 * calendar down the page. One sentence and one link replaced them there, and
 * this is where the link lands.
 *
 * NOTHING IS COLLAPSED. 유의사항들을 collapse 형태로 쓰지 말고, 그냥 한 섹션씩
 * 할당해서 다 써줘. A disclosure buys vertical room, and a page that exists only
 * to hold these notices has no competing content to buy it for. One
 * section per machine, every sentence on screen, so a designer reads down it
 * once rather than pressing three times to find out what they already came for.
 * The one exception is the layout design rules, which LayoutRulesDisclosure.tsx
 * says why.
 *
 * Under /slots rather than at a top level of its own, because the only way
 * in is that one sentence. `currentEntry()` matches by longest prefix, so this
 * URL lights the 공정 슬롯 pill and the reader's way back is the page they came
 * from. That is also why this page gets no nav entry: a second destination in
 * the bar for something reached from one sentence would be a third way to find
 * a page that has one.
 *
 * THE SENTENCES COME OUT OF notice_lines AND THE SHAPE OF THE PAGE DOES NOT.
 * 유의사항 페이지 내용은 관리자가 수정할 수 있도록 해줘. Each of them used to be
 * a dictionary key, so a sentence the lab changed was a deploy, and two of them
 * changed inside one week. What stayed in code is everything that is not
 * procedure: the four lists, their headings, which marker each one draws and the
 * five things on the page that are not a sentence. notice-lists.ts is that
 * registry and says why each half sits where it does.
 *
 * AN EMPTY LIST RENDERS NO SECTION, heading included, so emptying the oxide
 * notices leaves no heading standing over nothing. An empty 레이아웃 디자인 규약
 * renders no disclosure for the same reason.
 *
 * THE EDITOR IS THIS PAGE AT ?edit=1 AND NOT A PAGE OF ITS OWN. 별도 탭을 만들지
 * 말고, 공정 관리자는 유의사항 페이지에서 "내용 수정" 버튼을 눌러서 내용을 수정할
 * 수 있도록 하는게 나을 듯. 일반 사용자는 버튼이 안 보이게 하고.
 *
 * In this Next.js `searchParams` is a promise and awaiting it opts this page
 * into request-time rendering, which it already was by reading a session
 * cookie.
 */
export default async function BetaSlotNoticesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ edit?: string }>;
}) {
  const me = await requireActive("/slots/notices");
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  const notices = readNotices();

  const mayEdit = canEditNotices(me);
  const editing = (await searchParams).edit === "1" && mayEdit;

  /**
   * The one number in the rules not written in a sentence, read from the set
   * that decides it so nothing here holds a second copy.
   *
   * THE PITCH AND NEVER A COUNT OF BLOCKS, which is the trap. A count has to
   * divide by `patternSquareMm: 15`, and the rule directly above this one
   * states an area 16 mm across, so any count derived that way contradicts the
   * line over it. The pitch is the half of the set that base.gds agrees with.
   */
  const { fieldBlockPitchMm: pitch } = requirementSet("kanc_ebeam_v1");

  /**
   * Which of the documents the notices hang off are actually on this box, which
   * decides whether each download renders at all.
   *
   * ONE `stat` PER DOCUMENT A SENTENCE ASKS FOR, AND NONE FOR THE REST. D85
   * recorded the cost of this fix as letting disk access into the page, and it
   * is worth saying what the cost actually is: this page is already
   * request-time, it already reads a session cookie and runs `readNotices()`
   * against SQLite, and these are metadata calls beside that query. The set is
   * built from the stored lines rather than from the whole table, so a document
   * no sentence carries is never stat'ed. What it buys is the designer not
   * being navigated out of the rules they came for.
   *
   * `access` and not a read, because the question is whether a control should
   * be offered and the bytes belong to the route. R_OK and not the default
   * F_OK, because the route reads the file: measured, `access` with F_OK
   * resolves on a mode-000 file that `readFile` then refuses, which would offer
   * a button that 404s and navigate the designer off the page D85 kept them on.
   */
  const asked = DESIGN_RULE_DOCUMENT_KEYS.filter((key) =>
    NOTICE_LIST_KEYS.some((listKey) => notices[listKey].some((line) => line.attachment === key)),
  );
  const placed = new Set(
    (
      await Promise.all(
        asked.map((key) =>
          access(path.join(designRuleStorageRoot(), DESIGN_RULE_DOCUMENTS[key].diskName), constants.R_OK)
            .then(() => key)
            .catch(() => null),
        ),
      )
    ).filter((key): key is DesignRuleDocumentKey => key !== null),
  );

  /**
   * A document nobody has placed is a sentence, not a button that leaves the
   * page.
   *
   * D85: none of these files is in git, because the repository is public and
   * all four are the owner's own documents, so the operator puts them on the
   * box by hand (deploy/README.md) and until they do the route answers
   * `not_found` JSON. This is a plain `<a href>` with no `download`, so
   * pressing it then navigated: the designer lost the rules they were reading
   * and the whole window became `{"error":{"code":"not_found"}}`, with the way
   * back being the back button and nothing else.
   *
   * The empty case is a different element rather than a disabled control, which
   * is LayoutUsers.tsx's own rule and the reason that file branches before it
   * renders a toggle.
   */
  function documentNode(key: DesignRuleDocumentKey) {
    const downloadName = t(DESIGN_RULE_DOCUMENTS[key].downloadName);
    if (!placed.has(key)) {
      /* `FACT_SEPARATOR` and not `factRun`: the second fact is two sentences,
         measured at two and three lines across 320 to 480, so the run owes a
         reader the break rule and not an unbreakable fact. The download name
         beside it is a filename and has no space to protect. */
      return <p className="meta">{`${downloadName}${FACT_SEPARATOR}${t("betaNoticeDocumentAbsent")}`}</p>;
    }
    return (
      /* base.gds [다운로드 버튼] 식으로 같은 줄에. The name sits inside the
         control row rather than above it, because `.record-actions` is already
         a centred flex row and that is the whole of the fix: a `.meta`
         paragraph and a 20px `.icon-btn` are both block-level, so as siblings
         of the row they each took a line of their own. In the row they share
         one. No new class, and the anchor's accessible name is untouched. */
      <div className="record-actions">
        <p className="meta">{downloadName}</p>
        <a
          className="icon-btn"
          href={designRuleDocumentHref(key)}
          aria-label={`${downloadName} · ${t("betaNoticeDocumentDownload")}`}
        >
          <DownloadIcon />
        </a>
      </div>
    );
  }

  /**
   * What hangs off a sentence that carries an attachment.
   *
   * A switch over the union rather than a lookup, because the two kinds render
   * nothing alike: four are files somebody downloads and the fifth is a
   * figure code reads. The four document cases share one body, so the switch
   * is what makes a further attachment a type error here rather than a rule
   * that silently renders nothing or, worse, renders the field pitch.
   */
  function attachmentNode(attachment: NoticeAttachment) {
    switch (attachment) {
      case "base_gds":
      case "dicing_request_example_pptx":
      case "dicing_request_example_pdf":
      case "mark_gds":
        return documentNode(attachment);
      case "field_pitch":
        /* `labelled` and not `{label} {pitch} mm`, which is what this was.
           D84: the `mm` was a literal in this file, so the one thing on the
           page that said what the number meant was the one string that never
           reached the dictionary. The unit is in the label's own entry now and
           this helper puts it back behind the figure, which is the grammar
           every facts line on the surface reads. */
        return <p className="meta">{labelled(t("betaLayoutRulesFieldPitch"), String(pitch))}</p>;
    }
  }

  /**
   * One stored sentence, with its bold runs.
   *
   * A text node per run and a <strong> around the emphasized ones, which is the
   * whole of the renderer. React escapes a text node, so a sentence holding
   * `<script>` reaches the DOM as those characters and there is no HTML path on
   * this page at all. That is the property, not the formatting.
   */
  function noticeLine(line: NoticeLine, index: number) {
    const body = lang === "ko" ? line.bodyKo : line.bodyEn;
    return (
      <li key={index}>
        {noticeSpans(body).map((span, spanIndex) =>
          span.bold ? (
            <strong key={spanIndex}>{span.text}</strong>
          ) : (
            <Fragment key={spanIndex}>{span.text}</Fragment>
          ),
        )}
        {line.attachment === null ? null : attachmentNode(line.attachment)}
      </li>
    );
  }

  /**
   * A list under its marker. Ordered for the design rules, because a designer
   * works down them in order and the bullet above calls them 규약 the manager
   * checks a layout against, so each one has to be nameable by number in a
   * conversation about a refused file. Unordered for the three machines,
   * because nothing numbers three separate facts about one machine.
   */
  function noticeList(rule: NoticeListRule, lines: readonly NoticeLine[]) {
    const className = noticeListClass(rule.marker);
    return rule.marker === "decimal" ? (
      <ol className={className}>{lines.map(noticeLine)}</ol>
    ) : (
      <ul className={className}>{lines.map(noticeLine)}</ul>
    );
  }

  function heading(key: NoticeListKey) {
    return <h2 className="tagline">{t(NOTICE_LISTS[key].headingKey)}</h2>;
  }

  function equipmentSection(key: NoticeListKey) {
    const lines = notices[key];
    if (lines.length === 0) return null;
    return (
      <section>
        {heading(key)}
        {noticeList(NOTICE_LISTS[key], lines)}
      </section>
    );
  }

  if (editing) {
    return (
      <section className={`product-tile-light ${frameClass("tool")}`}>
        <Link className="text-link text-link-back" href="/slots" aria-label={t("betaSlotNoticesBackAria")}>
          <ChevronLeftIcon />
          {t("betaSlotNoticesBack")}
        </Link>

        <h1 className="display-md">{t("betaNoticeAdminHeading")}</h1>
        <p className="body">{t("betaNoticeAdminIntro")}</p>
        <p className="meta">{t("betaNoticeAdminScope")}</p>

        <NoticeEditor lists={notices} />
      </section>
    );
  }

  const rules = notices.layout_rules;
  const ebeam = notices.ebeam;

  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      {/* The chevron is the whole of the step-back feeling and it says nothing
          out loud, so the name says it instead: this link and the bar's own
          공정 슬롯 go to the same page. The step type page's way out is spelled
          exactly this way for the same reason. */}
      <Link className="text-link text-link-back" href="/slots" aria-label={t("betaSlotNoticesBackAria")}>
        <ChevronLeftIcon />
        {t("betaSlotNoticesBack")}
      </Link>

      <h1 className="display-md">{t("betaSlotNoticesHeading")}</h1>

      {mayEdit ? (
        <Link
          className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
          href="/slots/notices?edit=1"
        >
          {t("betaNoticeEditOpen")}
        </Link>
      ) : null}

      {/* The rules sit inside the e-beam section because that is the bullet
          which requires them, which is the one piece of nesting on the page. So
          the section stands while either half has anything in it, and each half
          draws only its own. */}
      {ebeam.length + rules.length === 0 ? null : (
        <section>
          {ebeam.length === 0 ? null : (
            <>
              {heading("ebeam")}
              {noticeList(NOTICE_LISTS.ebeam, ebeam)}
            </>
          )}
          {rules.length === 0 ? null : (
            <LayoutRulesDisclosure>
              {/* WHAT HIS COORDINATES ARE IN, BESIDE HIS SENTENCES RATHER THAN
                  INSIDE THEM. D83: 규약 4 gives the field-block area as
                  `(-7500, -7500) ~ (7500, 7500)` and names no unit, one line
                  under a rule that says `22mm` and one line over a figure that
                  says `1 mm`. Those six sentences are the owner's own text in
                  notice_lines, which the process manager edits through this
                  same page, and nothing in code may rewrite one of them. A
                  caption over the list says the unit without touching a
                  character of what he wrote.

                  Above the list and not under it, because a designer reading
                  rule 4 has already passed it by the time a footnote would
                  arrive. */}
              <p className="meta">{t("betaLayoutRulesUnits")}</p>
              {noticeList(NOTICE_LISTS.layout_rules, rules)}
            </LayoutRulesDisclosure>
          )}
        </section>
      )}

      {equipmentSection("oxide")}
      {equipmentSection("dicing")}
    </section>
  );
}
