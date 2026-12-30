/**
 * The half of a share link a browser may hold. lib/beta/flow-shares.ts owns the
 * rows and reaches the database, so it stays on the server.
 */

/** `유효기간은 1달 짜리로 해서 공유`, counted in days so every link lasts the same. */
export const FLOW_SHARE_DAYS = 30;

export interface FlowShareView {
  readonly token: string;
  /** The last moment it opens, on the lab's clock. */
  readonly endsAt: string;
}

/**
 * In the path and not in a query, because proxy.ts carries only the pathname
 * through the shared login, and a token in a query would be lost there.
 */
export function flowSharePath(token: string): string {
  return `/share/${token}`;
}

/** The layout's picture, which the link's token names and no file id does. */
export function flowSharePreviewPath(token: string): string {
  return `/api/beta/flow-shares/${token}/preview`;
}
