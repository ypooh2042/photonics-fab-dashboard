import { NextResponse } from "next/server";
import type { ZodType } from "zod";
import { AccountError, STATUS_FOR, type AccountErrorCode } from "./errors";
import {
  asAdminCaller,
  asCatalogEditorCaller,
  asEquipmentEditorCaller,
  asNoticeEditorCaller,
  asOperatorCaller,
  resolveSession,
  type ActiveCaller,
  type AdminCaller,
  type Caller,
  type CatalogEditorCaller,
  type EquipmentEditorCaller,
  type NoticeEditorCaller,
  type OperatorCaller,
} from "./session";

/**
 * The whole request boundary for the new surface. Session resolution, auth
 * level enforcement, route param parsing, body reading including the
 * malformed-JSON case, schema validation and the code-to-status mapping each
 * exist exactly once, here.
 *
 * Reads on the new surface are server components, so there is no GET shape
 * here. The one exception is defineFileRoute, which streams a file the caller
 * owns and so cannot be a server component.
 */

type RouteParams = Record<string, string | string[] | undefined>;
type RouteContext = { params: Promise<RouteParams> };
export type RouteHandler = (request: Request, context: RouteContext) => Promise<Response>;

/**
 * `input` is mandatory on every shape, so a new-surface handler cannot be
 * written without a schema. That is what keeps hand-rolled validation from
 * spreading into the new world, where every old handler carries its own.
 */
interface SpecBase<I, P> {
  readonly params?: ZodType<P>;
  readonly input: ZodType<I>;
  /** The most bytes of body this route reads. For a route that takes a file as text, where a body has no size of its own. */
  readonly maxBodyBytes?: number;
}

export type RouteSpec<I, P, O> =
  | (SpecBase<I, P> & { readonly auth: "public"; readonly handler: (input: I, params: P) => Promise<O> })
  | (SpecBase<I, P> & {
      /** Any live token, including a reset_required one. Only the password-change route uses this. */
      readonly auth: "session";
      readonly handler: (input: I, params: P, caller: Caller) => Promise<O>;
    })
  | (SpecBase<I, P> & {
      readonly auth: "active";
      readonly handler: (input: I, params: P, caller: ActiveCaller) => Promise<O>;
    })
  | (SpecBase<I, P> & {
      readonly auth: "admin";
      readonly handler: (input: I, params: P, caller: AdminCaller) => Promise<O>;
    })
  | (SpecBase<I, P> & {
      /** Holds the slot-operator grant. The capability, not the office, so an admin without the grant is refused here. */
      readonly auth: "operator";
      readonly handler: (input: I, params: P, caller: OperatorCaller) => Promise<O>;
    })
  | (SpecBase<I, P> & {
      /** The one level here that is a disjunction: either the grant or the office. */
      readonly auth: "notice_editor";
      readonly handler: (input: I, params: P, caller: NoticeEditorCaller) => Promise<O>;
    })
  | (SpecBase<I, P> & {
      /** The notices' disjunction, branded apart so a registry write cannot be handed a notice editor by accident. */
      readonly auth: "equipment_editor";
      readonly handler: (input: I, params: P, caller: EquipmentEditorCaller) => Promise<O>;
    })
  | (SpecBase<I, P> & {
      /** The same disjunction once more, for the process items, the recipes and the units. */
      readonly auth: "catalog_editor";
      readonly handler: (input: I, params: P, caller: CatalogEditorCaller) => Promise<O>;
    });

function errorResponse(code: AccountErrorCode, detail: Record<string, unknown>, retryAfterSeconds?: number) {
  const response = NextResponse.json({ error: { code, ...detail } }, { status: STATUS_FOR[code] });
  if (retryAfterSeconds !== undefined) response.headers.set("Retry-After", String(retryAfterSeconds));
  return response;
}

export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof AccountError) {
    return errorResponse(error.code, error.detail, error.retryAfterSeconds);
  }
  // The cause goes to the service log and nothing about it reaches the client,
  // so a SQL message cannot leak through a 500.
  console.error("beta route failed", error);
  return errorResponse("internal", {});
}

/**
 * The body as text, given up on past `max` bytes. The header is asked first and
 * the bytes are counted all the same, because the header is the sender's word.
 */
async function bodyText(request: Request, max: number): Promise<string> {
  const tooLarge = () => new AccountError("body_too_large", { max });
  if (Number(request.headers.get("content-length") ?? 0) > max) throw tooLarge();
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel();
      throw tooLarge();
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  return parts.join("") + decoder.decode();
}

async function readBody(request: Request, max: number | undefined): Promise<unknown> {
  const raw = max === undefined ? await request.text() : await bodyText(request, max);
  // An empty body means "no fields", which is what a logout posts. Anything
  // else that is not JSON is a client bug and gets a 400, where the old
  // surface's uncaught request.json() answers 500.
  if (raw.trim() === "") return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new AccountError("bad_json");
  }
}

function parseWith<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AccountError("invalid_input", { issues: result.error.issues.length });
  return result.data;
}

async function parseRequest<I, P>(
  spec: SpecBase<I, P>,
  request: Request,
  context: RouteContext,
): Promise<{ input: I; params: P }> {
  const rawParams = await context.params;
  const params = spec.params ? parseWith(spec.params, rawParams) : (undefined as unknown as P);
  return { input: parseWith(spec.input, await readBody(request, spec.maxBodyBytes)), params };
}

