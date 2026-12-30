import type { DictKey } from "@/lib/i18n";
import { ACCOUNT_ERROR_KEYS, isAccountErrorCode } from "../errors";

/**
 * The browser's half: ask for a PDF, wait for it, save it.
 *
 * FETCHED AND NOT LINKED. A plain link hands the wait to the browser, which
 * shows nothing while the server works, and turns a refusal into a page of JSON
 * in place of the flow somebody was editing.
 */

/** The name the server gave the file, out of the encoded form that can carry Hangul. */
export function fileNameIn(disposition: string | null): string | null {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "")?.[1];
  if (encoded === undefined) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

async function refusalOf(response: Response): Promise<DictKey> {
  const payload = (await response.json().catch(() => ({}))) as { error?: { code?: unknown } };
  const code = payload.error?.code;
  return isAccountErrorCode(code) && code !== "internal" ? ACCOUNT_ERROR_KEYS[code] : "betaPdfFailed";
}

function save(bytes: Blob, name: string): void {
  const url = URL.createObjectURL(bytes);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once: Safari reads the address after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Saves the PDF at this address, or answers why it did not. */
export async function downloadPdf(path: string): Promise<DictKey | null> {
  let response: Response;
  try {
    response = await fetch(path);
  } catch {
    return "betaPdfOffline";
  }
  if (!response.ok) return refusalOf(response);
  try {
    save(await response.blob(), fileNameIn(response.headers.get("content-disposition")) ?? "document.pdf");
    return null;
  } catch {
    // The connection dropped partway through the bytes.
    return "betaPdfOffline";
  }
}
