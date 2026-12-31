import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BetaLanguageToggle from "@/app/(beta)/BetaLanguageToggle";
import BetaAdminAccountsPage from "@/app/(beta)/admin/accounts/page";
import PasswordForm from "@/app/(beta)/password/PasswordForm";
import LoginForm from "@/app/(beta)/signin/LoginForm";
import SignupForm from "@/app/(beta)/signup/SignupForm";
import { LanguageProvider } from "@/components/LanguageContext";
import type { AccountSummary } from "./accounts";
import type { UserId, Username } from "./ids";

/**
 * D277, D278, D279: every control and every box on the roster says whose it is,
 * including where two accounts carry one display name.
 *
 * THE WHOLE PAGE IS RENDERED AND NOT ONE ROW, because the defect was never in a
 * row. Each row named itself correctly out of what it was handed, and two of
 * them read the same; only a list can be asked whether its names repeat.
 */

// Before react-dom loads, because its change plugin decides once, at import,
// whether a text box's `input` event exists, and without a DOM it never listens.
await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM("<!doctype html>");
  Object.assign(globalThis, { window, document: window.document });
});

const roster = vi.hoisted(() => ({ accounts: [] as readonly unknown[] }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));
vi.mock("@/lib/i18n-server", () => ({ getServerLang: async () => "ko" }));
vi.mock("@/lib/beta/session", () => ({ requireAdmin: async () => ({ userId: 1 }) }));
vi.mock("@/lib/beta/accounts", () => ({ listAccounts: () => roster.accounts }));

function account(id: number, username: string | null, names: readonly [string, string | null], more: Partial<AccountSummary> = {}): AccountSummary {
  return {
    userId: id as UserId,
    username: username as Username | null,
    displayName: names[0],
    displayNameEn: names[1],
    email: `u${id}@lab.example`,
    status: "active",
    statusNote: null,
    isAdmin: id === 1,
    isSlotOperator: false,
    equipment: [],
    createdAt: "2026-01-01 00:00:00",
    lastLoginAt: null,
    storageUsedBytes: 0,
    storageQuotaBytes: 1,
    ...more,
  };
}

const ADMIN = account(1, "office", ["관리자", null]);
const TWIN_A = account(2, "hana_one", ["김하나", "Kim Hana"]);
const TWIN_B = account(3, "hana_two", ["김하나", "Kim Hana"]);
const OTHER = account(4, "duri", ["이두리", "Lee Duri"]);

let dom: JSDOM;
let root: Root;
let posted: { path: string; body: unknown }[];

beforeEach(() => {
  posted = [];
  dom = new JSDOM("<!doctype html><body><div id=root></div></body>", {
    url: "http://localhost/admin/accounts",
  });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    self: dom.window,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    posted = [...posted, { path, body: JSON.parse(String(init.body)) }];
    return new Response(JSON.stringify({ changed: true }), { status: 200 });
  });
  root = createRoot(dom.window.document.getElementById("root")!);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  vi.unstubAllGlobals();
  for (const key of ["window", "document", "HTMLElement", "self", "IS_REACT_ACT_ENVIRONMENT"])
    Reflect.deleteProperty(globalThis, key);
});

async function open(...accounts: readonly AccountSummary[]) {
  roster.accounts = accounts;
  const page = await BetaAdminAccountsPage();
  act(() =>
    root.render(
      <LanguageProvider initialLang="ko">
        <BetaLanguageToggle />
        {page}
      </LanguageProvider>,
    ),
  );
}

/** One plain space for every run of white space, which is how a browser computes a name. */
const spoken = (text: string) => text.replace(/\s+/g, " ").trim();

/** Everything on the roster that can be pressed or typed into. An unnamed one reads "". */
function named(): readonly { readonly name: string; readonly at: HTMLElement }[] {
  return [...dom.window.document.querySelectorAll<HTMLElement>(".record button, .record input")].map(
    (at) => ({
      at,
      name: spoken(at.getAttribute("aria-label") ?? (at.tagName === "BUTTON" ? at.textContent : "") ?? ""),
    }),
  );
}

const names = () => named().map((one) => one.name);

