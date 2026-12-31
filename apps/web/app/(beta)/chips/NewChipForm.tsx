"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { actionClass } from "@/lib/beta/action-weight";
import { hasBlankTypedChoice, type Choice } from "@/lib/beta/choice";
import { EBEAM_MODES, EBEAM_MODE_RULES, type EbeamMode } from "@/lib/beta/commissions";
import { fieldMarkup } from "@/lib/beta/field-markup";
import { z } from "zod";
import type { flowCommandSchema } from "@/lib/beta/flows";
import { FIELD_PACK } from "@/lib/beta/field-width";
import { pickableLabel, type LayoutAnalysisState } from "@/lib/beta/layout-analysis-state";
import AddButton from "../AddButton";
import ChoiceField, { type ChoiceOption } from "../ChoiceField";
import GuideButton from "../guide/GuideButton";
import FlowFileImport from "./FlowFileImport";

const createdChip = z.object({ chip: z.object({ id: z.number().int().positive() }) });

type Feedback =
  | { where: "list"; name: string; failure?: PostFailure }
  | { where: "form"; failure: PostFailure }
  | { where: "file"; name: string };

/**
 * Starts a chip. The layout box offers "no layout" first and defaults to it,
 * because that is the case the owner corrected us on: a designer running their
 * own process is bound by no slot's requirements and may have no GDS at all.
 *
 * THE E-BEAM QUESTION IS NOT ANOTHER FIELD IN THIS FORM, and it is not drawn
 * like one. It is the only answer on this page that changes what the flow
 * editor afterwards offers at all: one answer makes a commission available and
 * the other makes it unreachable. A `<select>` among the boxes would have put
 * the form's largest consequence in its smallest control, so it is two choices
 * stated side by side, where a reader sees both before they can pick either.
 * They used to carry a sentence each saying what picking one costs. 어차피
 * 만들어보면 금방 알어, so the names stand alone and the fieldset is what says
 * this is one question; the argument for the shape is unchanged by that.
 *
 * NO DEFAULT, DELIBERATELY, and the submit stays disabled until it is answered.
 * A pre-selected answer is this surface guessing again, which is the whole
 * defect the column exists to delete: the old behaviour guessed from whether a
 * GDS was attached, and a radio group that arrives pre-filled guesses from
 * whichever option somebody listed first. `명시적으로 물어봐야함` means the
 * designer says it, so there is nothing here to not notice.
 *
 * TWO ANSWERS NOW GATE THE SUBMIT AND NOT ONE. The substrate joined this form
 * at unit 154, and the same argument covers it: 기판 없는 칩은 없다 makes it
 * required, and nothing about that licenses the form to pick one. So the box
 * opens on 선택 안 함, drawn disabled by `offersBlankChoice`, and the button
 * waits. A default substrate would be worse than a default e-beam answer rather
 * than better, because every etch depth and selectivity the editor later judges
 * stands on it and a wrong one is quiet.
 *
 * THE PAGE'S OWN HEADING IS HERE, so a reader looking for it in page.tsx will
 * not find it there. The + that opens this form sits on the
 * listing's heading line, because adding to a list is not one of the list's own
 * row controls, and whether the form is open is this component's state.
 * page.tsx is a server component and cannot hold it. The alternative was
 * lifting that one boolean into a context. This is the argument the section
 * heading already carried, one level up: the only place that reads as the
 * list's action is beside the list's name.
 */
export interface LayoutChoice {
  readonly id: number;
  readonly name: string;
  /** A layout whose analysis is not ready is listed and cannot be chosen. */
  readonly analysis: LayoutAnalysisState;
}

