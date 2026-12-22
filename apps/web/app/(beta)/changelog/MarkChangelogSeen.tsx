"use client";

import { useEffect } from "react";
import { markChangelogSeen } from "@/lib/beta/changelog-seen";

/** Arriving on the log is what reading it means, however the reader got here. */
export default function MarkChangelogSeen() {
  useEffect(() => {
    markChangelogSeen();
  }, []);
  return null;
}
