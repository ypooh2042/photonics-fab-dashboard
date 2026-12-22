"use client";

import { useLanguage } from "@/components/LanguageContext";
import type { ListNotice } from "@/lib/beta/list-notice";

/**
 * The one sentence a list control says about its own half-finished state.
 *
 * THE HUE IS NOT WRITABLE HERE AND THAT IS THE POINT. D217 shipped because the
 * grade was a string in a className: `notice notice-error` reads as "a notice"
 * to everybody reviewing it, `tsc` has no opinion about class names and neither
 * does eslint, and five list controls spelled it that way. A control that wants
 * a notice now has to hand over a `ListNotice`, which cannot be built without
 * choosing a grade, and `lib/beta/list-notice.ts` is where that choice is made
 * beside the entry its + appends.
 *
 * NULL RATHER THAN A CALLER-SIDE CONDITIONAL, because every one of the five read
 * a predicate and drew nothing when it answered false, and the ternary was the
 * other line each of them copied.
 *
 * NOT FOR A `failure.key`. That notice answers a request that went out and came
 * back no, it is red whatever it says, and routing it through a type that asks
 * how loud to be would invite somebody to soften a refusal.
 */
export default function ListNoticeLine({
  notice,
}: {
  notice: ListNotice | null;
}) {
  const { t } = useLanguage();
  if (notice === null) return null;
  return <p className={`notice ${notice.grade}`}>{t(notice.says)}</p>;
}
