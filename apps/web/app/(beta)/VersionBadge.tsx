"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { changelogStamp, currentRelease } from "@/lib/beta/changelog";
import { readSeen, subscribeSeen } from "@/lib/beta/changelog-seen";
import { FACT_SEPARATOR } from "@/lib/beta/fact-run";

/**
 * The owner, 2026-12-21: KIMGROUP PDK 옆에 조그맣게 version 표시를 … vx.x 같은
 * 식으로 … 그 아이콘 누르면 업데이트 로그 볼 수 있게 하고. And later the same
 * day: 팝업이 아니라 업데이트 로그 페이지로 넘어가게 해서 그동안의 업뎃 사항
 * 다 확인할 수 있게 해줘. So it is a link to the log's own page, where the whole
 * history has room, and not a dialog.
 *
 * A sibling of the brand link rather than inside it, because a link inside a
 * link is two destinations under one press.
 */
export default function VersionBadge() {
  const { t } = useLanguage();
  // The server has no storage to read, so it answers "seen": its markup and the
  // hydrating render agree, and the dot arrives once the browser's answer does.
  const seen = useSyncExternalStore(subscribeSeen, readSeen, changelogStamp);
  const unseen = seen !== changelogStamp();
  const version = `v${currentRelease().version}`;
  const name = [t("betaChangelogHeading"), version, ...(unseen ? [t("betaChangelogUnseen")] : [])].join(
    FACT_SEPARATOR,
  );

  return (
    <Link href="/changelog" className="global-nav-version" aria-label={name}>
      {version}
      {unseen ? <span className="global-nav-version-dot" aria-hidden="true" /> : null}
    </Link>
  );
}
