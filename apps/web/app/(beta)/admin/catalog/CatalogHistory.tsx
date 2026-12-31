"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import type { CatalogHistoryLine } from "@/lib/beta/catalog-history";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import { RECORD, RECORD_FACTS, RECORD_LIST, RECORD_NAME } from "@/lib/beta/record-shape";
import { ChevronLeftIcon } from "../../glyphs";

/**
 * Who changed what on this tab, under its catalogs.
 *
 * Shut on every load, because the page is opened to edit the lists and the trail
 * is read when something on one of them looks wrong. The lines arrive written:
 * lib/beta/catalog-history.ts holds what each one says.
 */
export default function CatalogHistory({
  lines,
  limit,
}: {
  readonly lines: readonly CatalogHistoryLine[];
  /** The most lines the page asks for. Reaching it is said, so a full list is not read as the whole trail. */
  readonly limit: number;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  return (
    <div>
      <h2 className="tagline">
        <button
          className={actionClass({ form: "disclosure" })}
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronLeftIcon />
          {t("betaCatalogHistoryHeading")}
        </button>
      </h2>
      {!open ? null : lines.length === 0 ? (
        <p className="meta">{t("betaCatalogHistoryEmpty")}</p>
      ) : (
        <>
          {lines.length < limit ? null : (
            <p className="meta">{t("betaCatalogHistoryLimit").replace("{count}", String(limit))}</p>
          )}
          <div className={RECORD_LIST}>
            {lines.map((line) => (
              <div className={RECORD} key={line.id}>
                <p className={RECORD_NAME}>{`${line.catalog}${FACT_SEPARATOR}${line.entry}`}</p>
                <p className={`${RECORD_FACTS} meta`}>{factRun([line.when, line.who, line.what])}</p>
                {line.changes.map((change) => (
                  <p className="meta" key={change}>
                    {change}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
