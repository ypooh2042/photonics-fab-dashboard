import { addCatalogOption, newCatalogOptionSchema } from "@/lib/beta/step-catalog";
import { defineRoute } from "@/lib/beta/route";

/**
 * Registering one entry in one catalog, which is how a name gets onto the list
 * and how a name that was archived comes back. The listing is each page's own
 * server-component read, so there is no GET here and no second copy of the
 * query behind one.
 *
 * It answers whether it revived a row rather than only the row, because the two
 * read differently to the manager: one is a new entry, and the other is the
 * entry the lab's past steps already name, back under its own id.
 */
export const POST = defineRoute({
  auth: "catalog_editor",
  input: newCatalogOptionSchema,
  handler: async (input, _params, editor) => addCatalogOption(editor, input),
});
