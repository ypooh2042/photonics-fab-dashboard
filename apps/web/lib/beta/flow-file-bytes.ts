/**
 * A picked file's bytes as text, or null where they are not UTF-8.
 *
 * `File.text()` never refuses. It puts a \uFFFD where a byte makes no letter, and
 * a note saved in CP949 went into the flow as a row of them with nothing said:
 * the names around it were English, so the file read as good JSON. A byte order
 * mark comes off, which is TextDecoder's own way with one.
 */
export function utf8Text(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
}
