import { hasIntro } from "@/lib/beta/intro-files";
import Intro, { IntroHelp } from "./intro/Intro";
import Link from "next/link";
import { getServerLang } from "@/lib/i18n-server";
import { translate, type DictKey } from "@/lib/i18n";
import { listChips } from "@/lib/beta/flows";
import { listLayouts } from "@/lib/beta/layouts";
import { displayNameFor } from "@/lib/beta/person-name";
import { recentFlow } from "@/lib/beta/recent-flow";
import { requireActive } from "@/lib/beta/session";
import { HOME_TRAY, frameClass } from "@/lib/beta/page-frame";
import RecentFlowHero from "./RecentFlowHero";

/**
 * Where a signed-in designer lands, and the reason this page has a guard at
 * all. Everyone who reaches it has already answered the shared site password,
 * so they are a lab member who came to work. requireActive sends anyone without
 * an account to the login.
 *
 * The old explanation of the slot model is gone. The optional introduction
 * plays in the picture slot until the first flow and stays behind ? thereafter.
 * The earlier decision was: 이 사이트가 어떻게 돌아가는지
 * 페이지 삭제. The explanation lived on this page, then at /about behind a
 * link from it, and both are gone. /about now 404s, which is the intent.
 * The four model tiles and the four open questions went with it, dictionary
 * entries included, because nothing else on the surface read them.
 *
 * ONE TILE NOW, AND THE SENTENCE OVER IT IS GONE TOO: "레이아웃을 올리고, 칩의
 * 공정을 짜고~" 문구 삭제, and 내 레이아웃/내 공정 카드는 내 작업 레이아웃 그림
 * 오른쪽, 척추 그래프 아래쪽 섹션에 넣기. The cards were a section of their own
 * above the designer's work, so the page was a tray and then a picture. They
 * are now the last thing in the column beside the picture, which is where the
 * owner put them, and a page with one section has no divider for a second
 * surface colour to draw.
 *
 * THE CARDS STILL SIT ON A LIGHT TILE AND STILL READ AS CARDS. They were on
 * parchment and are now on the canvas they are filled with, which is the
 * pairing /steps already ships: eleven `.type-card`s, the same tokens and
 * the same hairline, on `product-tile-light` at this same width. The border is
 * what ranks them there and here.
 *
 * `frameClass` MOVES WITH THE CARDS rather than going with the tile that held
 * them. The surviving section holds records to scan and not a column of words,
 * so it names the tool measure, which is the remaining half of D147: every page
 * on this surface names its own frame.
 */
export default async function BetaPage() {
  const me = await requireActive("/");
  const lang = await getServerLang();
  const t = (key: DictKey) => translate(key, lang);
  // Both lists are read once and used twice: each card counts one of them, and
  // the hero picks one flow out of the chips and the layout that flow was drawn
  // from out of the layouts. Choosing between them is pure, which is what
  // lib/beta/recent-flow.ts is, so nothing here queries for the hero.
  const layouts = listLayouts(me);
  const chips = listChips(me);

  // How many records are behind each card, keyed by the link.
  //
  // Both cards carry a figure, so there is no absent case to draw. There was
  // one while 공정 정보 and 공정 슬롯 were here: the first counted a constant
  // and a destination with no figure showed none rather than a zero. Those two
  // cards are gone and the two that remain both count the designer's own rows.
  const counts: Readonly<Record<string, number>> = {
    "/layouts": layouts.length,
    "/chips": chips.length,
  };

  const intro = hasIntro();
  const heading = <h1 className="display-md">{t("betaHomeHeading").replace("{name}", displayNameFor(me, lang))}</h1>;
  const content = (
    <section className={`product-tile-light ${frameClass("tool")}`}>
      {intro ? <div className="list-head intro-heading">{heading}<IntroHelp /></div> : heading}
      {/*
        The tray is passed in rather than read inside the hero, because the
        counts come from the two lists this page already holds and the hero
        queries nothing. 카드 안에 있는 "열기" 문구 삭제. 어차피 카드 누르면
        이동함: the whole card is the link, so a word inside it naming the press
        was a second control that was not one.
      */}
      <RecentFlowHero flow={recentFlow(chips, layouts)} lang={lang} intro={intro}>
        <div className="utility-grid">
          {HOME_TRAY.map((entry) => (
            <Link key={entry.href} className="utility-card" href={entry.href}>
              <span className="body-strong">{t(entry.label)}</span>
              <span className="utility-count">{counts[entry.href]}</span>
            </Link>
          ))}
        </div>
      </RecentFlowHero>
    </section>
  );
  return intro ? <Intro readerId={me.userId}>{content}</Intro> : content;
}
