"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageContext";
import { ChevronLeftIcon } from "../../glyphs";
import { PasswordRevealButton, usePasswordReveal } from "../../PasswordReveal";
import type { AccountSummary } from "@/lib/beta/accounts";
import { postBeta, type PostFailure } from "@/lib/beta/client";
import { actionClass } from "@/lib/beta/action-weight";
import { RECORD, RECORD_CONTROLS, RECORD_FACTS, RECORD_NAME } from "@/lib/beta/record-shape";
import { OFFERED_ACTIONS, ROW_ACTION, type StatusCommandType } from "@/lib/beta/admin-row-actions";
import { deleteConfirmPhrase } from "@/lib/beta/confirm-phrase";
import { FACT_SEPARATOR, factRun } from "@/lib/beta/fact-run";
import type { MachineDesignation, RosterEntry } from "@/lib/beta/equipment-designation";
import { formatLabTime } from "@/lib/beta/lab-time";
import { displayNameFor } from "@/lib/beta/person-name";
import { STEP_TYPE_RULES, type SlotStepType } from "@/lib/beta/slot-step-types";
import type { DictKey } from "@/lib/i18n";
import type { AccountNames } from "./account-names";

const STATUS_KEY: Readonly<Record<AccountSummary["status"], DictKey>> = {
  pending: "betaAdminStatusPending",
  active: "betaAdminStatusActive",
  suspended: "betaAdminStatusSuspended",
  reset_required: "betaAdminStatusResetRequired",
  deleted: "betaAdminStatusDeleted",
};

/** A command waiting on the line of text the admin is typing for it. */
type Prompted = {
  readonly command: StatusCommandType;
  readonly value: string;
  readonly revealed: boolean;
};

type TypedField = "note" | "temporaryPassword" | "confirmPhrase";

/** Which field of the command the typed line becomes, and the box's `name`. */
const TYPED_FIELD: Readonly<Record<StatusCommandType, TypedField>> = {
  approve: "note",
  decline: "note",
  suspend: "note",
  reactivate: "note",
  reset_password: "temporaryPassword",
  delete: "confirmPhrase",
};

/** What the box is called to somebody who cannot see which row it is in. */
const FIELD_LABEL: Readonly<Record<TypedField, DictKey>> = {
  note: "betaAdminReasonField",
  temporaryPassword: "betaFieldPassword",
  confirmPhrase: "betaAdminPhraseField",
};

function bodyFor(command: StatusCommandType, typed: string): Record<string, unknown> {
  const field = TYPED_FIELD[command];
  // A blank reason is no reason, and the command takes it as absent rather than
  // showing that person an empty line where an explanation should be.
  return { type: command, [field]: field === "note" ? typed.trim() || undefined : typed };
}