async function resolveAnySession(): Promise<Caller> {
  const outcome = await resolveSession();
  switch (outcome.kind) {
    case "no_cookie":
    case "dead_token":
      throw new AccountError("unauthorized");
    case "blocked":
      throw new AccountError("account_blocked", { status: outcome.status });
    default:
      return outcome.caller;
  }
}

async function resolveActiveCaller(): Promise<ActiveCaller> {
  const outcome = await resolveSession();
  switch (outcome.kind) {
    case "no_cookie":
    case "dead_token":
      throw new AccountError("unauthorized");
    case "blocked":
      throw new AccountError("account_blocked", { status: outcome.status });
    case "password_change_only":
      throw new AccountError("account_blocked", { status: outcome.caller.status });
    case "active":
      return outcome.caller;
  }
}

export function defineRoute<I, P, O>(spec: RouteSpec<I, P, O>): RouteHandler {
  // Each branch resolves its caller before reading the body, so an
  // unauthenticated request never reaches validation, and each branch hands the
  // handler the exact caller type its auth level earns with no cast anywhere.
  return async (request, context) => {
    try {
      switch (spec.auth) {
        case "public": {
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params));
        }
        case "session": {
          const caller = await resolveAnySession();
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params, caller));
        }
        case "active": {
          const caller = await resolveActiveCaller();
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params, caller));
        }
        case "admin": {
          const caller = asAdminCaller(await resolveActiveCaller());
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params, caller));
        }
        case "operator": {
          const caller = asOperatorCaller(await resolveActiveCaller());
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params, caller));
        }
        case "notice_editor": {
          const caller = asNoticeEditorCaller(await resolveActiveCaller());
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params, caller));
        }
        case "equipment_editor": {
          const caller = asEquipmentEditorCaller(await resolveActiveCaller());
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params, caller));
        }
        case "catalog_editor": {
          const caller = asCatalogEditorCaller(await resolveActiveCaller());
          const { input, params } = await parseRequest(spec, request, context);
          return NextResponse.json(await spec.handler(input, params, caller));
        }
      }
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

/**
 * An upload. Separate from defineRoute because the body is multipart rather
 * than JSON, which is what lets readBody stay a JSON reader and `input` stay
 * mandatory on every defineRoute shape.
 *
 * Three auth levels rather than one, because the uploads on this surface answer
 * to three different people: a layout and a dicing request document are a
 * designer's own, the picture on a catalog entry is anyone's who may edit the
 * catalog, and a machine's photo and manual are anyone's who may edit the
 * machine registry.
 *
 * A form field arrives as a string or a File and nothing else, so the entries
 * go to the schema untouched. The schema is still mandatory, so an upload
 * handler cannot be written without one either.
 */
export function defineFormRoute<I, P, O>(
  spec: { readonly params?: ZodType<P> } & (
    | { readonly auth: "active"; readonly input: ZodType<I>; readonly handler: (input: I, params: P, caller: ActiveCaller) => Promise<O> }
    | {
        readonly auth: "catalog_editor";
        readonly input: ZodType<I>;
        readonly handler: (input: I, params: P, caller: CatalogEditorCaller) => Promise<O>;
      }
    | {
        readonly auth: "equipment_editor";
        readonly input: ZodType<I>;
        readonly handler: (input: I, params: P, caller: EquipmentEditorCaller) => Promise<O>;
      }
  ),
): RouteHandler {
  // Each branch resolves and narrows its caller before the body is read, which
  // is defineRoute's rule and matters more here: the bodies on this shape are
  // uploads, so a designer posting to an editor's route would otherwise have
  // megabytes read off the wire before the capability check refused them.
  return async (request, context) => {
    try {
      const active = await resolveActiveCaller();
      const rawParams = await context.params;
      const params = spec.params ? parseWith(spec.params, rawParams) : (undefined as unknown as P);
      if (spec.auth === "catalog_editor") {
        const editor = asCatalogEditorCaller(active);
        return NextResponse.json(
          await spec.handler(parseWith(spec.input, await readForm(request)), params, editor),
        );
      }
      if (spec.auth === "equipment_editor") {
        const editor = asEquipmentEditorCaller(active);
        return NextResponse.json(
          await spec.handler(parseWith(spec.input, await readForm(request)), params, editor),
        );
      }
      return NextResponse.json(
        await spec.handler(parseWith(spec.input, await readForm(request)), params, active),
      );
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}

async function readForm(request: Request): Promise<Record<string, FormDataEntryValue>> {
  try {
    return Object.fromEntries(await request.formData());
  } catch {
    throw new AccountError("bad_json");
  }
}

/**
 * A download of a file the caller owns. Separate from defineRoute because it
 * has no request body to validate and answers with bytes rather than JSON,
 * which is what lets `input` stay mandatory on defineRoute.
 */
export function defineFileRoute<P>(spec: {
  readonly params?: ZodType<P>;
  readonly handler: (params: P, caller: ActiveCaller, request: Request) => Promise<Response>;
}): RouteHandler {
  return async (request, context) => {
    try {
      const caller = await resolveActiveCaller();
      const rawParams = await context.params;
      const params = spec.params ? parseWith(spec.params, rawParams) : (undefined as unknown as P);
      return await spec.handler(params, caller, request);
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}
