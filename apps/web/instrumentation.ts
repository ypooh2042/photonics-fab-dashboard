/**
 * Next calls this once when a server starts, before it answers a request, and
 * not during `next build`. A deploy restarts the service, so this is where an
 * analysis the restart cut off goes back in the queue.
 *
 * The import is inside the Node.js branch, because the queue reads SQLite and
 * the file system and Next also loads this file for the edge runtime.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { resumeLayoutAnalysis } = await import("@/lib/beta/layout-analysis-queue");
  resumeLayoutAnalysis();
}
