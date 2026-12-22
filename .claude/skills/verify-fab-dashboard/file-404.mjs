// WHY A 404 ON `/api/beta/files/<id>` HAPPENED, READ OFF THE HARNESS'S OWN DATABASE.
//
// The one recorded exception in this harness is a layout whose row outlived its
// bytes: the page asks for the file, the route answers 404, Chromium logs it and
// no component can stop that. A refusal looks identical on the wire. The route
// answers `not_found` to a reader who may not have the file, on purpose, so the
// status cannot tell the two apart. Keyed on the URL alone, the exception hid an
// operator's permission 404 through passing runs until 37d64c9.
//
// So the exception now asks the database. `gone` is a row soft-deleted or bytes
// missing from the disk, which is the exception. Anything else is a problem: a
// live row whose bytes are present was refused, and an id with no row at all was
// never a file this instance stored.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** The verification database, the way harness-paths.sh derives it. */
export function harnessDbPath() {
  if (process.env.FAB_VERIFY_DB) return process.env.FAB_VERIFY_DB;
  const port = process.env.FAB_VERIFY_PORT;
  const dir = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${port ? `-${port}` : ""}`;
  return path.join(dir, "data", "fab_dashboard.sqlite");
}

/** The file id a URL asks for, or null when it is not `/api/beta/files/<id>`. */
export function fileIdOf(url) {
  const match = /\/api\/beta\/files\/(\d+)(?:\?|$)/.exec(url);
  return match ? Number(match[1]) : null;
}

/**
 * `{ gone: true, why }` when the 404 is the recorded exception, and
 * `{ gone: false, why }` when it is a refusal or an id nothing stored.
 */
export function whyFile404(fileId, dbPath = harnessDbPath()) {
  let line;
  try {
    line = execFileSync(
      "sqlite3",
      [`file:${dbPath}?mode=ro`, `SELECT owner_user_id, relative_path, deleted_at IS NOT NULL FROM layout_files WHERE id = ${fileId};`],
      { encoding: "utf8" },
    ).trim();
  } catch (error) {
    return { gone: false, why: `could not read ${dbPath}: ${String(error).split("\n")[0]}` };
  }
  if (line === "") return { gone: false, why: `no layout_files row ${fileId}` };
  const [owner, relativePath, deleted] = line.split("|");
  if (deleted === "1") return { gone: true, why: `layout_files row ${fileId} is soft-deleted` };
  const bytes = path.join(path.dirname(dbPath), "layouts", `u${owner}`, relativePath);
  if (!fs.existsSync(bytes)) return { gone: true, why: `the bytes of layout_files row ${fileId} are missing` };
  return { gone: false, why: `layout_files row ${fileId} is live and its bytes are on disk, so this is a refusal` };
}
