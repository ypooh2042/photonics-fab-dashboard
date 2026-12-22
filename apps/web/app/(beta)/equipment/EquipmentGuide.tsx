"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { DictKey } from "@/lib/i18n";
import DismissDialog from "../DismissDialog";

/**
 * Where to look a machine up: the owner's four public registries, each under
 * the name the owner gave it, which the English dictionary keeps as written,
 * in a new tab.
 */
const SITES: readonly { readonly nameKey: DictKey; readonly href: string }[] = [
  { nameKey: "betaEquipmentGuideNnfc", href: "https://www.nnfc.re.kr/prog/eqpmnt/kor/sub01_04_01/list.do" },
  { nameKey: "betaEquipmentGuideKanc", href: "https://kanc.re.kr/gnb03/snb02.do" },
  { nameKey: "betaEquipmentGuideMoafab", href: "https://www.moafab.kr" },
  { nameKey: "betaEquipmentGuideZeus", href: "https://www.zeus.go.kr" },
];

/** 공정 장비 알아보는 법: a link on the page's heading line that opens a short popup. */
export default function EquipmentGuide() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const heading = t("betaEquipmentGuide");

  return (
    <div>
      <button type="button" className="text-link head-link" onClick={() => setOpen(true)}>
        {heading}
      </button>
      <DismissDialog open={open} heading={heading} onClose={() => setOpen(false)}>
        <p>{t("betaEquipmentGuideLead")}</p>
        <ul className="equipment-guide-sites">
          {SITES.map((site) => (
            <li key={site.href}>
              <a className="text-link" href={site.href} target="_blank" rel="noopener noreferrer">
                {t(site.nameKey)}
              </a>
            </li>
          ))}
        </ul>
        <p>{t("betaEquipmentGuideCompanies")}</p>
      </DismissDialog>
    </div>
  );
}
