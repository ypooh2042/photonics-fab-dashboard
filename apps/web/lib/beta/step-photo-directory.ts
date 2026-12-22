/**
 * The one directory name under the data root that holds the figures the long
 * process descriptions embed, spelled once for the same reason
 * `STEP_ATTACHMENT_DIRECTORY` is: `stepPhotoStorageRoot` in lib/beta/storage.ts
 * joins it under the data root `DB_PATH` decides, and
 * scripts/check-step-descriptions.ts runs with its cwd at the repository root
 * and cannot call that function at all, because storage.ts reaches `@/lib/db`,
 * which no tsconfig on that path resolves.
 *
 * It is a leaf with no imports for the reason that file records in full. Its
 * sibling measured that importing step-attachments.ts for one string drags
 * 621,475 bytes of KaTeX into the module graph of every page that asks a user's
 * byte quota.
 */
export const STEP_PHOTO_DIRECTORY = "step-photos";
