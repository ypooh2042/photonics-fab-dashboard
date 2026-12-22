import { noticeLinesSchema, noticeListParamSchema } from "@/lib/beta/notice-lists";
import { replaceNoticeLines } from "@/lib/beta/notices";
import { defineRoute } from "@/lib/beta/route";

/**
 * One list of 의뢰 시 유의사항, replaced whole. replaceNoticeLines is where that
 * shape is argued for.
 *
 * Deliberately not under /api/beta/admin, where every sibling is
 * `auth: "admin"`. A 공정 관리자 may post here, and a path saying admin over
 * that gate is a lie the next person adding a neighbour there would copy.
 *
 * No GET. The page is a server-component read of readNotices(), so a handler
 * here could only be a second copy of that query.
 */
export const POST = defineRoute({
  auth: "notice_editor",
  params: noticeListParamSchema,
  input: noticeLinesSchema,
  handler: async (input, params, editor) => ({
    lines: replaceNoticeLines(editor, params.listKey, input.lines),
  }),
});
