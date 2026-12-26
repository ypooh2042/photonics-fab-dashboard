import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import EquipmentField from "@/app/(beta)/chips/[id]/EquipmentField";
import EquipmentFormDialog from "@/app/(beta)/equipment/EquipmentFormDialog";
import EquipmentStatusBadge from "@/app/(beta)/equipment/EquipmentStatusBadge";
import {
  draftOfForm,
  EMPTY_EQUIPMENT_FORM,
  type EquipmentFormValues,
  type GroupOption,
} from "@/app/(beta)/equipment/equipment-form-values";
import { translate } from "@/lib/i18n";
import type { MachineView } from "./equipment-pick";

/** 0069's facts on the badge, the dialog and the pane, read off rendered markup. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const t = (key: Parameters<typeof translate>[0]) => translate(key, "ko");

const ETCH: GroupOption = {
  key: "etch",
  label: "식각",
  lists: [],
  statesMethod: false,
  etchesMaterials: true,
  etchCandidates: ["Si", "Si3N4", "SiO2"],
};
const CVD: GroupOption = { ...ETCH, key: "cvd", label: "CVD", etchesMaterials: false, etchCandidates: [] };

function dialogOf(values: EquipmentFormValues): Document {
  return documentOf(
    <EquipmentFormDialog open target={{ kind: "add" }} initial={values} groups={[ETCH, CVD]} onClose={() => {}} />,
  );
}

function ticked(document: Document, prefix: string): readonly string[] {
  return [...document.querySelectorAll<HTMLInputElement>(`input[name^="${prefix}:"]`)].map(
    (box) => `${box.name.slice(prefix.length + 1)}=${box.checked}`,
  );
}

describe("the state badges", () => {
  it("say 사용 불가 alone on a machine nobody can use now, whoever usually runs it", () => {
    const status = {
      kind: "unavailable",
      reason: "점검",
      changed: { by: { displayName: "담당자", displayNameEn: null }, at: "2020-01-01 00:00:00" },
    } as const;
    const badges = (directUse: boolean) =>
      [...documentOf(<EquipmentStatusBadge status={status} directUse={directUse} t={t} />).querySelectorAll(".state-badge")]
        .map((badge) => badge.textContent);
    expect(badges(true)).toEqual(["사용 불가"]);
    expect(badges(false)).toEqual(["사용 불가"]);
  });

  it("add 직접사용 가능 beside 사용 가능 on a machine run directly, and nothing on one that is not", () => {
    const available = { kind: "available", changed: null } as const;
    const badges = (directUse: boolean) =>
      [...documentOf(<EquipmentStatusBadge status={available} directUse={directUse} t={t} />).querySelectorAll(".state-badge")].map(
        (badge) => `${badge.getAttribute("data-tone")}:${badge.textContent}`,
      );

    expect(badges(true)).toEqual(["ok:사용 가능", "primary:직접사용 가능"]);
    expect(badges(false)).toEqual(["ok:사용 가능"]);
  });
});

describe("the add and edit dialog", () => {
  it("asks every machine for direct use, and ticks its sample sizes and its substrates", () => {
    const document = dialogOf({ ...EMPTY_EQUIPMENT_FORM, group: "cvd", directUse: false, sampleSizes: ["piece", "6in"], substrates: ["glass"] });

    expect(document.querySelector<HTMLInputElement>('input[name="directUse"]')?.checked).toBe(false);
    expect(ticked(document, "sampleSize")).toEqual(["piece=true", "4in=false", "6in=true", "8in=false", "12in=false"]);
    expect(
      [...document.querySelectorAll('input[name^="sampleSize:"]')].map((box) => box.getAttribute("aria-label")),
    ).toEqual(["조각시편", "4인치", "6인치", "8인치", "12인치"].map((size) => `대응 가능 사이즈 · ${size}`));
    expect(ticked(document, "substrate")).toEqual(["glass=true", "sapphire=false", "silicon=false"]);
    expect(ticked(document, "etchMaterial")).toEqual([]);
  });

  it("offers an etch machine the substrate catalog's materials, and keeps one the catalog no longer names", () => {
    const document = dialogOf({ ...EMPTY_EQUIPMENT_FORM, group: "etch", etchMaterials: ["SiO2", "LiNbO3"] });

    expect(ticked(document, "etchMaterial")).toEqual(["Si=false", "Si3N4=false", "SiO2=true", "LiNbO3=true"]);
  });

  it("sends the materials only for an etch machine, and the sizes for every machine", () => {
    const values = { ...EMPTY_EQUIPMENT_FORM, etchMaterials: ["Si"], sampleSizes: ["4in", "8in"], substrates: ["silicon"] };

    expect(draftOfForm({ ...values, group: "etch" }, ETCH)).toMatchObject({
      etchMaterials: ["Si"],
      sampleSizes: ["4in", "8in"],
      substrates: ["silicon"],
      directUse: true,
    });
    expect(draftOfForm({ ...values, group: "cvd" }, CVD)).toMatchObject({ etchMaterials: [], sampleSizes: ["4in", "8in"] });
  });
});

describe("the 장비 box on an etch step", () => {
  it("warns when the step's 식각 대상 막 is not among the machine's 식각 가능 물질", () => {
    const rie: MachineView = {
      id: 1,
      name: "RIE 1",
      institution: "Fab A",
      unavailableReason: null,
      capabilities: { links: {}, method: null, etchable: ["Si3N4"] },
    };
    const warnings = (target: string) =>
      [
        ...documentOf(
          <EquipmentField
            stepType="etch"
            machines={[rie]}
            picked={1}
            stored={null}
            choices={{ picks: [], method: null, target }}
            optionNames={new Map()}
            editable
            busy={false}
            onPick={() => {}}
          />,
        ).querySelectorAll(".fact-warn"),
      ].map((line) => line.textContent);

    expect(warnings("SiO2")).toEqual(["이 장비가 지원하지 않는 식각 대상 막: SiO2"]);
    expect(warnings("si3n4")).toEqual([]);
  });
});
