import { contentDispositionFor } from "./layout-name";

/** A file the site writes on the spot, under the reader's own name for it. Never kept by a browser: the next download may differ. */
export function flowFileResponse(text: string, name: string, contentType: "application/json" | "text/markdown"): Response {
  return new Response(text, {
    headers: {
      "content-type": `${contentType}; charset=utf-8`,
      "content-disposition": contentDispositionFor(name),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
