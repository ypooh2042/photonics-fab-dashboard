import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, vi } from "vitest";
import FlowEditor, {
  type ChipLayoutView,
  type CommissionView,
  type StepView,
} from "@/app/(beta)/chips/[id]/FlowEditor";
import type { BookableSlotView } from "@/app/(beta)/chips/[id]/SlotPickerDialog";
import { LanguageProvider } from "@/components/LanguageContext";
import { translate, type DictKey } from "@/lib/i18n";
import type { BookingBlock } from "../booking-verdict";
import type { StepType } from "../step-registry";

/**
 * The flow editor, mounted in a document a test can press.
 *
 * Whole and not one panel at a time, so a test names a button the reader names
 * and goes on holding when the props between two components change. A test using
 * it mocks `next/navigation` itself, because vitest hoists that call per file.
 */

export const ko = (key: DictKey) => translate(key, "ko");

/** When every staged step was made, unless a test says otherwise. */
export const STEP_MADE_AT = "2026-01-05 01:00:00";

/** The same for a staged commission, a moment of its own so that neither passes for the other. */
export const BODY_MADE_AT = "2026-01-05 02:00:00";

export function stepOf(
  id: number,
  position: number,
  stepType: StepType,
  over: Partial<StepView> = {},
): StepView {
  return {
    id,
    position,
    commissionId: null,
    stepType,
    plannedParams: {},
    actualParams: null,
    done: false,
    materials: {},
    nestedMaterials: {},
    equipment: null,
    measuringEquipment: null,
    requestFile: null,
    note: null,
    createdAt: STEP_MADE_AT,
    booking: null,
    rehearsals: null,
    ...over,
  };
}

export function slotOf(id: number, over: Partial<BookableSlotView> = {}): BookableSlotView {
  return {
    id,
    flowStepType: "ebeam_litho",
    slotStepType: "ebeam_litho",
    takesCommission: true,
    stepTypeKey: "betaSlotsStepEbeamLitho",
    when: `day ${id}`,
    beamCurrentNa: null,
    rations: { kind: "unlimited" },
    operatorMemo: null,
    hasRequirements: false,
    owner: null,
    chipSquareMm: null,
    census: null,
    holdsThisChip: false,
    ...over,
  };
}

export interface Staged {
  readonly steps: readonly StepView[];
  readonly commissions?: readonly CommissionView[];
  readonly slots?: readonly BookableSlotView[];
  readonly layout?: ChipLayoutView;
  readonly openStepId?: number;
  /** What the booking gate answers with when a slot is chosen. */
  readonly blocks?: readonly BookingBlock[];
}

export interface FlowStage {
  readonly show: (staged: Staged) => void;
  readonly page: () => Document;
  /** The one button that says exactly this. */
  readonly button: (name: string) => HTMLButtonElement;
  readonly press: (target: string | HTMLElement) => Promise<void>;
  /** Opens the slot picker and settles on its first slot. */
  readonly pickFirstSlot: () => Promise<void>;
  /** The same press once a slot is held, whose button reads otherwise. */
  readonly pickFirstSlotAgain: () => Promise<void>;
  /** Runs this and lets everything it sets off finish. */
  readonly settle: (work?: () => void) => Promise<void>;
  /** Puts this text in the box of this name, as one keystroke would. */
  readonly type: (name: string, text: string) => Promise<void>;
  /**
   * Answers posts itself from here on, where the default answers every one as
   * accepted. Null leaves a body to the default.
   */
  readonly answerWith: (answer: Answer) => void;
  /** Every body posted so far, in order. */
  readonly posts: () => readonly Readonly<Record<string, unknown>>[];
  /** Closes the page, and answers how many saves it handed to the browser on the way out. */
  readonly leave: () => number;
}

export type Answer = (body: Readonly<Record<string, unknown>>) => Response | Promise<Response> | null;

/** The refusal defineRoute writes, as a page reads it. */
export const refusal = (code: string): Response => Response.json({ error: { code } }, { status: 409 });

