import type { DictKey } from "@/lib/i18n";
import { ACCOUNT_ERROR_KEYS, isAccountErrorCode } from "./errors";

/**
 * The browser half of the boundary. The wire carries a stable code and never
 * prose, so this is the one place a failure becomes a dictionary key, which is
 * what keeps the Korean and English copies in one exhaustive record.
 *
 * Imports nothing but the code list and the DictKey type, so it is safe in a
 * client bundle.
 */

export interface PostFailure {
  readonly key: DictKey;
  readonly retryAfterSeconds?: number;
  /** The admin's reason, when the server chose to disclose it. Free text they typed, not a code. */
  readonly note?: string;
  /** The catalog entries a catalog_choice_unlisted refusal is about, so the form can let go of them. */
  readonly optionIds?: readonly number[];
}

export type PostResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly failure: PostFailure };

interface WireError {
  error?: { code?: unknown; retryAfterSeconds?: unknown; note?: unknown; optionIds?: unknown };
}

export async function postBeta<T>(path: string, body: unknown): Promise<PostResult<T>> {
  return send<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/**
 * An upload. The browser sets the multipart boundary itself, so this must not
 * set content-type; naming it by hand sends a header with no boundary and the
 * server reads an empty form.
 */
export async function postBetaForm<T>(path: string, form: FormData): Promise<PostResult<T>> {
  return send<T>(path, { method: "POST", body: form });
}

export async function patchBeta<T>(path: string, body: unknown): Promise<PostResult<T>> {
  return send<T>(path, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function deleteBeta<T>(path: string, body: unknown): Promise<PostResult<T>> {
  return send<T>(path, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function send<T>(path: string, init: RequestInit): Promise<PostResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    return { ok: false, failure: { key: ACCOUNT_ERROR_KEYS.internal } };
  }

  const payload = (await response.json().catch(() => ({}))) as WireError & T;
  if (response.ok) return { ok: true, data: payload };

  const code = payload.error?.code;
  return {
    ok: false,
    failure: {
      key: isAccountErrorCode(code) ? ACCOUNT_ERROR_KEYS[code] : ACCOUNT_ERROR_KEYS.internal,
      retryAfterSeconds:
        typeof payload.error?.retryAfterSeconds === "number" ? payload.error.retryAfterSeconds : undefined,
      note: typeof payload.error?.note === "string" ? payload.error.note : undefined,
      optionIds: Array.isArray(payload.error?.optionIds)
        ? payload.error.optionIds.filter((id): id is number => typeof id === "number")
        : undefined,
    },
  };
}
