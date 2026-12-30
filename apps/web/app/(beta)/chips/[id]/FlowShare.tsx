"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FLOW_SHARE_DAYS, flowSharePath, type FlowShareView } from "@/lib/beta/flow-shares-link";
import DismissDialog from "../../DismissDialog";

/**
 * 공유, and the popup that makes a read-only link to this flow, copies it and
 * stops it.
 *
 * The link is the page's `share` and is never kept here, so a refresh is what
 * moves the popup from one state to the other. It asks for one as it opens too:
 * the link may have run out, or been stopped in another tab, since this page was
 * drawn.
 *
 * WHAT IS NOT SAVED YET GOES OUT FIRST, because the reader is shown the stored
 * flow. A box holding something the server will not store stays unsaved, and the
 * popup says the link does not show it.
 */
export default function FlowShare({
  chipId,
  share,
  onBeforeAsk,
}: {
  readonly chipId: number;
  readonly share: FlowShareView | null;
  /** Saves what is waiting, and answers with whatever could not be saved. */
  readonly onBeforeAsk: () => Promise<readonly unknown[]>;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [settling, startSettling] = useTransition();
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [stopped, setStopped] = useState(false);
  const busy = sending || settling;

  async function ask() {
    const left = await onBeforeAsk();
    setUnsaved(left.length > 0);
    setFailure(null);
    setStopped(false);
    setOpen(true);
    router.refresh();
  }

  async function send(type: "share" | "stop") {
    setSending(true);
    setFailure(null);
    setStopped(false);
    const result = await postBeta<unknown>("/api/beta/flow-shares", { type, chipId });
    setSending(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setStopped(type === "stop");
    startSettling(() => router.refresh());
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
        aria-haspopup="dialog"
        onClick={() => void ask()}
      >
        {t("betaShareOpen")}
      </button>
      <DismissDialog open={open} heading={t("betaShareHeading")} onClose={() => setOpen(false)}>
        <p className="body">{t("betaShareScope")}</p>
        {unsaved ? <p className="notice">{t("betaShareUnsaved")}</p> : null}
        {share === null ? (
          <MakeLink busy={busy} stopped={stopped && !busy} onMake={() => void send("share")} />
        ) : (
          <LiveLink key={share.token} share={share} busy={busy} onStop={() => void send("stop")} />
        )}
        {failure ? (
          <p className="notice notice-error" role="alert">
            {t(failure.key)}
          </p>
        ) : null}
      </DismissDialog>
    </>
  );
}

/* Each half takes the focus as it arrives, because the press that brought it is
   on a button that has just gone. */

function MakeLink({
  busy,
  stopped,
  onMake,
}: {
  readonly busy: boolean;
  readonly stopped: boolean;
  readonly onMake: () => void;
}) {
  const { t } = useLanguage();
  const make = useRef<HTMLButtonElement>(null);
  useEffect(() => make.current?.focus(), []);
  return (
    <>
      <p className="body">{t("betaShareNeeds").replace("{days}", String(FLOW_SHARE_DAYS))}</p>
      <div role="status">{stopped ? <p className="notice">{t("betaShareStopped")}</p> : null}</div>
      <div className="record-actions">
        <button
          ref={make}
          type="button"
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onMake();
          }}
        >
          {t(busy ? "betaShareMaking" : "betaShareMake")}
        </button>
      </div>
    </>
  );
}

function LiveLink({
  share,
  busy,
  onStop,
}: {
  readonly share: FlowShareView;
  readonly busy: boolean;
  readonly onStop: () => void;
}) {
  const { t } = useLanguage();
  const boxId = useId();
  const address = useRef<HTMLInputElement>(null);
  const [copy, setCopy] = useState<"copied" | "blocked" | null>(null);
  const box = fieldMarkup({ base: boxId, caption: t("betaShareLink"), width: "prose", drawn: {} });
  // The address the designer is at, because this repository is public and names
  // no host. Drawn only inside an open popup, so there is always a window.
  const url = `${window.location.origin}${flowSharePath(share.token)}`;

  useEffect(() => address.current?.focus(), []);

  async function copyAddress() {
    try {
      // Absent altogether on a plain http address, which throws here as well.
      await navigator.clipboard.writeText(url);
      setCopy("copied");
    } catch {
      address.current?.focus();
      address.current?.select();
      setCopy("blocked");
    }
  }

  return (
    <>
      <label className={box.className}>
        <span>{t("betaShareLink")}</span>
        <input
          ref={address}
          type="text"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          {...box.control}
        />
      </label>
      <p className="notice">{t("betaShareEnds").replace("{when}", share.endsAt)}</p>
      <div role="status">
        {copy === null ? null : (
          <p className="notice">{t(copy === "copied" ? "betaShareCopied" : "betaShareCopyBlocked")}</p>
        )}
      </div>
      <p className="notice">{t("betaShareStopSays")}</p>
      <div className="record-actions">
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          onClick={() => void copyAddress()}
        >
          {t("betaShareCopy")}
        </button>
        <button
          type="button"
          className={actionClass({ form: "labelled", prominence: "secondary", tone: "danger" })}
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onStop();
          }}
        >
          {t(busy ? "betaShareStopping" : "betaShareStop")}
        </button>
      </div>
    </>
  );
}
