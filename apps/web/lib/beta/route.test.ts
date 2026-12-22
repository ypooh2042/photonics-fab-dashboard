import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AccountError } from "./errors";
import { defineRoute } from "./route";

const context = { params: Promise.resolve({}) };

function post(body: string): Request {
  return new Request("http://localhost/api/beta/probe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

describe("defineRoute, on a public route", () => {
  const echo = defineRoute({
    auth: "public",
    input: z.object({ name: z.string().min(1) }),
    handler: async (input) => ({ greeted: input.name }),
  });

  it("runs the handler on a valid body", async () => {
    const response = await echo(post(JSON.stringify({ name: "designer" })), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ greeted: "designer" });
  });

  it("answers 400 bad_json on a body that is not JSON, where the old surface answers 500", async () => {
    const response = await echo(post("{not json"), context);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "bad_json" } });
  });

  it("answers 400 invalid_input when the body misses the schema", async () => {
    const response = await echo(post(JSON.stringify({ name: "" })), context);

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_input");
  });

  it("treats an empty body as no fields rather than as malformed JSON", async () => {
    const ping = defineRoute({
      auth: "public",
      input: z.object({}),
      handler: async () => ({ ok: true }),
    });

    const response = await ping(post(""), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});

describe("defineRoute error mapping", () => {
  it("turns a thrown AccountError into its own status and code", async () => {
    const route = defineRoute({
      auth: "public",
      input: z.object({}),
      handler: async () => {
        throw new AccountError("username_taken", { username: "designer_one" });
      },
    });

    const response = await route(post("{}"), context);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: { code: "username_taken", username: "designer_one" } });
  });

  it("puts Retry-After on a throttled answer", async () => {
    const route = defineRoute({
      auth: "public",
      input: z.object({}),
      handler: async () => {
        throw new AccountError("throttled", { retryAfterSeconds: 25 }, 25);
      },
    });

    const response = await route(post("{}"), context);

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("25");
  });

  it("answers a bare 500 for anything else, so a database message cannot reach the client", async () => {
    const route = defineRoute({
      auth: "public",
      input: z.object({}),
      handler: async () => {
        throw new Error("SQLITE_ERROR: no such column: secret_column");
      },
    });

    const response = await route(post("{}"), context);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { code: "internal" } });
  });
});

describe("defineRoute params", () => {
  it("rejects a route segment that is not a positive integer", async () => {
    const route = defineRoute({
      auth: "public",
      params: z.object({ id: z.string().regex(/^[1-9]\d*$/) }),
      input: z.object({}),
      handler: async (_input, params) => ({ id: params.id }),
    });

    const response = await route(post("{}"), { params: Promise.resolve({ id: "0" }) });

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_input");
  });
});
