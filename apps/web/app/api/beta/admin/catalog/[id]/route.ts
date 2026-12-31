import { z } from "zod";
import {
  deleteCatalogOption,
  renameCatalogOption,
  renameCatalogOptionSchema,
} from "@/lib/beta/step-catalog";
import { catalogOptionIdParamSchema } from "@/lib/beta/step-registry";
import { defineRoute } from "@/lib/beta/route";

/**
 * The two commands on one entry: what it is called, and taking it off the list.
 *
 * There used to be a retire and an offer-again here instead, as two named
 * actions, because retirement was the only state change an entry had and the
 * manager drove it both ways by hand. The way back is now registering the name
 * again, which is the add route, so the only command left that changes state is
 * this delete and it is a DELETE rather than an action under a verb.
 *
 * The delete takes a body, which is unusual for the method and is the point.
 * lib/beta/step-catalog.ts compares the name in it against the stored ones, so
 * a body of `{}` or a wrong name deletes nothing.
 */
export const PATCH = defineRoute({
  auth: "catalog_editor",
  params: catalogOptionIdParamSchema,
  input: renameCatalogOptionSchema,
  handler: async (input, params, editor) => ({ option: renameCatalogOption(editor, params.id, input) }),
});

export const DELETE = defineRoute({
  auth: "catalog_editor",
  params: catalogOptionIdParamSchema,
  input: z.object({ confirmName: z.string().max(512) }),
  handler: async ({ confirmName }, params, editor) =>
    deleteCatalogOption(editor, params.id, confirmName),
});
