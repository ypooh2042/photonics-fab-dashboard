import type { Metadata } from "next";
import Image from "next/image";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey, type Lang } from "@/lib/i18n";
import { EBEAM_MODE_RULES } from "@/lib/beta/commissions";
import { FACT_SEPARATOR, withUnit } from "@/lib/beta/fact-run";
import { progressOf } from "@/lib/beta/flow-progress";
import { flowReadoutOf, substrateNameOf } from "@/lib/beta/flow-readout";
import { readSharedFlow, type SharedFlow } from "@/lib/beta/flow-shares";
import { flowSharePath, flowSharePreviewPath } from "@/lib/beta/flow-shares-link";
import { frameClass } from "@/lib/beta/page-frame";
import { displayNameFor } from "@/lib/beta/person-name";
import { requireActive } from "@/lib/beta/session";
import { FlowReadout } from "../../chips/FlowReadoutButton";
import ReadOnlySpine from "../../ReadOnlySpine";
import TagPill from "../../TagPill";

/**
 * NO TITLE AND NO DESCRIPTION, so a tab, a history entry and a messenger's card
 * say the site's and never the flow's. `no-referrer`, because the address is the
 * link itself.
 */
export const metadata: Metadata = { referrer: "no-referrer" };

/**
 * One flow, read by somebody its owner sent a link to.
 *
 * `링크를 보내서 읽기 모드로 확인할 수 있도록 하는 기능. ... 이 링크로 들어오면 당연히
 * 공용 비밀번호도 입력해야하고 로그인도 해야 볼 수 있음.` proxy.ts asks the first
 * and `requireActive` the second, and both come back to this address.
 *
 * ITS OWN ROUTE AND NOT THE EDITOR WITH THE CONTROLS HIDDEN, for the reason
 * slots/holdings/[id] gives: the flow below is text.
 *
 * A LINK THAT DOES NOT OPEN IS ONE PAGE, whatever the reason, so it does not say
 * whether there was ever a flow behind it.
 */
export default async function SharedFlowPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const me = await requireActive(flowSharePath(token));
  const lang = await getServerLang();
  const shared = readSharedFlow(me, token);
  return shared === null ? <ClosedLink lang={lang} /> : <OpenLink token={token} shared={shared} lang={lang} />;
}

function ClosedLink({ lang }: { readonly lang: Lang }) {
  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{translate("betaShareClosedHeading", lang)}</h1>
      <p className="body">{translate("betaShareClosedReason", lang)}</p>
    </section>
  );
}

function OpenLink({
  token,
  shared,
  lang,
}: {
  readonly token: string;
  readonly shared: SharedFlow;
  readonly lang: Lang;
}) {
  const t = (key: DictKey) => translate(key, lang);
  const { chip, steps } = shared.flow;
  const substrate = substrateNameOf(shared.flow, shared.substrate, lang);
  const progress = progressOf(steps);

  return (
    <>
      <section className={`product-tile-light ${frameClass("tool")}`}>
        <h1 className="display-md">{chip.name}</h1>
        <p className="notice">{t("betaShareReadOnly")}</p>
        {chip.tags.length === 0 ? null : (
          <p className="exposure-group-layers record-tags">
            {chip.tags.map((tag) => (
              <TagPill key={tag} tag={tag} />
            ))}
          </p>
        )}
        <dl className="slot-facts">
          <dt>{t("betaShareOwner")}</dt>
          <dd>{displayNameFor(shared.owner, lang)}</dd>
          <dt>{t("betaShareMode")}</dt>
          <dd>{t(EBEAM_MODE_RULES[chip.ebeamMode].badgeKey)}</dd>
          {substrate === null ? null : (
            <>
              <dt>{t("betaShareSubstrate")}</dt>
              <dd>{substrate}</dd>
            </>
          )}
          <dt>{t("betaShareLinkEnds")}</dt>
          <dd>{shared.endsAt}</dd>
        </dl>

        <h2 className="tagline">{t("betaHeldLayoutHeading")}</h2>
        <SharedLayoutPicture token={token} layout={shared.layout} t={t} />
      </section>

      <section className={`product-tile-light ${frameClass("tool")}`}>
        <h2 className="tagline">{t("betaShareFlowHeading")}</h2>
        {steps.length === 0 ? null : (
          <>
            <ReadOnlySpine steps={steps} />
            <p className="meta">
              {chip.completedAt === null
                ? withUnit(`${progress.doneThrough}/${progress.total}`, t("betaChipsStepsDone"))
                : t("betaChipsCompleted")}
            </p>
          </>
        )}
        <FlowReadout steps={flowReadoutOf(shared.flow, lang)} />
      </section>
    </>
  );
}

/** The file's name, and its picture where there is one. The name is no link: the GDS is not shared. */
function SharedLayoutPicture({
  token,
  layout,
  t,
}: {
  readonly token: string;
  readonly layout: SharedFlow["layout"];
  readonly t: (key: DictKey) => string;
}) {
  if (layout === null) return <p className="notice">{t("betaChipsNoLayout")}</p>;
  if (layout.preview === null) {
    return (
      <p className="body">
        {layout.name}
        {FACT_SEPARATOR}
        {t(layout.deleted ? "betaChipsLayoutGone" : "betaLayoutsNoPreview")}
      </p>
    );
  }
  const { ratio } = layout.preview;
  return (
    <>
      <p className="body">{layout.name}</p>
      {/* LayoutPreview's own frame. That component builds its address out of a
          file id, which this page is never given. `unoptimized`, because the
          optimizer would ask without the reader's cookies and keep a copy. */}
      <Image
        className="layout-preview"
        src={flowSharePreviewPath(token)}
        alt={t("betaLayoutsPreviewAlt")}
        width={1000}
        height={1000}
        unoptimized
        style={ratio === null ? undefined : ({ "--layout-aspect": ratio } as React.CSSProperties)}
      />
    </>
  );
}
