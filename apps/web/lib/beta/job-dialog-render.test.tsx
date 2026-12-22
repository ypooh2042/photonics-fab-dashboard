import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import { JobDialog } from "@/app/(beta)/loadings/JobList";
import { requireWindow } from "./cassette";
import type { Loading } from "./ebeam-jobs";

/**
 * THE POPUP THAT ADDS A JOB, AS IT OPENS.
 *
 * Marks are made and placed differently by different people, so a new Job's
 * mark boxes open empty rather than holding a template's figures, and 확인
 * waits until the two marks it needs are typed. Static markup, so no effect has
 * run and what is read is what the popup draws on its first paint.
 */

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

const WINDOW_B = requireWindow("piece2", "B");

/** Only what the add popup reads off a loading: its id and its windows. */
const LOADING = { id: 1, windows: [WINDOW_B], defaultWindow: WINDOW_B } as unknown as Loading;

function addPopup(): Document {
  return documentOf(
    <JobDialog
      open
      job={null}
      loading={LOADING}
      busy={false}
      onClose={() => undefined}
      run={async () => true}
    />,
  );
}

function boxNamed(doc: Document, caption: string): HTMLInputElement {
  const label = [...doc.querySelectorAll("label")].find((one) => one.textContent?.startsWith(caption));
  const input = label?.querySelector("input");
  if (!input) throw new Error(`no box captioned ${caption}`);
  return input;
}

describe("the popup that adds a Job", () => {
  it("opens with every mark box empty", () => {
    const doc = addPopup();
    for (const caption of ["P x(µm)", "P y(µm)", "Q x(µm)", "Q y(µm)"]) {
      expect(boxNamed(doc, caption).value, caption).toBe("");
    }
  });

  /* Nothing typed is not a refusal. The boxes open empty, so a notice saying
     the arm and width must be above zero would be the popup scolding a reader
     for a value nobody has entered; 확인 being held is the whole answer. */
  it("says nothing is wrong before anything is typed", () => {
    expect(addPopup().querySelector(".notice-error")).toBeNull();
  });

  it("holds 확인 back until the marks it needs are typed", () => {
    const doc = addPopup();
    const confirm = [...doc.querySelectorAll("button")].find((button) => button.textContent === "확인");
    expect(confirm?.getAttribute("aria-disabled")).toBe("true");
  });
});
