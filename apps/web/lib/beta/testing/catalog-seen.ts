import type Database from "better-sqlite3";
import type * as Files from "../catalog-files";
import { entryVersion } from "../catalog-entry-state";
import type * as Catalog from "../step-catalog";
import type { CatalogOptionId } from "../step-registry";

/**
 * The three commands on one catalog entry, sent from a form opened just now.
 *
 * Each of them says which state of the entry it was opened on, and most tests
 * are about what the command does rather than about two people meeting on one
 * entry. catalog-overlap.test.ts is where that is tested, on the commands as
 * they are.
 */
export function seenNow(
  db: Database.Database,
  catalog: Pick<typeof Catalog, "renameCatalogOption" | "deleteCatalogOption">,
  files?: Pick<typeof Files, "storeCatalogImage">,
) {
  const seen = (id: CatalogOptionId) => entryVersion(db, id) ?? "no such entry";
  return {
    renameCatalogOption: (
      editor: Parameters<typeof Catalog.renameCatalogOption>[0],
      id: CatalogOptionId,
      input: Catalog.CatalogOptionRename,
    ) => catalog.renameCatalogOption(editor, id, { ...input, version: seen(id) }),
    deleteCatalogOption: (
      editor: Parameters<typeof Catalog.deleteCatalogOption>[0],
      id: CatalogOptionId,
      confirmName: string,
    ) => catalog.deleteCatalogOption(editor, id, confirmName, seen(id)),
    storeCatalogImage: (
      editor: Parameters<typeof Files.storeCatalogImage>[0],
      id: CatalogOptionId,
      filename: string,
      bytes: Buffer,
    ) => {
      if (files === undefined) throw new Error("this test did not hand over catalog-files");
      return files.storeCatalogImage(editor, id, filename, bytes, seen(id));
    },
  };
}

export type SeenNow = ReturnType<typeof seenNow>;

/** A module set with those three in place of its own. */
export type WithSeenNow<M> = Omit<M, keyof SeenNow> & SeenNow;
