import { describe, expect, it } from "vitest";
import { countPhrase, dictionary, type CountedKey } from "./i18n";

/**
 * A count beside the noun it counts. English takes the singular at one and
 * Korean has no plural, so the Korean phrase is pinned here byte for byte as it
 * read before the noun learned its singular.
 */

const KOREAN_BEFORE: Readonly<Record<CountedKey, string>> = {
  betaFlowOwedBoxes: "1 칸 미입력",
  betaFlowRecipeWillMake: "1 스텝",
  betaFlowRecipeWillBody: "1 의뢰 묶음",
  betaChipsSteps: "1 스텝",
  betaBookSteps: "1 개",
  betaFlowExposedLayers: "1 개 레이어",
  betaFlowExposures: "1 개 도즈",
  betaFlowQuantities: "1 개",
  betaRecipeStageWord: "1 단계",
  betaCatalogGases: "1 가스",
  betaCatalogSelectivities: "1 개",
  betaLoadingLayersCount: "레이어 1개",
  betaTimetableHaltCloses: "닫힐 슬롯 1개",
  betaTimetableHaltStays: "예약이 있어 남는 슬롯 1개",
  betaLoadingPreviewFetching: "패턴 1개의 도형을 불러오는 중입니다. 그때까지는 자리와 크기만 점선으로 표시합니다.",
  betaLoadingUnresolvedWarning:
    "사라진 패턴 1개가 배치에 남아 있습니다. 해당 배치를 지우거나 다른 패턴으로 다시 놓아주세요.",
};

const COUNTED = Object.keys(KOREAN_BEFORE) as CountedKey[];

describe("a count beside its noun", () => {
  it("reads 0 boxes, 1 box, 2 boxes in English", () => {
    expect(countPhrase(0, "betaFlowOwedBoxes", "en")).toBe("0 boxes missing");
    expect(countPhrase(1, "betaFlowOwedBoxes", "en")).toBe("1 box missing");
    expect(countPhrase(2, "betaFlowOwedBoxes", "en")).toBe("2 boxes missing");
  });

  it("puts the number where a {count} form asks for it", () => {
    expect(countPhrase(1, "betaLoadingLayersCount", "en")).toBe("1 layer");
    expect(countPhrase(3, "betaLoadingLayersCount", "en")).toBe("3 layers");
    expect(countPhrase(1, "betaLoadingUnresolvedWarning", "en")).toBe(
      "1 placement is left pointing at a pattern that is gone. Delete it, or place a pattern again.",
    );
    expect(countPhrase(1, "betaLoadingPreviewFetching", "en")).toMatch(/^Fetching the shapes of 1 pattern\. /);
    expect(countPhrase(2, "betaLoadingPreviewFetching", "en")).toMatch(/^Fetching the shapes of 2 patterns\. /);
  });

  it("gives every counted noun a singular that differs from its plural", () => {
    for (const key of COUNTED) {
      const entry = dictionary[key];
      expect(entry.enOne, key).not.toBe(entry.en);
      expect(entry.en, key).not.toMatch(/\w\(s\)/);
      expect(entry.enOne.includes("{count}"), key).toBe(entry.en.includes("{count}"));
    }
  });

  it("leaves the Korean phrase exactly as it was, at 0, 1 and 2", () => {
    for (const key of COUNTED) {
      for (const n of [0, 1, 2]) {
        expect(countPhrase(n, key, "ko"), `${key} ${n}`).toBe(KOREAN_BEFORE[key].replace("1", String(n)));
      }
    }
  });
});
