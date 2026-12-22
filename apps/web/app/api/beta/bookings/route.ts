import { bookingCommandSchema, runBookingCommand } from "@/lib/beta/bookings";
import { defineRoute } from "@/lib/beta/route";

/**
 * Preflight, book and cancel. One route for the three, because the command is
 * the thing being validated and runBookingCommand is the one exhaustive
 * dispatch, which is the shape /api/beta/flows and /api/beta/slots already use.
 *
 * The preflight is a POST although it writes nothing. It is not a listing: it
 * answers about one pairing a designer has just named, it has to be the
 * server's answer rather than the browser's guess, and it is the gate the write
 * path re-runs inside its own transaction. A GET would also put a chip id and a
 * slot id in a URL that gets logged and prefetched.
 *
 * `auth: "active"`, and the narrowing is in the dispatch rather than here.
 * Booking is a designer's act on their own flow: readOwnStep is the ownership
 * gate and answers not_found for anybody else's step, so a designer books into a
 * window somebody else opened without holding that person's grant, which is the
 * whole point of a slot.
 *
 * `defer` is the one command on this route that is not a designer's, and it is
 * narrowed where runBookingCommand dispatches it, exactly as /api/beta/slots
 * narrows open and edit. The route stays `active` because three of the four
 * commands are a designer's and a route-level grant would lock them out of their
 * own flow; the compiler is what carries the fourth one's authority, through
 * asOperatorCaller.
 */
export const POST = defineRoute({
  auth: "active",
  input: bookingCommandSchema,
  handler: async (command, _params, designer) => runBookingCommand(designer, command),
});
