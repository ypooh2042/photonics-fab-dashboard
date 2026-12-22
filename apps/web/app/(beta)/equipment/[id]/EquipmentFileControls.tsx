"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { deleteBeta, postBetaForm, type PostFailure } from "@/lib/beta/client";
import type { DictKey } from "@/lib/i18n";
import { PlusIcon, TrashIcon } from "../../glyphs";

interface FileKind {
  readonly input: string;
  readonly accept: string;
  readonly upload: DictKey;
  readonly replace: DictKey;
  readonly remove: DictKey;
}

/** The two files a machine holds one of, each under its own segment of the machine's address. */
const FILES = {
  photo: {
    input: "file",
    accept: ".png,.jpg,.jpeg,.webp",
    upload: "betaEquipmentPhotoUpload",
    replace: "betaEquipmentPhotoReplace",
    remove: "betaEquipmentPhotoDelete",
  },
  manual: {
    input: "manual",
    accept: ".pdf",
    upload: "betaEquipmentManualUpload",
    replace: "betaEquipmentManualReplace",
    remove: "betaEquipmentManualDelete",
  },
} as const satisfies Record<string, FileKind>;

/**
 * 올리기, 바꾸기 and 삭제 for the machine's photo or its 사용법 PDF. Picking the
 * file is the upload, which is the layout upload's gesture, and the + is the
 * file box the catalog wears. A manual can be tens of megabytes, so the wait
 * says what it is.
 */
export default function EquipmentFileControls({
  id,
  file: kind,
  subject,
  stored,
}: {
  readonly id: number;
  readonly file: keyof typeof FILES;
  readonly subject: string;
  readonly stored: boolean;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const inputId = useId();
  const [working, setWorking] = useState<"uploading" | "removing" | null>(null);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const words = FILES[kind];
  const address = `/api/beta/equipment/${id}/${kind}`;
  const pickName = `${subject} · ${t(stored ? words.replace : words.upload)}`;

  function settle(result: { ok: true } | { ok: false; failure: PostFailure }) {
    setWorking(null);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    router.refresh();
  }

  async function upload(file: File) {
    setWorking("uploading");
    setFailure(null);
    const form = new FormData();
    form.set("file", file);
    settle(await postBetaForm(address, form));
  }

  async function remove() {
    setWorking("removing");
    setFailure(null);
    settle(await deleteBeta(address, {}));
  }

  return (
    <>
      <div className="file-field">
        <input
          className="file-input"
          id={inputId}
          name={words.input}
          type="file"
          accept={words.accept}
          disabled={working !== null}
          aria-label={pickName}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file !== undefined) void upload(file);
          }}
        />
        <label className="file-pick icon-btn" htmlFor={inputId} title={pickName}>
          <PlusIcon />
        </label>
        {stored ? (
          <button
            type="button"
            className={actionClass({ form: "glyph", tone: "danger" })}
            aria-label={`${subject} · ${t(words.remove)}`}
            disabled={working !== null}
            onClick={() => void remove()}
          >
            <TrashIcon />
          </button>
        ) : null}
        {working === "uploading" ? (
          <span className="meta" role="status">
            {t("betaEquipmentFileUploading")}
          </span>
        ) : null}
      </div>
      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
    </>
  );
}