/** Registers the document's setup and teardown for the file that calls it. */
export function flowStage(): FlowStage {
  let dom: JSDOM;
  let root: Root;
  let posted: Record<string, unknown>[];
  let blocks: readonly BookingBlock[];
  let answer: Answer;
  let beacons: number;

  beforeEach(() => {
    dom = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://lab.example/" });
    const view = dom.window;
    view.HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    view.HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute("open");
      this.dispatchEvent(new view.Event("close"));
    };
    posted = [];
    blocks = [];
    answer = () => null;
    vi.stubGlobal("window", view);
    vi.stubGlobal("document", view.document);
    vi.stubGlobal("HTMLElement", view.HTMLElement);
    // jsdom has none, and an editor taken down with an unsaved edit sends one.
    beacons = 0;
    vi.stubGlobal("navigator", {
      sendBeacon: () => {
        beacons += 1;
        return true;
      },
    });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posted = [...posted, body];
      const answered = answer(body);
      if (answered !== null) return answered;
      return Response.json(
        body.type === "preflight"
          ? {
              preflight: {
                slotId: body.slotId,
                subject: body.subject,
                coveredSteps: 1,
                hold: null,
                checks: [],
                warnings: [],
                blocks,
              },
            }
          : { step: null },
      );
    });
    root = createRoot(view.document.getElementById("root")!);
  });

  afterEach(() => {
    act(() => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  });

  const page = () => dom.window.document;

  function button(name: string): HTMLButtonElement {
    const found = [...page().querySelectorAll("button")].filter((one) => one.textContent === name);
    if (found.length !== 1) throw new Error(`${found.length} buttons say ${name}`);
    return found[0];
  }

  async function press(target: string | HTMLElement): Promise<void> {
    const pressed = typeof target === "string" ? button(target) : target;
    await act(async () => {
      pressed.focus();
      pressed.click();
    });
  }

  async function pickFrom(opener: string): Promise<void> {
    await press(opener);
    await press(page().querySelector<HTMLElement>(".slot-pick-row-name")!);
    await press(ko("betaBookPickDialogConfirm"));
  }

  return {
    page,
    button,
    press,
    posts: () => posted,
    leave() {
      dom.window.dispatchEvent(new dom.window.Event("pagehide"));
      return beacons;
    },
    answerWith(next) {
      answer = next;
    },
    async type(name, text) {
      const box = page().querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
      if (box === null) throw new Error(`no box is named ${name}`);
      await act(async () => {
        // The prototype's setter, because React's own on the element would hide the change from it.
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value")?.set?.call(box, text);
        box.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      });
    },
    pickFirstSlot: () => pickFrom(ko("betaBookPickOpen")),
    pickFirstSlotAgain: () => pickFrom(ko("betaBookPickAgain")),
    async settle(work = () => {}) {
      await act(async () => {
        work();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    },
    show(staged) {
      blocks = staged.blocks ?? [];
      act(() =>
        root.render(
          <LanguageProvider initialLang="ko">
            <FlowEditor
              measureClass=""
              chip={{
                id: 1,
                name: "chip",
                layout: staged.layout ?? { kind: "linked", id: 1, name: "a.gds" },
                ebeamMode: "commissioned",
                fixedChipSizeMm: null,
                closed: false,
                substrate: null,
                tags: [],
                tagsOffered: [],
                flowFinished: false,
                completionReview: { owed: [], fills: [], instruments: [] },
              }}
              steps={staged.steps}
              commissions={staged.commissions ?? []}
              offered={{}}
              namedDetails={[]}
              slots={staged.slots ?? []}
              layouts={[]}
              layoutLayers={[]}
              layoutPatternFileId={null}
              machines={{}}
              etchFits={[]}
              openStepId={staged.openStepId ?? null}
            />
          </LanguageProvider>,
        ),
      );
    },
  };
}
