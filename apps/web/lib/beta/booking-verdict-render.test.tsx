import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Verdict } from "@/app/(beta)/chips/[id]/BookingPanel";
import { translate, type DictKey } from "@/lib/i18n";
import type { BookingPreflight } from "./booking-verdict";

/** What a verdict says about its own warnings: `그래도 예약은 접수됩니다` is true only while nothing refuses the booking. */

const ACCEPTED = translate("betaBookWarnAcceptedAnyway", "ko");
const WARNING = translate("betaBookWarnRequirementsUnmet", "ko");
const t = (key: DictKey) => translate(key, "ko");

function said(blocks: BookingPreflight["blocks"], warnings: BookingPreflight["warnings"]): string {
  const preflight: BookingPreflight = {
    slotId: 1,
    subject: { kind: "commission", commissionId: 1 },
    coveredSteps: 3,
    hold: null,
    checks: [],
    warnings,
    blocks,
  };
  return renderToStaticMarkup(<Verdict preflight={preflight} t={t} lang="ko" commit={null} />);
}

const UNMET: BookingPreflight["warnings"] = [{ kind: "requirements_unmet", failed: [] }];
const REFUSED: BookingPreflight["blocks"] = [{ kind: "dose_missing", position: 2 }];

describe("a verdict's warning", () => {
  it("says the booking is accepted all the same when nothing refuses it", () => {
    const html = said([], UNMET);
    expect(html).toContain(WARNING);
    expect(html).toContain(ACCEPTED);
  });

  it("keeps the warning and drops that sentence when something refuses the booking", () => {
    const html = said(REFUSED, UNMET);
    expect(html).toContain(WARNING);
    expect(html).toContain(translate("betaBookBlockDoseMissing", "ko"));
    expect(html).not.toContain(ACCEPTED);
  });
});
