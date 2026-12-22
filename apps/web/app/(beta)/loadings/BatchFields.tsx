"use client";

import { useLanguage } from "@/components/LanguageContext";
import { CASSETTE_TYPES, cassetteTypeSchema, type CassetteType } from "@/lib/beta/cassette";
import { PickBox } from "./BlurBox";
import { TextBox } from "./DialogBox";

/** What is typed into a Batch's popup and not yet committed. */
export interface BatchDraft {
  readonly name: string;
  readonly cassetteType: CassetteType;
}

/**
 * Whether the draft's name is one the wire takes.
 *
 * `z.string().trim().min(1)` on the wire, said here because a parse failure is
 * one generic `bad_request` and cannot name the box it was about.
 */
export function isNamed(draft: BatchDraft): boolean {
  return draft.name.trim() !== "";
}

/**
 * The name and cassette boxes, shared by the popup that makes a Batch and the
 * one behind the pen that edits it, so the two ask the same thing the same way.
 */
export default function BatchFields({
  draft,
  onChange,
}: {
  readonly draft: BatchDraft;
  readonly onChange: (draft: BatchDraft) => void;
}) {
  const { t } = useLanguage();

  return (
    <>
      <div className="loading-dialog-fields">
        <TextBox
          caption={t("betaLoadingNameLabel")}
          width="name"
          value={draft.name}
          onType={(raw) => onChange({ ...draft, name: raw })}
        />
        {/* THE OPTION IS THE VALUE AND NOT THE WHOLE OF THE OLD LINE. The old
            builder has no caption over this select, so its options carry the
            word: `cassette: piece2` is one string there and section 2.2 records
            it as the machine's. Under a box already captioned `cassette` the word
            is said twice, and the second saying is beta's own, so it is the one
            that goes. What a reader picks between is still `piece1` and `piece2`,
            which are the machine's values. */}
        <PickBox
          caption="cassette"
          width="digits"
          value={draft.cassetteType}
          options={CASSETTE_TYPES.map((type) => ({ value: type, label: type }))}
          onPick={(picked) => onChange({ ...draft, cassetteType: cassetteTypeSchema.parse(picked) })}
        />
      </div>
      {isNamed(draft) ? null : <p className="notice notice-error">{t("betaLoadingNameRequired")}</p>}
    </>
  );
}