export default function AccountRow({
  account,
  names,
  isSelf,
  designations,
}: {
  account: AccountSummary;
  /** Control labels and any login ID needed to distinguish namesakes. */
  names: AccountNames;
  isSelf: boolean;
  /**
   * What this row can do about each machine, which the page works out once over
   * the whole roster. A row cannot answer it from `account` alone: whether CVD
   * is free is a fact about everybody, and handing every row the whole listing
   * to find out would be the page's own read arriving seven times.
   */
  designations: readonly MachineDesignation[];
}) {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [prompted, setPrompted] = useState<Prompted | null>(null);
  const [failure, setFailure] = useState<PostFailure | null>(null);
  const [unchanged, setUnchanged] = useState(false);
  /** Whether the row's 장비 담당 run is open. Shut on every load, like the surface's other two. */
  const [designating, setDesignating] = useState(false);

  const offered = OFFERED_ACTIONS[account.status];
  // The self-target guard means the admin can never move their own status, so
  // the capability is the only thing their own row has to offer.
  const commands = isSelf ? [] : offered.commands;
  // Split on the tone the action table already carries, so a destructive action
  // never sits between two routine ones and a future one lands last by itself.
  const routine = commands.filter((command) => ROW_ACTION[command].weight.tone !== "danger");
  const destructive = commands.filter((command) => ROW_ACTION[command].weight.tone === "danger");
  const prompt = prompted ? ROW_ACTION[prompted.command].prompt : null;
  const takesPassword = prompt?.kind === "text" && prompt.secret;
  const { inputRef, toggle: toggleReveal } = usePasswordReveal(prompted?.revealed ?? false, () => {
    if (prompted) setPrompted({ ...prompted, revealed: !prompted.revealed });
  });
  const name = displayNameFor(account, lang);
  /**
   * What every control on this row is called, as one function so the row cannot
   * come to spell its own grammar two ways.
   *
   * D162/D215. The lifecycle verbs were drawn bare, so `중지`,
   * `임시 비밀번호 발급`, the slot-operator toggle and `삭제` each answered to
   * one control per account on the page, and a role query by name takes the
   * first match: every tool that presses a name pressed the first row, and a
   * reader hearing `중지` was not told whose account stops. The disclosure and
   * the 담당 toggles below already led with the person, which is the
   * `<name> · <verb>` grammar the layout shelf, the slot cards and the catalog
   * rows all write, so this is the roster joining it rather than a new rule.
   *
   * THE DISPLAY NAME, AND THE LOGIN ID ONLY WHERE TWO ACCOUNTS SHARE ONE, though
   * the name line above always spends both. `lib/beta/unique-names.ts` is this
   * surface's answer to a list whose own facts repeat, and its rule is that a
   * fact in every name is noise in every name. That cannot be settled from
   * inside a row, so the page settles it and hands down both languages;
   * account-names.ts says why both. This was D277, and a row naming itself from
   * `account` alone is how pressing `김하나 · 삭제` came to retire the other one.
   */
  const { label, login } = names[lang];
  const named = (verb: string) => `${label} · ${verb}`;
  /** The same for what an open question draws, which says the command too: a box, its eye and two answers. */
  const namedFor = (command: StatusCommandType) => (part: string) =>
    named(`${t(ROW_ACTION[command].label)} · ${part}`);
  /**
   * The machines this row cannot take, grouped by whoever holds them.
   *
   * GROUPED, BECAUSE ONE FLAT RUN SAID D113 BACK TO ME. Written as one line per
   * machine joined on the middle dot, two held machines read
   * `CVD · 담당자 장비담당 · 다이싱 · 담당자 장비담당`, which is four fragments
   * on one separator and no way to tell which two belong together. That is the
   * exact complaint this unit is fixing on the slot card, arriving on the
   * roster by my own hand. Grouped, the comma separates machines and the dot
   * separates them from the person: `CVD, 다이싱 · 담당자 장비담당`.
   *
   * By `userId` and never by the rendered name, for `slotPeopleOf`'s reason:
   * two people can share a display name and the name is language-dependent.
   * At most two groups exist, because only two machines take a sole 담당자.
   */
  const heldBy: { by: RosterEntry; machines: SlotStepType[] }[] = [];
  for (const { stepType, offer } of designations) {
    if (offer.kind !== "held") continue;
    const group = heldBy.find((one) => one.by.userId === offer.by.userId);
    if (group) group.machines.push(stepType);
    else heldBy.push({ by: offer.by, machines: [stepType] });
  }
  // Shown, not enforced. The server accepts the phrase built from either stored
  // name in either language, so there is nothing to guess and nothing to
  // bypass, and the admin is shown the one for the name they are reading.
  const requiredPhrase = deleteConfirmPhrase(name, lang);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setFailure(null);
    setUnchanged(false);

    const result = await postBeta<{ changed: boolean }>(
      `/api/beta/admin/accounts/${account.userId}/command`,
      { ...body, expectedFrom: account.status },
    );

    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setPrompted(null);
    setUnchanged(!result.data.changed);
    router.refresh();
  }

  function start(command: StatusCommandType) {
    if (ROW_ACTION[command].prompt) {
      setPrompted({ command, value: "", revealed: false });
      return;
    }
    void send({ type: command });
  }

  return (
    <div className={RECORD}>
      <p className={RECORD_NAME}>{account.username ? `${name} (${account.username})` : name}</p>
      <p className={`${RECORD_FACTS} meta`}>
        {factRun([
          t(STATUS_KEY[account.status]),
          ...(account.isAdmin ? [t("betaAccountAdminBadge")] : []),
          ...(isSelf ? [t("betaAdminSelf")] : []),
        ])}
      </p>
      {prompted && prompt ? (
        <>
          {prompt.kind === "phrase" ? (
            <>
              <p className="notice notice-error">{t("betaAdminDeleteWarning")}</p>
              <p className="body">
                {/* The ID identifies the account but is never part of the text to type. */}
                {login ? (
                  <span className="meta">
                    {t("betaFieldUsername")} {login} <br />
                  </span>
                ) : null}
                <strong>{requiredPhrase}</strong>
              </p>
            </>
          ) : null}
          <div className="record-actions">
            <div className="field-control">
              <input
                ref={inputRef}
                name={TYPED_FIELD[prompted.command]}
                /* D279. There is no visible caption to point at, and without a
                   name the walk falls through to the placeholder, which every
                   armed row shares and the phrase box does not have. */
                aria-label={namedFor(prompted.command)(t(FIELD_LABEL[TYPED_FIELD[prompted.command]]))}
                type={takesPassword && !prompted.revealed ? "password" : "text"}
                value={prompted.value}
                autoComplete="off"
                maxLength={512}
                /* NO PLACEHOLDER ON THE PHRASE BOX. D20: it held the very
                   phrase printed in bold one line above, so a required box that
                   nobody had typed into looked like a box already filled in,
                   and the sentence the admin has to copy was on screen twice.
                   The bold line is the one that says it. */
                placeholder={prompt.kind === "text" ? t(prompt.placeholder) : undefined}
                onChange={(event) => setPrompted({ ...prompted, value: event.target.value })}
              />
              {takesPassword ? (
                <PasswordRevealButton
                  revealed={prompted.revealed}
                  onToggle={toggleReveal}
                  named={namedFor(prompted.command)}
                />
              ) : null}
            </div>
            {/* THE COMMAND IS IN THE ANSWER'S NAME AS WELL AS THE PERSON, which
                is the three-part grammar the catalog's own question already
                takes (`<catalog> · <entry> · 삭제 확인`). A row holds its own
                `prompted`, so two rows can stand armed at once, and measured at
                1440 with 이두리 · 중지 and 김하나 · 삭제 both open, `실행`
                answered two controls: `button.button-primary.action-danger` and
                `button.button-primary`. Every tool that presses a name presses
                the first, which there was the retirement rather than the
                suspend. Naming it after the command is also what the tone above
                already claims in colour. */}
            <button
              // The confirm inherits the command's tone, so the button that
              // actually retires an account is the one red thing in the row.
              className={actionClass({
                form: "labelled",
                prominence: "primary",
                tone: ROW_ACTION[prompted.command].weight.tone,
              })}
              type="button"
              disabled={busy}
              aria-label={namedFor(prompted.command)(t("betaAdminConfirm"))}
              onClick={() => void send(bodyFor(prompted.command, prompted.value))}
            >
              {busy ? t("betaWorking") : t("betaAdminConfirm")}
            </button>
            <button
              className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
              type="button"
              aria-label={namedFor(prompted.command)(t("betaAdminCancel"))}
              onClick={() => setPrompted(null)}
            >
              {t("betaAdminCancel")}
            </button>
          </div>
        </>
      ) : (
        <div className={RECORD_CONTROLS}>
          {routine.map((command) => (
            <button
              key={command}
              className={actionClass(ROW_ACTION[command].weight)}
              type="button"
              disabled={busy}
              aria-label={named(t(ROW_ACTION[command].label))}
              onClick={() => start(command)}
            >
              {t(ROW_ACTION[command].label)}
            </button>
          ))}
          {/* SECONDARY, AND IT WAS `quiet` UNTIL D124, WHICH ASKED FOR A FOURTH
              WEIGHT AND DID NOT NEED ONE. 공정 운영 권한 주기 and
              CVD · 담당 지정 stood 20px apart as the same pearl capsule at the
              same weight: one hands out the authority to open and edit a
              공정 슬롯 and one writes down a name and an e-mail address. The
              data layer went to real trouble to keep those apart, with a table of
              its own, `granted_by` against `named_by`, and a test that reads
              session.ts off disk to prove the capability never consults the
              other one, and the screen drew them as one kind of switch.

              The table already separated them and both call sites had asked for
              the wrong cell, and the separator is `secondary`'s own definition:
              "a real action, but not the one the screen is for". This screen is
              for the account lifecycle, which is 승인, 반려, 중지, 임시 비밀번호
              발급 and 삭제. The grant is not lifecycle at all. It hands out the
              authority to open and edit a 공정 슬롯, which is a different part
              of the system administered from here for convenience, and it is
              the one control on the row whose effect is somewhere else.

              A FREQUENCY ARGUMENT WOULD NOT HOLD AND WAS WRITTEN HERE FIRST. It
              said a grant appears once per row and a designation three times, so
              the grant is secondary. "Repeats once per row" is `quiet`'s own
              wording and it is true of 중지 and 임시 비밀번호 발급 as well, so
              cardinality separates nothing on this row. A second reader caught
              it. The design did not change; the reason for it did. */}
          {isSelf || offered.designationToggle ? (
            <button
              className={actionClass({ form: "labelled", prominence: "secondary", tone: "neutral" })}
              type="button"
              disabled={busy}
              aria-label={named(
                t(account.isSlotOperator ? "betaAdminRevokeSlotOperator" : "betaAdminGrantSlotOperator"),
              )}
              onClick={() => void send({ type: "set_slot_operator", granted: !account.isSlotOperator })}
            >
              {t(account.isSlotOperator ? "betaAdminRevokeSlotOperator" : "betaAdminGrantSlotOperator")}
            </button>
          ) : null}
          {destructive.map((command) => (
            <button
              key={command}
              className={actionClass(ROW_ACTION[command].weight)}
              type="button"
              disabled={busy}
              aria-label={named(t(ROW_ACTION[command].label))}
              onClick={() => start(command)}
            >
              {t(ROW_ACTION[command].label)}
            </button>
          ))}
        </div>
      )}
      {/* THREE FACTS THROUGH THE DECLARATION AND THE LAST ONE JOINED TO THEM,
          and the split is a measurement rather than a preference.

          The first three were being cut in half across the phone band: measured
          at 320 through 480 in both themes before this, `장비 담당 CVD` came back
          `lines: 2` at 400, `장비 담당 다이싱` at 360 and 400, and the operator
          word at 320. Each is about 90 to 106px against a 272px line at 320, so
          `unbroken` keeps every one of them whole and all three now read
          `lines: 1` at every width in both themes.

          THE LAST-LOGIN FACT IS 211px AND `unbroken` MADE IT WORSE, which is the
          thing to know before somebody tidies this into one call.
          `.beta-root` inherits `overflow-wrap: anywhere`, and Chromium fills a
          line greedily under it: a token is broken INSIDE even when the break
          opportunity in front of it would have moved the whole token to the next
          line. Measured at 320 on the admin's own row with the four facts in one
          `factRun`: `마지막 로그인 2026-11-27 13:28:37` started at x=124.3 with
          172px of line left, and the browser split it mid-glyph rather than
          taking the next line's full 272px, so the date itself came apart. That
          is a worse break than the space it replaced, and a date a reader can
          misread is worse than a line that ends early. So the fact keeps its own
          spaces and only the mark in front of it is the declaration's.

          `unbroken`'s precondition is therefore about the SLACK LEFT ON THE LINE
          and not about the line: fact-run.ts carries that correction.

          Only when there is something to say. A row reading 장비 담당 없음
          beside 공정 운영 권한 없음 would spend two of this line's four
          facts telling the reader what this account is not. */}
      <p className="meta">
        {factRun([
          account.email,
          t(account.isSlotOperator ? "betaAccountSlotOperatorYes" : "betaAccountSlotOperatorNo"),
          ...(account.equipment.length === 0
            ? []
            : [
                `${t("betaAdminEquipmentLabel")} ${account.equipment
                  .map((stepType) => t(STEP_TYPE_RULES[stepType].labelKey))
                  .join(", ")}`,
              ]),
        ])}
        {FACT_SEPARATOR}
        {`${t("betaAdminLastLogin")} ${account.lastLoginAt === null ? t("betaAdminNever") : formatLabTime(account.lastLoginAt)}`}
      </p>
      {/* AFTER THE FACTS AND NOT BETWEEN THEM AND THE NAME, which is where it
          first went and which read as a control wedged into the record's own
          prose. LayoutUsers puts its disclosure last on the card for the same
          reason: a record says what it is, and then offers what can be done
          to it.

          ONE CONTROL PER MACHINE, BEHIND ONE PRESS, WHICH IS WHAT D120 ASKED FOR
          AND COULD NOT NAME. An approved row offered 중지, 임시 비밀번호 발급,
          공정 운영 권한 주기, three `장비 · 담당 지정` toggles and 삭제, all on
          one line: seven controls, and at 1440 the run reached the right edge of
          the window. Nothing about the grammar count had moved, which is why the
          row's own measurement reports `shapeCount` unchanged. What had moved
          was the number of controls, and the way to shrink that is an expander
          the surface had never defined. It is defined now, so this is the first
          call site that is a disclosure because it wanted one rather than
          because it hand-rolled one.

          THE COUNT IS NOT ON THE SHUT CONTROL, which is the one place this
          departs from LayoutUsers.tsx. There a number is the answer the reader
          came for, 이게 어디 쓰이고 있나, and spending a press to learn there
          is nothing to see would be a waste. Here the state is already on the
          facts line directly above, in words and by machine, so a count on the
          toggle would be D123's defect arriving by a second route: 장비 담당 CVD
          said twice in one row. The toggle says there are designations in here,
          the facts say which, and the press is for changing them.

          D123 closes for the same reason and from the other side. The facts line
          said 장비 담당 CVD and the button right above it said CVD · 담당 해제,
          the same fact as a noun and as a verb, both at rest. The verbs are
          behind the press now, so at rest the row states the fact once.

          The words 장비 담당 are still on screen twice, once as this toggle's
          label and once as the facts line's own prefix, which is the test the
          paragraph above just used to refuse a count. A label naming what is
          behind a press and a fact line naming the state are not the same
          claim, so this is a repetition of two words rather than of a fact. It
          is the weakest part of this argument and it is written down.

          Both the toggle and its run are direct children of the row rather than
          members of `.record-controls`, and that is not cosmetic: a row's tracks
          belong to its list, so three toggles left inside the control run would
          size track 3 for every account on the page whether this disclosure were
          open or shut. design-system.css's `grid-column: 1 / -1` rule, which
          LayoutUsers already uses, is what takes the opened run out of that
          sizing. */}
      {/* AND NOT WHILE A QUESTION IS OPEN, which it was for one round and which
          a second reader caught. The row's whole discipline is that a question
          replaces the controls, and `.record-list > .record > .record-confirm` exists to keep
          the answer in one place. This block sat outside the ternary that
          enforces it, so a row arming 삭제 rendered the delete warning, the
          phrase to type, the box, the red confirm, 취소, and, if the run
          happened to be open, three live `set_equipment_owner` toggles under
          the warning. `prompted` is the same flag the controls above read. */}
      {(isSelf || offered.designationToggle) && !prompted ? (
        <>
          <button
            className={actionClass({ form: "disclosure" })}
            type="button"
            aria-label={named(t("betaAdminEquipmentLabel"))}
            aria-expanded={designating}
            onClick={() => setDesignating(!designating)}
          >
            <ChevronLeftIcon />
            {t("betaAdminEquipmentLabel")}
          </button>
          {designating ? (
            <div className="disclosure-run">
              {/* The person is in the accessible name because the equipment and
                  the verb are not enough to tell two rows apart, and a page
                  where two controls answer to one name is a page nothing can
                  drive. */}
              {/* D126. SIX OF SEVEN ROWS OFFERED `CVD · 담당 지정` AND EVERY
                  ONE OF THEM ANSWERED 409, because 0024 keeps CVD to one
                  담당자. The refusal said 기존 담당자를 먼저 해제하세요 and left
                  the admin reading seven rows of small grey facts to find who
                  that was. equipment-designation.ts holds the three arms and
                  says why a machine somebody else holds states a fact instead
                  of offering a dead control: the name is already on this page,
                  so neither the server nor a faded button has to carry it. */}
              {designations
                .filter(({ offer }) => offer.kind !== "held")
                .map(({ stepType, offer }) => {
                  const equipment = t(STEP_TYPE_RULES[stepType].labelKey);
                  const verb = t(
                    offer.kind === "clear"
                      ? "betaAdminEquipmentOwnerClear"
                      : "betaAdminEquipmentOwnerName",
                  );
                  return (
                    <button
                      key={stepType}
                      className={actionClass({ form: "labelled", prominence: "quiet", tone: "neutral" })}
                      type="button"
                      disabled={busy}
                      aria-label={named(`${equipment} · ${verb}`)}
                      onClick={() =>
                        void send({ type: "set_equipment_owner", stepType, named: offer.kind === "name" })
                      }
                    >
                      {factRun([equipment, verb])}
                    </button>
                  );
                })}
            </div>
          ) : null}
          {/* WHAT IS TAKEN, AS ONE SENTENCE UNDER THE RUN AND NOT AS LOOSE
              FRAGMENTS INSIDE IT.

              These were `<p class="meta">` children of `.disclosure-run` for a
              round, which put them in a flex row at an 8px gap between two
              30px capsules. A second reader read the result as one sentence:
              `CVD · 담당자 장비담당 다이싱 · 담당자 장비담당`, two facts with
              nothing between them but the gap the buttons use, and at 400px one
              of them orphaned onto a line of its own.

              They are not controls, so the control run is the wrong place for
              them. One line under it, joined by the separator this surface
              already spells a run of facts with, says the same thing as a
              sentence about the machines this row cannot take. */}
          {heldBy.map(({ by, machines }) => (
            <p className="meta" key={by.userId}>
              {/* D188. The label leads and the name follows it, which is this
                  surface's own grammar for a fact and is the only ordering
                  that says which half is the person. Trailing, the line read
                  `CVD, 다이싱 · 장비담당 담당 중`. i18n.ts carries the word.

                  `FACT_SEPARATOR` AND NOT `factRun`, BECAUSE THE SECOND FACT
                  CARRIES A PERSON'S DISPLAY NAME. `unbroken`'s precondition is
                  that a fact is short, and a display name is not bounded:
                  `long-owner-scene.sh` registers four of them at 27 characters
                  on purpose. Making this fact unbreakable would hand the line a
                  token wider than itself, which `.beta-root`'s
                  `overflow-wrap: anywhere` then breaks mid-glyph. The mark is
                  the half that is this unit's, and it is the half that moves. */}
              {`${machines
                .map((stepType) => t(STEP_TYPE_RULES[stepType].labelKey))
                .join(", ")}${FACT_SEPARATOR}${t("betaAdminEquipmentOwnerHeld")} ${displayNameFor(by, lang)}`}
            </p>
          ))}
        </>
      ) : null}
      {account.statusNote ? (
        <p className="meta">
          {t("betaPendingReasonLabel")} {account.statusNote}
        </p>
      ) : null}

      {failure ? <p className="notice notice-error">{t(failure.key)}</p> : null}
      {unchanged ? <p className="notice">{t("betaAdminNoChange")}</p> : null}
    </div>
  );
}
