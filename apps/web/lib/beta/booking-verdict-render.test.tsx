import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Verdict } from "@/app/(beta)/chips/[id]/BookingPanel";
import { translate, type DictKey } from "@/lib/i18n";
import type { BookingWayOn } from "./booking-fix";
import type { BookingBlockKind, BookingPreflight } from "./booking-verdict";

/** What a verdict says about its own warnings: `그래도 예약은 접수됩니다` is true only while nothing refuses the booking. */

const ACCEPTED = translate("betaBookWarnAcceptedAnyway", "ko");
const WARNING = translate("betaBookWarnRequirementsUnmet", "ko");
const t = (key: DictKey) => translate(key, "ko");

function said(
  blocks: BookingPreflight["blocks"],
  warnings: BookingPreflight["warnings"],
  fixes: Partial<Record<BookingBlockKind, BookingWayOn>> = {},
): string {
  const preflight: BookingPreflight = {
    slotId: 1,
    subject: { kind: "commission", commissionId: 1 },
    coveredSteps: 3,
    hold: null,
    checks: [],
    warnings,
    blocks,
  };
  return renderToStaticMarkup(
    <Verdict
      preflight={preflight}
      t={t}
      lang="ko"
      busy={false}
      fixOf={(block) => fixes[block.kind] ?? null}
      onFix={() => {}}
      exposurePosition={null}
      commit={null}
    />,
  );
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

describe("a refusal with a place to put it right", () => {
  const NO_THICKNESS: BookingPreflight["blocks"] = [{ kind: "thickness_missing" }];
  const FILL_IT_IN = translate("betaBookBlockThicknessMissing", "ko");
  const NO_PREP = translate("betaBookBlockThicknessNoPrep", "ko");

  it("offers the prep step the sentence names", () => {
    const html = said(NO_THICKNESS, [], { thickness_missing: { kind: "open_prep", stepId: 1 } });
    expect(html).toContain(FILL_IT_IN);
    expect(html).toContain(`>${translate("betaBookFixOpenPrep", "ko")}</button>`);
  });

  it("says there is no prep step rather than sending the reader to one, and offers to add it", () => {
    const html = said(NO_THICKNESS, [], { thickness_missing: { kind: "add_prep", atPosition: 1 } });
    expect(html).toContain(NO_PREP);
    expect(html).not.toContain(FILL_IT_IN);
    expect(html).toContain(`>${translate("betaBookFixAddPrep", "ko")}</button>`);
  });

  it.each([
    ["prep_behind_done", "betaBookPrepBehindDone"],
    ["flow_full", "betaBookFlowFull"],
  ] as const)("says why no prep step can be added, with no button to press: %s", (kind, says) => {
    const html = said(NO_THICKNESS, [], { thickness_missing: { kind } });
    expect(html).toContain(NO_PREP);
    expect(html).toContain(translate(says, "ko"));
    expect(html).not.toContain("<button");
  });

  it("draws no button where there is no single place to go", () => {
    expect(said(REFUSED, [])).not.toContain("<button");
  });
});
