import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NBSP } from "./fact-run";
import { retiredMaterialLabel, type MaterialView } from "./material-view";

// Resolved the way `fact-separator-sites.test.ts` resolves it, because the
// suite's cwd is the repo root and not `apps/web`.
const WEB = path.resolve(import.meta.dirname, "../..");

const t = (key: string) => key;

describe("what a select calls an entry the lab no longer offers", () => {
  /**
   * THE BYTES, BECAUSE NOTHING HELD THEM AND THE EXTRACTION PROVED IT. Lifting
   * this sentence out of its three call sites changed the separator from a plain
   * space to the shared constant and the whole suite stayed green, which is the
   * same silence that let the three copies drift in the first place.
   */
  it("names the entry and marks it withdrawn, through the shared separator", () => {
    const view: MaterialView = { kind: "listed", id: 2, label: "보호 코트", labelEn: "Protect coat" };
    expect(retiredMaterialLabel(view, "ko", t)).toBe(`보호 코트${NBSP}· betaFlowMaterialRetired`);
    expect(retiredMaterialLabel(view, "en", t)).toBe(`Protect coat${NBSP}· betaFlowMaterialRetired`);
  });

  /**
   * Null rather than a sentence, which is the half that keeps this out of
   * `materialName`'s way. That function answers `betaFlowMaterialMissing` for a
   * null label, so a wrapper appending the mark to its output would print
   * `이름을 찾을 수 없음 · 지금은 제공 안 함`: both unknown and withdrawn at once.
   * The two are alternatives, so the caller picks the other sentence.
   */
  it.each<[string, MaterialView | undefined]>([
    ["nothing to read", undefined],
    ["a name the designer typed", { kind: "typed", text: "직접 적은 것" }],
    ["an id naming no row", { kind: "listed", id: 9, label: null, labelEn: null }],
  ])("answers null for %s, so the caller says what goes there", (_what, view) => {
    expect(retiredMaterialLabel(view, "ko", t)).toBeNull();
  });

  /**
   * THE THREE CALL SITES, HELD BY COUNT. D349 filed two of them and there were
   * three: the stage card, the admin catalog's own choice boxes, and the chip
   * page's material picker. A fourth copy appearing is the drift this function
   * exists to stop, and a fourth CALLER is fine, so the gate is on the hand-built
   * spelling rather than on the uses.
   */
  it("leaves nobody spelling the mark by hand", () => {
    const files = [
      "app/(beta)/RecipeStagesField.tsx",
      "app/(beta)/admin/catalog/CatalogSection.tsx",
      "app/(beta)/chips/[id]/MaterialPicker.tsx",
    ];
    const handSpelled = files.filter((file) =>
      readFileSync(path.join(WEB, file), "utf8").includes('t("betaFlowMaterialRetired")'),
    );
    expect(handSpelled).toEqual([]);
    const callers = files.filter((file) => readFileSync(path.join(WEB, file), "utf8").includes("retiredMaterialLabel("));
    expect(callers).toEqual(files);
  });
});
