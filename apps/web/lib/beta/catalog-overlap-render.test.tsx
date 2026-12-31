import { JSDOM } from "jsdom";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CatalogSection from "@/app/(beta)/admin/catalog/CatalogSection";
import { LanguageProvider } from "@/components/LanguageContext";
import type { ManagedOption } from "./step-catalog";
import { catalogOptionIdSchema, type CatalogKey } from "./step-registry";

/**
 * The form after the server refused it for somebody else's change.
 *
 * The refusal refreshes the list, so new props arrive under an open form. What
 * is held here is that the form does not take the new state from them: its next
 * save is still about the entry as the reader opened it, and is refused again.
 */

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const CHANGED = "그 사이 다른 사람이 이 항목을 고치거나 지워서 반영하지 않았습니다.";
const LIST = "레지스트 및 기타 보호제";

const resist = (label: string, version: string, more: Partial<ManagedOption> = {}): ManagedOption => ({
  id: catalogOptionIdSchema.parse(7),
  catalogKey: "resist",
  label,
  labelEn: null,
  details: {},
  pairedResistIds: [],
  spinCurve: null,
  imageFileId: null,
  retiredAt: null,
  createdAt: "2026-03-01 00:00:00",
  version,
  ...more,
});

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly version: unknown;
  readonly resistIds?: unknown;
  readonly details?: unknown;
}

let root: Root;
let page: Document;
let view: JSDOM["window"];
let sent: Sent[];
/** What the server holds, which is what a request's version is compared with and what a refresh shows. */
let stored: readonly ManagedOption[];
let forced: (string | null)[] = [];

const drawAs = (
  catalogKey: CatalogKey,
  options: readonly ManagedOption[],
  resists: readonly ManagedOption[] = [],
  offered: Readonly<Record<string, readonly ManagedOption[]>> = {},
) =>
  act(async () =>
    root.render(
      <LanguageProvider initialLang="ko">
        <CatalogSection catalogKey={catalogKey} options={options} resists={resists} masks={resists} offered={offered} named={[]} />
      </LanguageProvider>,
    ),
  );