export default function NewChipForm({
  layouts,
  substrates,
  empty = false,
}: {
  readonly empty?: boolean;
  readonly layouts: readonly LayoutChoice[];
  /** What the lab publishes under `substrate`, which the page reads because this component cannot query. */
  readonly substrates: readonly ChoiceOption[];
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const [pane, setPane] = useState<"form" | "file" | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const opening = useRef(0);
  const posting = useRef(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || !pane) return;
    if (!element.open) element.showModal();
    element.scrollTop = 0;
    nameInput.current?.focus();

    // A file dropped over the form or the backdrop must never replace this page.
    function preventOpen(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    }
    window.addEventListener("dragover", preventOpen);
    window.addEventListener("drop", preventOpen);
    return () => {
      window.removeEventListener("dragover", preventOpen);
      window.removeEventListener("drop", preventOpen);
    };
  }, [pane]);
  const [name, setName] = useState("");
  const [layoutId, setLayoutId] = useState("");
  /* The sentence under the layout box is a fact about the account rather than a
     rule, and it is drawn only when the account has nothing to offer, so the
     binding follows the sentence. lib/beta/field-markup.ts holds the decision,
     and the name box goes through the same call for its width so that neither
     box can get one half of its markup without the other. */
  const boxId = useId();
  const nameBox = fieldMarkup({
    base: `${boxId}-name`,
    caption: t("betaChipsFieldName"),
    width: "name",
    drawn: {},
  });
  const layoutBox = fieldMarkup({
    base: `${boxId}-layoutId`,
    caption: t("betaChipsFieldLayout"),
    width: "name",
    drawn: { hint: layouts.length === 0 },
  });
  // null until the designer answers. There is no third state and no default.
  const [ebeamMode, setEbeamMode] = useState<EbeamMode | null>(null);
  /**
   * undefined until the designer answers, exactly as ebeamMode above and for the
   * same argument: a pre-selected first substrate is this surface guessing what
   * somebody's chip is made of, and the box would then read as an answer nobody
   * gave. So the submit waits on this too.
   *
   * A Choice and not an id, so the typed arm reaches the command. ChoiceField
   * holds the three states inside this one value and keeps no flag of its own.
   */
  const [substrate, setSubstrate] = useState<Choice | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  // A box sitting on 기타 with nothing typed in it is a legal form state and not
  // a legal command, which lib/beta/choice.ts holds. Blocked here with the
  // sentence ChoiceField already draws under the box rather than sent for the
  // server to answer invalid_input.
  const unanswered = substrate === undefined || hasBlankTypedChoice([substrate]);

  // Closing before the answer cancels the jump, not the request. Once push
  // has started, closing the dialog cannot undo the navigation. Keep the
  // submit lock until the editor takes over in that case.
  async function create(
    command: Extract<z.input<typeof flowCommandSchema>, { type: "create_chip" | "create_chip_from_file" }>,
    refused: (error: PostFailure) => void | Promise<void>,
  ) {
    if (posting.current) return;
    const request = { opening: opening.current, type: command.type, name: command.name.trim() };
    posting.current = true;
    setBusy(true);
    setFeedback(null);
    let navigating = false;
    try {
      const result = await postBeta<unknown>("/api/beta/flows", command).catch(() => null);
      const parsed = result?.ok ? createdChip.safeParse(result.data) : null;
      const active = dialog.current?.open && request.opening === opening.current;
      if (parsed?.success) {
        // Refresh even after leaving the list so Back sees the new row.
        router.refresh();
        if (active) {
          router.push(`/chips/${parsed.data.chip.id}`);
          navigating = true;
        } else if (dialog.current) {
          if (request.type === "create_chip") {
            setName("");
            setLayoutId("");
            setEbeamMode(null);
            setSubstrate(undefined);
          }
          dialog.current.close();
          setFeedback({ where: "list", name: request.name });
        }
        return;
      }
      const failure: PostFailure = result && !result.ok ? result.failure : { key: "betaErrInternal" };
      if (active) {
        await refused(failure);
      } else if (!dialog.current?.open) {
        setFeedback({ where: "list", name: request.name, failure });
      } else if (request.type === "create_chip_from_file") {
        // The reopened manual form cannot recheck a discarded preview.
        setFeedback({ where: "file", name: request.name });
      } else {
        setFeedback({ where: "form", failure });
      }
    } finally {
      if (!navigating) {
        posting.current = false;
        setBusy(false);
      }
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ebeamMode === null || substrate === undefined || unanswered) return;
    await create({
      type: "create_chip",
      name,
      layoutId: layoutId === "" ? null : Number(layoutId),
      ebeamMode,
      substrate,
    }, (failure) => setFeedback({ where: "form", failure }));
  }

  const cancel = (
    <button
      type="button"
      className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
      onClick={() => dialog.current?.close()}
    >
      {t("cancel")}
    </button>
  );

  return (
    <>
      <div className="list-head" ref={heading}>
        <h1 className="display-md">{t("betaChipsHeading")}</h1>
        <AddButton
          subject={t("betaChipsNewHeading")}
          onPress={() => {
            opening.current += 1;
            setFeedback(null);
            setPane("form");
          }}
        />
        <GuideButton />
      </div>
      {!pane && feedback?.where === "list" ? (
        feedback.failure ? (
          <p className="notice notice-error" role="alert">
            {t("betaChipsCreateFailed").replace("{name}", () => feedback.name)} {t(feedback.failure.key)}
          </p>
        ) : (
          <p className="notice" role="status">{t("betaChipsCreated").replace("{name}", () => feedback.name)}</p>
        )
      ) : empty && !pane ? <p className="notice">{t("betaChipsEmpty")}</p> : null}
      <dialog
        ref={dialog}
        className="slot-pick-dialog flow-file-dialog"
        aria-labelledby={headingId}
        onClose={() => {
          setPane(null);
          heading.current?.querySelector("button")?.focus();
        }}
      >
        {pane === "file" ? (
          <FlowFileImport
            headingId={headingId}
            creating={busy}
            onCreate={create}
            onReturn={() => setPane("form")}
            cancel={cancel}
          />
        ) : pane === "form" ? (
          <>
            <div className="dialog-heading">
              <h2 className="tagline" id={headingId}>{t("betaChipsNewHeading")}</h2>
              <button
                type="button"
                className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
                disabled={busy}
                onClick={() => {
                  setFeedback(null);
                  setPane("file");
                }}
              >
                {t("betaFlowFileImport")}
              </button>
            </div>
            <form className={FIELD_PACK} onSubmit={submit}>
              <label className={nameBox.className}>
                <span>{t("betaChipsFieldName")}</span>
                <input
                  name="name"
                  ref={nameInput}
                  type="text"
                  maxLength={120}
                  required
                  readOnly={busy}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  {...nameBox.control}
                />
              </label>

              {/* ABOVE THE LAYOUT BOX AND NOT BELOW IT. The layout box carried the
                  consequence of this answer in a sentence under it, and under that
                  ordering the form stated the consequence forty pixels before it
                  asked the question that creates it. The sentence is gone and the
                  order it argued for is kept: the answer that decides what the
                  editor offers is asked before the box it decides for.

                  A fieldset and a legend rather than a label and a div, because this
                  is one question with two answers and that is what a screen reader
                  has to be told. The radios are real radios: one of them is
                  reachable by Tab, the pair by the arrow keys, and nothing here
                  reimplements either. */}
              <fieldset className="mode-ask">
                <legend className="body-strong">{t("betaChipsFieldEbeamMode")}</legend>
                <div className="mode-choices">
                  {EBEAM_MODES.map((mode) => (
                    <label className="mode-choice" key={mode} data-chosen={ebeamMode === mode}>
                      <input
                        name="ebeamMode"
                        type="radio"
                        value={mode}
                        required
                        disabled={busy}
                        checked={ebeamMode === mode}
                        onChange={() => setEbeamMode(mode)}
                      />
                      <span className="mode-name">{t(EBEAM_MODE_RULES[mode].labelKey)}</span>
                    </label>
                  ))}
                </div>
                {ebeamMode === null ? <p className="meta">{t("betaChipsModeUnanswered")}</p> : null}
              </fieldset>

              <label className={layoutBox.className}>
                <span>{t("betaChipsFieldLayout")}</span>
                <select
                  name="layoutId"
                  value={layoutId}
                  disabled={busy}
                  onChange={(event) => setLayoutId(event.target.value)}
                  {...layoutBox.control}
                >
                  <option value="">{t("betaChipsLayoutNone")}</option>
                  {layouts.map((layout) => (
                    <option key={layout.id} value={String(layout.id)} disabled={layout.analysis !== "ready"}>
                      {pickableLabel(layout.name, layout.analysis, t)}
                    </option>
                  ))}
                </select>
                {/* Kept because its first clause is a fact about this account: it
                    says why the box has nothing in it. Its second clause is a
                    lesson of the same genre as the five that went, and it is the
                    owner's call whether it goes too. With no sentence at all for
                    the other case the element goes with it, rather than reserving
                    a line of nothing under the box. */}
                {layouts.length === 0 ? (
                  <small id={layoutBox.id.hint}>{t("betaChipsNoLayoutAvailable")}</small>
                ) : null}
              </label>

              {/* THE SUBSTRATE IS ASKED HERE AND NOT IN THE PREP STEP, which is
                  unit 154 and 0046. It used to be a parameter of `chip_prep`, so a
                  flow with no prep step could not say what the chip was, and
                  deleting that step deleted it. It is what the piece of material
                  already is, every later judgement stands on it, and 기판 없는 칩은
                  없다, so it is asked once at the moment the chip starts existing
                  and `chipSubstrate` seeds the prep step's own box from it.

                  LAST AMONG THE BOXES AND NOT FIRST, although it is the one that
                  cannot be left blank. The order is what the designer knows in:
                  the name is theirs, the e-beam answer decides what the editor
                  offers, the layout is a file they may not have uploaded, and the
                  substrate is a fact about the piece in their hand. Putting the
                  required box first would also put the form's one hard block above
                  the answer that changes the form's shape.

                  `offersBlank={false}` is step-registry.ts's `offersBlankChoice`
                  for this catalog. It is not passed through that function here
                  because this box is not a step's materials box: this form holds no
                  step type and the catalog is written down one line above. */}
              <div className="substrate-choice">
                <ChoiceField
                  name="substrate"
                  label="betaCatalogSubstrate"
                  value={substrate}
                  options={substrates}
                  offersBlank={false}
                  editable
                  busy={busy}
                  onChange={setSubstrate}
                />
                {/* ChoiceField supplies its own hint when the typed answer is blank. */}
                {substrate === undefined ? <p className="meta">{t("betaChipsSubstrateUnanswered")}</p> : null}
              </div>

              {feedback && feedback.where !== "list" ? (
                <p className="notice notice-error" role="alert">
                  {feedback.where === "file"
                    ? t("betaChipsFileRetry").replace("{name}", () => feedback.name)
                    : t(feedback.failure.key)}
                </p>
              ) : null}

              <div className="record-actions">
                <button
                  className={actionClass({ form: "labelled", prominence: "primary", tone: "neutral" })}
                  type="submit"
                  disabled={busy || ebeamMode === null || unanswered}
                >
                  {t(busy ? "betaChipsCreating" : "betaChipsCreate")}
                </button>
                {cancel}
              </div>
            </form>
          </>
        ) : null}
      </dialog>
    </>
  );
}