async function press(name: string) {
  const found = named().find((one) => one.name === name);
  if (found === undefined) throw new Error(`nothing answers to ${name}: ${names().join(" | ")}`);
  await act(async () => found.at.click());
}

function expectEachToAnswerOnce() {
  const all = names();
  expect(all.length).toBeGreaterThan(0);
  expect(all.filter((name, index) => name === "" || all.indexOf(name) !== index)).toEqual([]);
}

describe("the last login", () => {
  it("is the lab's clock, on the lab's day", async () => {
    await open(ADMIN, account(2, "hana_one", ["김하나", null], { lastLoginAt: "2026-02-28 15:07:41" }), OTHER);
    const said = [...dom.window.document.querySelectorAll(".record > p:nth-last-of-type(1)")].map((facts) => facts.textContent!.match(/마지막 로그인 .*$/)?.[0]);
    expect(said).toEqual(["마지막 로그인 없음", "마지막 로그인 2026-03-01 00:07", "마지막 로그인 없음"]);
  });
});

describe("the roster's names", () => {
  it("tells two accounts of one display name apart by the login ID, at rest", async () => {
    await open(ADMIN, TWIN_A, TWIN_B, OTHER);
    expectEachToAnswerOnce();
    expect(names()).toContain("김하나 · hana_one · 삭제");
    expect(names()).toContain("김하나 · hana_two · 삭제");
  });

  it("leaves a name nobody shares as it was", async () => {
    await open(ADMIN, TWIN_A, TWIN_B, OTHER);
    expect(names()).toContain("이두리 · 중지");
    expect(names().filter((name) => name.includes("duri"))).toEqual([]);
  });

  it("does not count a retired row, which draws nothing to press", async () => {
    await open(ADMIN, TWIN_A, account(3, null, ["김하나", "Kim Hana"], { status: "deleted" }));
    expect(names()).toContain("김하나 · 삭제");
  });

  it("reads two names that differ only in their spaces as one name", async () => {
    await open(ADMIN, account(2, "min_a", ["Kim Min", null]), account(3, "min_b", ["Kim  Min", null]));
    expectEachToAnswerOnce();
    expect(names()).toContain("Kim Min · min_b · 중지");
  });

  it("distinguishes a literal display name from a name extended with a login ID", async () => {
    await open(ADMIN, TWIN_A, TWIN_B, account(4, "third", ["김하나 · hana_one", null]));
    expectEachToAnswerOnce();
  });

  it("shows the login ID beside the exact delete phrase only for namesakes", async () => {
    await open(ADMIN, TWIN_A, TWIN_B, OTHER);
    for (const who of ["김하나 · hana_one", "김하나 · hana_two", "이두리"])
      await press(`${who} · 삭제`);

    const phrases = [...dom.window.document.querySelectorAll(".record strong")];
    expect(phrases.map((phrase) => phrase.textContent)).toEqual([
      "김하나를 삭제합니다.", "김하나를 삭제합니다.", "이두리를 삭제합니다.",
    ]);
    expect(phrases.map((phrase) => spoken(phrase.parentElement!.textContent!))).toEqual([
      "로그인 ID hana_one 김하나를 삭제합니다.",
      "로그인 ID hana_two 김하나를 삭제합니다.",
      "이두리를 삭제합니다.",
    ]);
  });

  it("keeps the stored spaces in the phrase when the names sound alike", async () => {
    await open(ADMIN, account(2, "min_a", ["Kim Min", null]), account(3, "min_b", ["Kim  Min", null]));
    await press("Kim Min · min_b · 삭제");
    const phrase = dom.window.document.querySelector(".record strong")!;
    expect(phrase.textContent).toBe("Delete Kim  Min.");
    expect(phrase.parentElement!.textContent).toContain("min_b");
  });

  it("identifies the holder, not the open row, only when the holder shares a name", async () => {
    await open(ADMIN, { ...TWIN_A, equipment: ["cvd"] }, TWIN_B, { ...OTHER, equipment: ["dicing"] });
    await press("김하나 · hana_two · 장비 담당");
    const row = dom.window.document.querySelector(".disclosure-run")!.closest(".record")!;
    const owners = [...row.querySelectorAll("p.meta")].map((line) => spoken(line.textContent!))
      .filter((line) => line.includes("담당자"));
    expect(owners).toEqual(["CVD · 담당자 김하나 (hana_one)", "다이싱 · 담당자 이두리"]);
  });

  it("updates the visible ID and owner when only the English names coincide", async () => {
    await open(ADMIN, { ...TWIN_A, equipment: ["cvd"] }, { ...TWIN_B, displayName: "김나래" }, OTHER);
    await press("김하나 · 삭제");
    const doc = dom.window.document;
    const prompt = doc.querySelector(".record strong")!.parentElement!;
    expect(prompt.textContent).toBe("김하나를 삭제합니다.");
    expect(spoken(doc.body.textContent!)).not.toContain("담당자 김하나 (hana_one)");
    await act(async () => doc.querySelector<HTMLElement>(".button-dark-utility")!.click());
    expect(spoken(prompt.textContent!)).toBe("Login ID hana_one Delete Kim Hana.");
    expect(spoken(doc.body.textContent!)).toContain("CVD · Owner Kim Hana (hana_one)");
  });

  it.each([
    ["임시 비밀번호 발급", ["비밀번호", "비밀번호 표시", "실행", "취소"]],
    ["중지", ["사유", "실행", "취소"]],
    ["삭제", ["확인 문구", "실행", "취소"]],
  ])("names the box and every answer when both twins ask %s", async (command, parts) => {
    await open(ADMIN, TWIN_A, TWIN_B);
    await press(`김하나 · hana_one · ${command}`);
    await press(`김하나 · hana_two · ${command}`);
    expectEachToAnswerOnce();
    for (const login of ["hana_one", "hana_two"])
      for (const part of parts)
        expect(names()).toContain(`김하나 · ${login} · ${command} · ${part}`);
  });

  it("keeps the eye's name once it is showing the password", async () => {
    await open(ADMIN, TWIN_A, TWIN_B);
    await press("김하나 · hana_two · 임시 비밀번호 발급");
    await press("김하나 · hana_two · 임시 비밀번호 발급 · 비밀번호 표시");
    expect(names()).toContain("김하나 · hana_two · 임시 비밀번호 발급 · 비밀번호 숨기기");
  });

  it("names the machine buttons when both twins have 장비 담당 open", async () => {
    await open(ADMIN, TWIN_A, TWIN_B);
    await press("김하나 · hana_one · 장비 담당");
    await press("김하나 · hana_two · 장비 담당");
    expectEachToAnswerOnce();
  });

  it("follows the language toggle, and settles each language on its own", async () => {
    await open(ADMIN, account(2, "han_a", ["한가람", "Sam Han"]), account(3, "han_b", ["한나래", "Sam Han"]));
    expect(names()).toContain("한가람 · 중지");
    const toggle = dom.window.document.querySelector<HTMLElement>(".button-dark-utility");
    await act(async () => toggle?.click());
    expectEachToAnswerOnce();
    expect(names()).toContain("Sam Han · han_a · Suspend");
  });

  it("sends the command to the account whose name was pressed", async () => {
    await open(ADMIN, TWIN_A, TWIN_B);
    await press("김하나 · hana_two · 중지");
    await press("김하나 · hana_two · 중지 · 실행");
    expect(posted).toEqual([
      {
        path: "/api/beta/admin/accounts/3/command",
        body: { type: "suspend", expectedFrom: "active" },
      },
    ]);
  });
});

describe("the eye where there is one person to speak of", () => {
  it.each<readonly [string, ReactElement, number]>([
    ["/signin", <LoginForm key="in" next="/" />, 1],
    ["/signup", <SignupForm key="up" />, 2],
    ["/password", <PasswordForm key="pw" />, 3],
  ])("keeps the plain name on %s", (_, form, eyes) => {
    const { document } = new JSDOM(
      renderToStaticMarkup(<LanguageProvider initialLang="ko">{form}</LanguageProvider>),
    ).window;
    expect(
      [...document.querySelectorAll(".field-reveal")].map((eye) => eye.getAttribute("aria-label")),
    ).toEqual(Array.from({ length: eyes }, () => "비밀번호 표시"));
  });
});
