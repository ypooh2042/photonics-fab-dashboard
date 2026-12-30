"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { actionClass } from "@/lib/beta/action-weight";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { FLOW_SHARE_DAYS, flowSharePath, type FlowShareView } from "@/lib/beta/flow-shares-link";
import DismissDialog from "../../DismissDialog";

/** What the popup knows about the link. `unread` is a question the server did not answer. */
type Known =
  | { readonly at: "reading" }
  | { readonly at: "unread"; readonly failure: PostFailure }
  | { readonly at: "read"; readonly share: FlowShareView | null };

type Note = "stopped" | "changed";
const NOTE_KEYS = { stopped: "betaShareStopped", changed: "betaShareChanged" } as const;

/**
 * 링크 공유, and the popup that makes a read-only link to this flow, copies it and
 * stops it.
 *
 * THE LINK IS WHAT THE SERVER ANSWERED AND NEVER WHAT THE PAGE WAS DRAWN WITH.
 * It may have run out, or been stopped or replaced in another tab, since then, so
 * every opening asks and shows no address until the answer is in. A press that
 * was refused or lost asks again too, because the popup can no longer tell what
 * is true. It does not ask before a copy: Safari refuses a copy that had to wait.
 *
 * Every command says which flow this page is showing, and a stop says which link,
 * so a tab left open cannot reach the ones made since. flow-shares.ts holds them
 * to it. FlowEditor keys this on the flow, so a popup never carries over to
 * another one.
 *
 * WHAT IS NOT SAVED YET GOES OUT FIRST, because the reader is shown the stored
 * flow. A box holding something the server will not store stays unsaved, and the
 * popup says the link does not show it.
 */
export default function FlowShare({
  chipId,
  createdAt,
  onBeforeAsk,
}: {
  readonly chipId: number;
  readonly createdAt: string;
  /** Saves what is waiting, and answers with whatever could not be saved. */
  readonly onBeforeAsk: () => Promise<readonly unknown[]>;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [known, setKnown] = useState<Known>({ at: "reading" });
  const [unsaved, setUnsaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  /** The opening whose answers are still wanted. Closing ends it too, so an older one asks nothing more and its answers are dropped. */
  const opening = useRef(0);
  /** A press still out. The next opening waits for it, or its read could come back older than the write. */
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  /** A press whose own answer did not say what became of it. The next read does. */
  const unsettled = useRef(false);

  const post = (command: { readonly type: "read" | "share" } | { readonly type: "stop"; readonly token: string }) =>
    postBeta<{ share: FlowShareView | null }>("/api/beta/flow-shares", { ...command, chipId, createdAt });

  async function read() {
    const answer = await post({ type: "read" });
    if (answer.ok && unsettled.current) {
      unsettled.current = false;
      router.refresh();
    }
    return answer;
  }

  async function ask() {
    const mine = ++opening.current;
    setOpen(true);
    setKnown({ at: "reading" });
    setUnsaved(false);
    setBusy(false);
    setFailure(null);
    setNote(null);
    const left = await onBeforeAsk();
    await writing.current;
    if (mine !== opening.current) return;
    const answer = await read();
    if (mine !== opening.current) return;
    setUnsaved(left.length > 0);
    setKnown(answer.ok ? { at: "read", share: answer.data.share } : { at: "unread", failure: answer.failure });
  }

  async function send(command: { readonly type: "share" } | { readonly type: "stop"; readonly token: string }) {
    const mine = opening.current;
    setBusy(true);
    setFailure(null);
    setNote(null);
    const sent = post(command);
    writing.current = sent;
    const wrote = await sent;
    // A refresh, so 내 공정 does not come back out of the browser's cache with the
    // old mark. Not before the server has answered something: on a dead network
    // Next turns a refresh into a full page load, and the page would be lost.
    if (wrote.ok) router.refresh();
    else unsettled.current = true;
    if (mine !== opening.current) return;
    const now = wrote.ok ? wrote : await read();
    if (mine !== opening.current) return;
    setBusy(false);
    if (!now.ok) {
      setKnown({ at: "unread", failure: now.failure });
      return;
    }
    const { share } = now.data;
    setKnown({ at: "read", share });
    if (command.type === "stop" && share === null) setNote("stopped");
    else if (command.type === "stop" && share?.token !== command.token) setNote("changed");
    else if (!wrote.ok && !(command.type === "share" && share !== null)) setFailure(wrote.failure);
  }

  function close() {
    opening.current += 1;
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
        aria-haspopup="dialog"
        onClick={() => void ask()}
      >
        {t("betaShareOpen")}
      </button>
      <DismissDialog closeInHeading open={open} heading={t("betaShareHeading")} onClose={close}>
        <p className="meta">{t("betaShareScope")}</p>
        {unsaved ? <p className="notice notice-warn">{t("betaShareUnsaved")}</p> : null}
        <div role="status">
          {known.at === "reading" ? <p className="notice">{t("betaShareReading")}</p> : null}
          {note === null ? null : <p className="notice">{t(NOTE_KEYS[note])}</p>}
        </div>
        {known.at === "unread" ? <Unread failure={known.failure} onAgain={() => void ask()} /> : null}
        {known.at !== "read" ? null : known.share === null ? (
          <MakeLink busy={busy} onMake={() => void send({ type: "share" })} />
        ) : (
          <LiveLink
            key={known.share.token}
            share={known.share}
            busy={busy}
            onStop={(token) => void send({ type: "stop", token })}
          />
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

/* Each part takes the focus as it arrives, because the press that brought it is
   on a button that has just gone. */

function Unread({ failure, onAgain }: { readonly failure: PostFailure; readonly onAgain: () => void }) {
  const { t } = useLanguage();
  const again = useRef<HTMLButtonElement>(null);
  useEffect(() => again.current?.focus(), []);
  return (
    <>
      <p className="notice notice-error" role="alert">
        {t(failure.key)}
      </p>
      <div className="record-actions">
        <button
          ref={again}
          type="button"
          className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
          onClick={onAgain}
        >
          {t("betaShareReadAgain")}
        </button>
      </div>
    </>
  );
}

function MakeLink({
  busy,
  onMake,
}: {
  readonly busy: boolean;
  readonly onMake: () => void;
}) {
  const { t } = useLanguage();
  const make = useRef<HTMLButtonElement>(null);
  useEffect(() => make.current?.focus(), []);
  return (
    <>
      <p className="caption-strong">{t("betaShareNeeds").replace("{days}", String(FLOW_SHARE_DAYS))}</p>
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
  readonly onStop: (token: string) => void;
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
      <p className="caption-strong">{t("betaShareEnds").replace("{when}", share.endsAt)}</p>
      <div role="status">
        {copy === null ? null : (
          <p className="notice">{t(copy === "copied" ? "betaShareCopied" : "betaShareCopyBlocked")}</p>
        )}
      </div>
      <p className="meta">{t("betaShareStopSays")}</p>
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
            if (!busy) onStop(share.token);
          }}
        >
          {t(busy ? "betaShareStopping" : "betaShareStop")}
        </button>
      </div>
    </>
  );
}
