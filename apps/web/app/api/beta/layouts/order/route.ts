import { z } from "zod";
import { layoutIdSchema, setLayoutOrder } from "@/lib/beta/layouts";
import { defineRoute } from "@/lib/beta/route";

/**
 * The order of a designer's own layouts, sent whole after every drag or arrow
 * key. lib/beta/layouts.ts's `setLayoutOrder` says what happens to an id that
 * is not one of the caller's live layouts.
 *
 * A repeated id is refused rather than read, because no page sends one: it is a
 * malformed body, where a deleted id is a stale one.
 */
const orderSchema = z.object({
  order: z
    .array(layoutIdSchema)
    .max(5000)
    .refine((ids) => new Set(ids).size === ids.length, "repeated layout id"),
});

export const POST = defineRoute({
  auth: "active",
  input: orderSchema,
  handler: async ({ order }, _params, caller) => ({ order: setLayoutOrder(caller, order) }),
});
