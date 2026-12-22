import { getDb } from "@/lib/db";
import type { LayoutAnalysis } from "../layout-analysis";
import {
  claimNextLayoutAnalysis,
  enqueueLayout,
  finishLayoutAnalysis,
  isReadyLayout,
  listLayouts,
  type Layout,
  type UploadedLayout,
} from "../layouts";
import type { ActiveCaller } from "../session";

/**
 * One layout on the shelf with its analysis landed, through the calls an upload
 * and the queue make, with the analyzer's answer handed in rather than fetched.
 *
 * Import it after `vi.resetModules()`, beside the layouts module the case
 * reads, so both share one database handle.
 */
export function readyLayout(
  caller: ActiveCaller,
  upload: UploadedLayout & { readonly analysis: LayoutAnalysis },
): Layout {
  const queued = enqueueLayout(caller, upload);
  const db = getDb();
  const job = claimNextLayoutAnalysis(db);
  if (job?.id !== queued.id) throw new Error(`expected to claim layout ${queued.id}, claimed ${job?.id}`);
  finishLayoutAnalysis(db, job, upload.analysis);
  const landed = listLayouts(caller).find((entry) => entry.id === queued.id);
  if (landed === undefined || !isReadyLayout(landed)) throw new Error(`layout ${queued.id} did not land ready`);
  return landed;
}
