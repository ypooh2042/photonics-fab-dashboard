/**
 * The one directory name under the data root that holds the files the long
 * process descriptions offer for download, spelled once because two programs
 * resolve it off different anchors and neither can import the other's module.
 *
 * `stepAttachmentStorageRoot` in lib/beta/storage.ts joins it under the data
 * root that `DB_PATH` decides, which is how the route finds the bytes under the
 * service, whose cwd is `apps/web`.
 * `scripts/check-step-descriptions.ts` runs with its cwd at the repository root
 * and cannot call that function at all: it reaches `@/lib/db` through
 * storage.ts, which no tsconfig on that path resolves. So the script anchors on
 * its own file the way it already anchors `DOCS`, and this constant is what
 * keeps the two from drifting into a 404 nobody meets until an operator reads
 * the check's output.
 *
 * IT IS A FILE OF ITS OWN AND NOT A LINE IN step-attachments.ts, WHICH IS WHERE
 * IT STARTED. storage.ts is imported by fourteen modules, the account pages and
 * both layouts among them, and step-attachments.ts reaches KaTeX in four hops
 * through step-descriptions.ts. Measured on 2026-12-13: importing
 * step-attachments.ts puts katex.js, 621,475 bytes of it, in the module graph,
 * so one string constant was dragging a formula typesetter into every page that
 * asks a user's byte quota. A leaf with no imports costs nothing and says the
 * same thing.
 *
 * The directory is `step-files` AND NOT `step-attachments`, which is a name
 * collision and not a mistake: lib/beta/step-files.ts and
 * /api/beta/step-files/[id] already exist and serve the dicing request sheets a
 * user uploads. The owner placed these bytes under `data/step-files/<공정>/`
 * before any of this code existed, and renaming a directory on the box to match
 * a module name is a worse trade than one paragraph.
 */
export const STEP_ATTACHMENT_DIRECTORY = "step-files";
