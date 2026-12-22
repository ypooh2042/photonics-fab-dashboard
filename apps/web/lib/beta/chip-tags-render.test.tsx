import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/components/LanguageContext";
import TagPill from "@/app/(beta)/TagPill";
import ChipTags, { TagEditor } from "@/app/(beta)/chips/[id]/ChipTags";

/** A flow's tags as pills and the chip page's tag popup, read off rendered markup. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));

function documentOf(element: ReactElement): Document {
  const html = renderToStaticMarkup(<LanguageProvider initialLang="ko">{element}</LanguageProvider>);
  return new JSDOM(`<!doctype html><body>${html}</body>`).window.document;
}

function textOf(node: Element | null | undefined): string {
  return node?.textContent?.replaceAll(" ", " ").trim() ?? "";
}

describe("a tag pill", () => {
  it("reads # and the tag a non-breaking space apart, in the rounded-rectangle chip", () => {
    const pill = documentOf(<TagPill tag="Ring Bus" />).querySelector(".layer-chip");
    expect(pill?.tagName).toBe("SPAN");
    expect(textOf(pill)).toBe("#\u00a0Ring Bus");
  });
});

describe("the chip page's tags", () => {
  it("shows each tag as a pill, then a +태그추가 button that opens a dialog", () => {
    const document = documentOf(<ChipTags chipId={3} tags={["Ring Bus", "grating"]} offered={["Ring Bus", "grating"]} />);
    expect([...document.querySelectorAll(".layer-chip")].map((pill) => textOf(pill))).toEqual([
      "#\u00a0Ring Bus",
      "#\u00a0grating",
    ]);
    const button = document.querySelector("button");
    expect(textOf(button)).toBe("+태그추가");
    expect(button?.getAttribute("aria-haspopup")).toBe("dialog");
    expect([...(button?.classList ?? [])]).toEqual(["button-pearl-capsule", "capsule-small"]);
  });

  it("shows no pill on an untagged flow, only the button", () => {
    const document = documentOf(<ChipTags chipId={3} tags={[]} offered={[]} />);
    expect(document.querySelectorAll(".layer-chip")).toHaveLength(0);
    expect(textOf(document.querySelector("button"))).toBe("+태그추가");
  });

  it("opens on the current tags, each with a remove named for it, a 태그 box and the add, save and cancel", () => {
    const document = documentOf(
      <TagEditor
        draft={["Ring Bus", "grating"]}
        typed="tap"
        offered={["grating", "Ring Bus", "taper"]}
        busy={false}
        failure={null}
        onTyped={() => {}}
        onAdd={() => {}}
        onRemove={() => {}}
      />,
    );
    expect([...document.querySelectorAll(".layer-chip")].map((pill) => textOf(pill))).toEqual([
      "#\u00a0Ring Bus",
      "#\u00a0grating",
    ]);
    const input = document.querySelector<HTMLInputElement>('input[name="tag"]');
    expect(input?.value).toBe("tap");
    expect(input?.maxLength).toBe(40);
    const list = document.getElementById(input?.getAttribute("list") ?? "");
    expect([...(list?.querySelectorAll("option") ?? [])].map((option) => option.getAttribute("value"))).toEqual([
      "taper",
    ]);
    expect(
      [...document.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? textOf(button)),
    ).toEqual(["#Ring Bus · 태그 빼기", "#grating · 태그 빼기", "추가"]);
  });

  it("says a refusal under the box", () => {
    const document = documentOf(
      <TagEditor
        draft={[]}
        typed=""
        offered={[]}
        busy={false}
        failure={{ key: "betaErrInvalidInput" }}
        onTyped={() => {}}
        onAdd={() => {}}
        onRemove={() => {}}
      />,
    );
    expect(document.querySelector(".notice-error")).not.toBeNull();
  });
});