const draw = (options: readonly ManagedOption[]) => drawAs("resist", options);
/** Answers the next requests with these refusals, in order, before the server's own rule applies again. The ids after a code are the picks it names. */
const refuseNext = (...codes: (string | null)[]) => {
  forced = codes;
};
const pickImage = async () => {
  const picker = page.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(picker, "files", { value: [new File(["x"], "curve.png", { type: "image/png" })] });
  await act(async () => picker.dispatchEvent(new view.Event("change", { bubbles: true })));
};
const notices = () => [...page.querySelectorAll(".notice")].map((notice) => notice.textContent);
const control = (name: string) => page.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`);
const press = (name: string) => act(async () => control(name)!.click());
const nameBox = () => page.querySelector<HTMLInputElement>('input[name="renameLabel"]');
const type = (text: string) =>
  act(async () => {
    const box = nameBox()!;
    Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new view.Event("input", { bubbles: true }));
  });
const save = () =>
  act(async () => {
    page.querySelector("form")!.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true }));
  });

beforeEach(async () => {
  view = new JSDOM("<!doctype html><body><div id=root></div></body>", { url: "http://localhost/" }).window;
  page = view.document;
  vi.stubGlobal("window", view);
  vi.stubGlobal("document", page);
  vi.stubGlobal("HTMLElement", view.HTMLElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  sent = [];
  forced = [];
  router.refresh.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init: RequestInit) => {
      const body = init.body instanceof FormData ? null : (JSON.parse(String(init.body)) as Sent);
      const version = body === null ? (init.body as FormData).get("version") : body.version;
      sent.push({ method: init.method!, path, version, resistIds: body?.resistIds, details: body?.details });
      const refusal = forced.shift() ?? null;
      if (refusal !== null) {
        const [code, ...ids] = refusal.split(" ");
        return new Response(JSON.stringify({ error: { code, optionIds: ids.map(Number) } }), { status: 409 });
      }
      const held = stored.find((option) => path.includes(`/catalog/${option.id}`));
      return held !== undefined && held.version === version
        ? new Response(JSON.stringify({ option: { ...held, version: "after-own-save" }, outcome: { kind: "erased", unpaired: [], stranded: [] } }))
        : new Response(JSON.stringify({ error: { code: "catalog_entry_changed" } }), { status: 409 });
    }),
  );
  // React checks for input event support when the client module loads.
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.getElementById("root")!);
  stored = [resist("R1", "v1")];
  await draw(stored);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("keeps what was typed, and refuses it again after the new list arrived", async () => {
  await press(`${LIST} · R1 · 항목 수정`);
  await type("mine");
  stored = [resist("theirs", "v2")];
  await save();
  expect(page.querySelector("form")!.textContent).toContain(CHANGED);
  expect(router.refresh).toHaveBeenCalledOnce();

  await draw(stored);
  expect(nameBox()!.value).toBe("mine");
  await save();
  expect(sent.map(({ method, version }) => [method, version])).toEqual([["PATCH", "v1"], ["PATCH", "v1"]]);
  expect(page.querySelector("form")!.textContent).toContain(CHANGED);
});

it("saves once the form is closed and opened on what they wrote", async () => {
  await press(`${LIST} · R1 · 항목 수정`);
  stored = [resist("theirs", "v2")];
  await save();
  await draw(stored);
  await press(`${LIST} · R1 · 취소`);
  await press(`${LIST} · theirs · 항목 수정`);
  expect(nameBox()!.value).toBe("theirs");
  await save();
  expect(sent.at(-1)!.version).toBe("v2");
  expect(page.querySelector("form")).toBeNull();
});

it.each([
  ["erased", []],
  ["erased and another registered", [resist("another", "v9", { id: catalogOptionIdSchema.parse(8) })]],
])("keeps the form on screen when the entry was %s", async (_what, left) => {
  await press(`${LIST} · R1 · 항목 수정`);
  await type("mine");
  stored = left;
  await save();
  await draw(stored);
  expect(nameBox()!.value).toBe("mine");
  expect(page.querySelector("form")!.textContent).toContain(CHANGED);
  await save();
  expect(sent.at(-1)!.version).toBe("v1");
  await press(`${LIST} · R1 · 취소`);
  expect(page.querySelectorAll(".record-nested")).toHaveLength(left.length);
});

it("keeps a delete about the entry as it was when the can was pressed", async () => {
  await press(`${LIST} · R1 · 삭제`);
  stored = [resist("theirs", "v2")];
  await draw(stored);
  await press(`${LIST} · R1 · 삭제 확인`);
  await draw(stored);
  await press(`${LIST} · R1 · 삭제 확인`);
  expect(sent.map(({ method, version }) => [method, version])).toEqual([["DELETE", "v1"], ["DELETE", "v1"]]);
  expect(page.body.textContent).toContain(CHANGED);
});

it("sends the picture with the state its own save left", async () => {
  await press(`${LIST} · R1 · 항목 수정`);
  await pickImage();
  await save();
  expect(sent.map(({ method, version }) => [method, version])).toEqual([["PATCH", "v1"], ["POST", "after-own-save"]]);
});

it("does not open a form over the old list while the new one is on its way", async () => {
  let arrive = () => {};
  router.refresh.mockImplementation(() => new Promise<void>((resolve) => (arrive = resolve)));
  await press(`${LIST} · R1 · 항목 수정`);
  await save();
  expect([control(`${LIST} · R1 · 항목 수정`)!.disabled, control(`${LIST} · R1 · 삭제`)!.disabled]).toEqual([true, true]);
  await act(async () => arrive());
  expect(control(`${LIST} · R1 · 항목 수정`)!.disabled).toBe(false);
});

it("says one thing when the entry saved and only its picture met somebody else's change", async () => {
  await press(`${LIST} · R1 · 항목 수정`);
  await pickImage();
  refuseNext(null, "catalog_entry_changed");
  await save();
  expect(page.querySelector("form")).toBeNull();
  expect(notices()).toEqual([
    "항목은 저장했지만, 그 사이 다른 사람이 이 항목을 바꿔서 이미지는 올리지 않았습니다. 지금 내용을 확인한 뒤 다시 올려주세요.",
  ]);
  expect(router.refresh).toHaveBeenCalled();
});

it("still gives the server's reason when the picture itself was the problem", async () => {
  await press(`${LIST} · R1 · 항목 수정`);
  await pickImage();
  refuseNext(null, "catalog_image_unreadable");
  await save();
  expect(notices()).toHaveLength(2);
  expect(notices()[0]).toContain("이미지를 읽을 수 없습니다.");
});

it("shows a refusal in the form that asked and not in the other open one", async () => {
  await press(`${LIST} · 추가`);
  await press(`${LIST} · R1 · 항목 수정`);
  const [pen, adding] = [...page.querySelectorAll("form")];
  refuseNext("catalog_option_exists");
  await save();
  expect([pen!.querySelectorAll(".notice").length, adding!.querySelectorAll(".notice").length]).toEqual([1, 0]);
  refuseNext("catalog_option_exists");
  await act(async () => {
    adding!.dispatchEvent(new view.Event("submit", { bubbles: true, cancelable: true }));
  });
  expect([pen!.querySelectorAll(".notice").length, adding!.querySelectorAll(".notice").length]).toEqual([0, 1]);
  expect(notices()).toHaveLength(1);
});

const PAIR_NONE = "아직 짝을 정하지 않아, 모든 레지스트에서 고를 수 있습니다.";
const PAIR_KEPT = "목록에서 내려간 레지스트와의 짝";
const at = (id: number, label: string) => resist(label, `r${id}`, { id: catalogOptionIdSchema.parse(id) });
const developer = (...paired: number[]) =>
  resist("D1", "v1", { catalogKey: "developer", pairedResistIds: paired.map((id) => catalogOptionIdSchema.parse(id)) });
const tick = (id: number) =>
  act(async () => page.querySelector<HTMLInputElement>(`input[name="resist_${id}"]`)!.click());
/** The pen on a developer, with these ticks pressed over the list as it stood. */
async function openPairing(paired: readonly number[], resists: readonly ManagedOption[], ...ticks: number[]) {
  stored = [developer(...paired)];
  await drawAs("developer", stored, resists);
  await press("현상액 · D1 · 항목 수정");
  for (const id of ticks) await tick(id);
}
const form = () => page.querySelector("form")!.textContent;

it.each([
  ["another resist is left", [at(30, "OldMatch")]],
  ["no resist is left", []],
])("sends a tick whose resist left with a list some other save brought, when %s", async (_what, left) => {
  await openPairing([30], [at(30, "OldMatch"), at(31, "NewMatch")], 30, 31);
  // Another section saved and the page was read again before this form was ever sent.
  await drawAs("developer", stored, left);
  expect(form()).toContain(`${PAIR_KEPT} 1`);
  expect(form()).not.toContain(PAIR_NONE);

  refuseNext("catalog_choice_unlisted 31");
  await save();
  expect(sent.at(-1)!.resistIds).toEqual([31]);
  expect(notices()[0]).toContain("목록에서 빠져");
  expect(form()).not.toContain(PAIR_KEPT);
  expect(form()).toContain(PAIR_NONE);
  await save();
  expect(sent.at(-1)!.resistIds).toEqual([]);
});

it("lets go of every resist the refusal names and keeps the rest, the archived one it had included", async () => {
  await openPairing([90], [at(20, "Stays"), at(21, "Goes"), at(22, "Goes too")], 20, 21, 22);
  refuseNext("catalog_choice_unlisted 21 22");
  await save();
  expect(sent.at(-1)!.resistIds).toEqual([90, 20, 21, 22]);
  expect(router.refresh).toHaveBeenCalled();
  await drawAs("developer", stored, [at(20, "Stays")]);
  expect(form()).toContain(`${PAIR_KEPT} 1`);
  await save();
  expect(sent.at(-1)!.resistIds).toEqual([90, 20]);
});

const listed = (optionId: number) => ({ kind: "listed", optionId });
it.each<[CatalogKey, Record<string, unknown>]>([
  ["photo_recipe", { resist: listed(21), developer: listed(22) }],
  ["cleaning_recipe", { stages: [{ cleaning_chemistry: listed(21), durationMin: 5 }] }],
  ["etch_chemistry", { selectivities: [{ resist: listed(21), ratio: 2 }] }],
])("sends every other box of a %s as picked, though the list no longer has it", async (catalogKey, details) => {
  stored = [resist("P1", "v1", { catalogKey, details })];
  const options = [at(21, "Goes"), at(22, "Goes too")];
  const all = { resist: options, developer: options, cleaning_chemistry: options };
  await drawAs(catalogKey, stored, options, all);
  await act(async () => page.querySelector<HTMLButtonElement>('[aria-label$="항목 수정"]')!.click());
  await drawAs(catalogKey, stored, [], {});
  await save();
  expect(sent.at(-1)!.details).toEqual(details);
});

it("draws no picture link on a row kept only for its open form", async () => {
  const link = () => [...page.querySelectorAll("button.text-link")].map((button) => button.textContent);
  stored = [resist("R1", "v1", { imageFileId: 3 })];
  await draw(stored);
  await press(`${LIST} · R1 · 항목 수정`);
  expect(link()).toEqual(["스핀 커브 사진"]);
  await draw([]);
  expect([nameBox()!.value, link()]).toEqual(["R1", []]);
});
