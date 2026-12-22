"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import AddButton from "../AddButton";
import { EMPTY_EQUIPMENT_FORM, type GroupOption } from "./equipment-form-values";
import EquipmentFormDialog from "./EquipmentFormDialog";

/** The + beside the page's heading, which is the shape this surface gives an add. */
export default function EquipmentAdd({ groups }: { readonly groups: readonly GroupOption[] }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <AddButton subject={t("betaEquipmentNav")} action="betaEquipmentAdd" onPress={() => setOpen(true)} />
      <EquipmentFormDialog
        open={open}
        target={{ kind: "add" }}
        initial={EMPTY_EQUIPMENT_FORM}
        groups={groups}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
