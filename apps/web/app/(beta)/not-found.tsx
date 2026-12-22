import Link from "next/link";
import { frameClass } from "@/lib/beta/page-frame";
import { translate } from "@/lib/i18n";
import { getServerLang } from "@/lib/i18n-server";

export default async function NotFound() {
  const lang = await getServerLang();
  return (
    <section className={`product-tile-light ${frameClass("prose")}`}>
      <h1 className="display-md">{translate("missingPageHeading", lang)}</h1>
      <p className="body">{translate("missingPageReason", lang)}</p>
      <Link className="text-link" href="/">{translate("missingPageHome", lang)}</Link>
    </section>
  );
}
